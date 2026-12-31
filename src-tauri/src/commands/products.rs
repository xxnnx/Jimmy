use sqlx::SqlitePool;
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::State;
use tauri::{AppHandle, Emitter, Manager};
use url::Url;

use crate::parsers::{letu, ozon, wildberries};

#[tauri::command]
pub async fn add_product(
    app: tauri::AppHandle,
    url: String,
    pool: State<'_, SqlitePool>,
) -> Result<i64, String> {
    let url = url.trim();

    if url.is_empty() {
        return Err("Вставь ссылку на товар".into());
    }

    let parsed_url = Url::parse(url).map_err(|_| "Некорректная ссылка".to_string())?;

    if parsed_url.scheme() != "https" && parsed_url.scheme() != "http" {
        return Err("Поддерживаются только HTTP и HTTPS ссылки".into());
    }

    let host = parsed_url
        .host_str()
        .ok_or("Не удалось определить магазин")?
        .to_lowercase();

    let pool = pool.inner();
    ensure_rating_column(pool).await?;

    let store = sqlx::query_as::<_, (i64, String)>(
        "SELECT id, parser_type FROM stores WHERE is_active = 1",
    )
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?
    .into_iter()
    .find(|(_, parser_type)| match parser_type.as_str() {
        "WILDBERRIES" => host == "wildberries.ru" || host.ends_with(".wildberries.ru"),
        "OZON" => host == "ozon.ru" || host.ends_with(".ozon.ru"),
        "LETOILE" => host == "letu.ru" || host.ends_with(".letu.ru"),
        _ => false,
    })
    .ok_or("Этот магазин пока не поддерживается")?;

    let session = sqlx::query_as::<_, (i64,)>("SELECT user_id FROM sessions LIMIT 1")
        .fetch_optional(pool)
        .await
        .map_err(|e| e.to_string())?
        .ok_or("Сначала войди в аккаунт")?;

    let (products_count,) = 
        sqlx::query_as::<_, (i64,)>("SELECT COUNT(*) FROM products WHERE user_id = ?")
            .bind(session.0)
            .fetch_one(pool)
            .await
            .map_err(|e| e.to_string())?;

    if products_count >= MAX_PRODUCTS {
        return Err(format!("Можно добавить максимум {MAX_PRODUCTS} товаров"));
    }

    let product = match store.1.as_str() {
        "WILDBERRIES" => wildberries::parse_product(&app, url).await?,
        "OZON" => ozon::parse_product(&app, url).await?,
        "LETOILE" => letu::parse_product(&app, url).await?,
        _ => return Err("Парсер этого магазина пока не реализован".into()),
    };

    let result = sqlx::query(
        "INSERT INTO products
         (user_id, store_id, name, url, current_price, image_url, rating)
         VALUES (?, ?, ?, ?, ?, ?, ?)"
    )
    .bind(session.0)
    .bind(store.0)
    .bind(&product.name)
    .bind(url)
    .bind(product.price)
    .bind(&product.image_url)
    .bind(product.rating)
    .execute(pool)
    .await
    .map_err(|e| e.to_string())?;

    let product_id = result.last_insert_rowid();

    sqlx::query(
        "INSERT INTO price_history (product_id, price)
         VALUES (?, ?)"
    )
    .bind(product_id)
    .bind(product.price)
    .execute(pool)
    .await
    .map_err(|e| e.to_string())?;

    Ok(product_id)
}

#[derive(serde::Serialize, sqlx::FromRow)]
pub struct Product {
    pub id: i64,
    pub name: String,
    pub url: String,
    pub store_name: String,
    pub current_price: i64,
    pub target_price: Option<i64>,
    pub currency: String,
    pub previous_price: Option<i64>,
    pub initial_price: Option<i64>,
    pub is_pinned: bool,
    pub image_url: Option<String>,
    pub has_unseen_change: bool,
    pub rating: Option<f64>,
}
async fn ensure_rating_column(pool: &SqlitePool) -> Result<(), String> {
    let has_col = sqlx::query_as::<_, (i64, String)>(
        "SELECT cid, name FROM pragma_table_info('products') WHERE name = 'rating'"
    )
    .fetch_optional(pool)
    .await
    .map_err(|e| e.to_string())?
    .is_some();

    if !has_col {
        sqlx::query("ALTER TABLE products ADD COLUMN rating REAL")
            .execute(pool)
            .await
            .map_err(|e| e.to_string())?;
    }

    Ok(())
}


#[tauri::command]
pub async fn get_products(pool: State<'_, SqlitePool>) -> Result<Vec<Product>, String> {
    let pool = pool.inner();
    ensure_pinned_column(pool).await?;
    ensure_unseen_change_column(pool).await?;
    ensure_rating_column(pool).await?;

    let (user_id,) = sqlx::query_as::<_, (i64,)>("SELECT user_id FROM sessions LIMIT 1")
        .fetch_optional(pool)
        .await
        .map_err(|e| e.to_string())?
        .ok_or("Сначала войди в аккаунт")?;

    let products = sqlx::query_as::<_, Product>(
        "SELECT
            p.id,
            p.name,
            p.url,
            s.name AS store_name,
            p.current_price,
            p.target_price,
            p.is_pinned,
            p.currency,
            p.image_url,
            p.rating,
            p.has_unseen_change,
            (
                SELECT ph.price
                FROM price_history ph
                WHERE ph.product_id = p.id
                ORDER BY ph.recorded_at DESC, ph.id DESC
                LIMIT 1 OFFSET 1
            ) AS previous_price,
            (
                SELECT ph.price
                FROM price_history ph
                WHERE ph.product_id = p.id
                ORDER BY ph.recorded_at ASC, ph.id ASC
                LIMIT 1
            ) AS initial_price
        FROM products p
        JOIN stores s ON s.id = p.store_id
        WHERE p.user_id = ?
        ORDER BY p.is_pinned DESC, p.created_at DESC",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?;

    Ok(products)
}

#[tauri::command]
pub async fn delete_product(id: i64, pool: State<'_, SqlitePool>) -> Result<(), String> {
    let pool = pool.inner();

    let (user_id,) = sqlx::query_as::<_, (i64,)>("SELECT user_id FROM sessions LIMIT 1")
        .fetch_optional(pool)
        .await
        .map_err(|e| e.to_string())?
        .ok_or("Сначала войди в аккаунт")?;

    let result = sqlx::query("DELETE FROM products WHERE id = ? AND user_id = ?")
        .bind(id)
        .bind(user_id)
        .execute(pool)
        .await
        .map_err(|e| e.to_string())?;

    if result.rows_affected() == 0 {
        return Err("Товар не найден".into());
    }

    Ok(())
}

const CHECK_INTERVAL_SECS: u64 = 3600;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

#[derive(Clone, serde::Serialize)]
pub struct RefreshStatus {
    pub next_check_at: i64,
    pub is_checking: bool,
    pub last_checked_at: Option<i64>,
    pub checked_count: usize,
    pub total_count: usize,
    pub updated_count: usize,
    pub avg_item_ms: u64,
}

struct RefreshInner {
    next_check_at: i64,
    is_checking: bool,
    last_checked_at: Option<i64>,
    checked_count: usize,
    total_count: usize,
    updated_count: usize,
    avg_item_ms: u64,
    trigger_now: bool,
}

#[derive(Clone)]
pub struct RefreshState {
    inner: Arc<(Mutex<RefreshInner>, Condvar)>,
}

impl RefreshState {
    pub fn new() -> Self {
        Self {
            inner: Arc::new((
                Mutex::new(RefreshInner {
                    next_check_at: now_ms() + (CHECK_INTERVAL_SECS as i64) * 1000,
                    is_checking: false,
                    last_checked_at: None,
                    checked_count: 0,
                    total_count: 0,
                    updated_count: 0,
                    avg_item_ms: 0,
                    trigger_now: false,
                }),
                Condvar::new(),
            )),
        }
    }

    pub fn snapshot(&self) -> RefreshStatus {
        let (lock, _) = &*self.inner;
        let guard = lock.lock().unwrap();
        RefreshStatus {
            next_check_at: guard.next_check_at,
            is_checking: guard.is_checking,
            last_checked_at: guard.last_checked_at,
            checked_count: guard.checked_count,
            total_count: guard.total_count,
            updated_count: guard.updated_count,
            avg_item_ms: guard.avg_item_ms,
        }
    }

    pub fn trigger_now(&self) {
        let (lock, cvar) = &*self.inner;
        let mut guard = lock.lock().unwrap();
        if guard.is_checking {
            return;
        }
        guard.trigger_now = true;
        cvar.notify_one();
    }
}

pub fn start_price_scheduler(app: AppHandle, state: RefreshState) {
    std::thread::spawn(move || {
        let pool = loop {
            if let Some(s) = app.try_state::<SqlitePool>() {
                break s.inner().clone();
            }
            std::thread::sleep(Duration::from_millis(200));
        };

        let (lock, cvar) = &*state.inner;

        loop {
            {
                let mut guard = lock.lock().unwrap();
                loop {
                    if guard.trigger_now {
                        guard.trigger_now = false;
                        break;
                    }

                    let remaining_ms = guard.next_check_at - now_ms();
                    if remaining_ms <= 0 {
                        break;
                    }

                    let (new_guard, wait_res) = cvar
                        .wait_timeout(guard, Duration::from_millis(remaining_ms as u64))
                        .unwrap();
                    guard = new_guard;

                    if guard.trigger_now {
                        guard.trigger_now = false;
                        break;
                    }
                    if wait_res.timed_out() {
                        break;
                    }
                }

                guard.is_checking = true;
            }

            let _ = app.emit("refresh-status", state.snapshot());

            let (checked_count, updated_count) = run_price_check_cycle(&app, &pool, &state);

            {
                let mut guard = lock.lock().unwrap();
                guard.is_checking = false;
                guard.last_checked_at = Some(now_ms());
                guard.checked_count = checked_count;
                guard.updated_count = updated_count;
                guard.next_check_at = now_ms() + (CHECK_INTERVAL_SECS as i64) * 1000;
            }

            let snap = state.snapshot();
            let _ = app.emit("refresh-status", snap.clone());
            let _ = app.emit("prices-updated", snap);
        }
    });
}

fn run_price_check_cycle(app: &AppHandle, pool: &SqlitePool, state: &RefreshState) -> (usize, usize) {
    let mut rows: Vec<(i64, String, i64, String)> = tauri::async_runtime::block_on(async {
        let _ = ensure_unseen_change_column(pool).await;
        let _ = ensure_rating_column(pool).await;

        let session = sqlx::query_as::<_, (i64,)>("SELECT user_id FROM sessions LIMIT 1")
            .fetch_optional(pool)
            .await
            .ok()
            .flatten();

        let Some((user_id,)) = session else {
            return Vec::new();
        };

        sqlx::query_as::<_, (i64, String, i64, String)>(
            "SELECT p.id, p.url, p.current_price, s.parser_type
             FROM products p
             JOIN stores s ON s.id = p.store_id
             WHERE p.user_id = ? AND s.is_active = 1",
        )
        .bind(user_id)
        .fetch_all(pool)
        .await
        .unwrap_or_default()
    });
    rows.sort_by(|a, b| b.3.cmp(&a.3));

    let total = rows.len();
    {
        let (lock, _) = &*state.inner;
        let mut guard = lock.lock().unwrap();
        guard.total_count = total;
        guard.checked_count = 0;
        guard.updated_count = 0;
        guard.avg_item_ms = 2500;
    }
    let _ = app.emit("refresh-status", state.snapshot());

    let cycle_started = Instant::now();
    let mut updated = 0usize;
    let mut wb_session: Option<wildberries::WbSession> = None;
    let mut ozon_session: Option<ozon::OzonSession> = None;
    let mut letu_session: Option<letu::LetuSession> = None;

    for (index, (id, url, old_price, parser_type)) in rows.into_iter().enumerate() {
        if index > 0 {
            std::thread::sleep(Duration::from_millis(1200));
        }

        let parsed_res = match parser_type.as_str() {
            "WILDBERRIES" => {
                ozon_session.take();
                wb_session
                    .get_or_insert_with(|| wildberries::WbSession::new(app))
                    .fetch_product(&url)
            }
            "OZON" => {
                wb_session.take();
                ozon_session
                    .get_or_insert_with(|| ozon::OzonSession::new(app))
                    .fetch_product(&url)
            }
            "LETOILE" => {
                wb_session.take();
                ozon_session.take();
                letu_session
                    .get_or_insert_with(|| letu::LetuSession::new(app))
                    .fetch_product(&url)
            }
            _ => Err("Магазин не поддерживается".to_string()),
        };

        match parsed_res {
            Ok(parsed) => {
                let ok = tauri::async_runtime::block_on(async {
                    let upd = sqlx::query(
                        "UPDATE products
                         SET current_price = ?,
                             image_url = COALESCE(image_url, ?),
                             has_unseen_change = CASE
                                 WHEN current_price != ? THEN 1
                                 ELSE has_unseen_change
                             END,
                             updated_at = CASE
                                 WHEN current_price != ? THEN datetime('now')
                                 ELSE updated_at
                             END,
                             last_checked_at = datetime('now')
                         WHERE id = ?",
                    )
                    .bind(parsed.price)
                    .bind(&parsed.image_url)
                    .bind(parsed.price)
                    .bind(parsed.price)
                    .bind(id)
                    .execute(pool)
                    .await
                    .is_ok();

                    if upd {
                        let last_recorded: Option<(i64,)> = sqlx::query_as(
                            "SELECT price FROM price_history
                             WHERE product_id = ?
                             ORDER BY id DESC
                             LIMIT 1",
                        )
                        .bind(id)
                        .fetch_optional(pool)
                        .await
                        .ok()
                        .flatten();

                        let price_changed = match last_recorded {
                            Some((last_price,)) => last_price != parsed.price,
                            None => true,
                        };

                        if price_changed {
                            let _ = sqlx::query(
                                "INSERT INTO price_history (product_id, price) VALUES (?, ?)",
                            )
                            .bind(id)
                            .bind(parsed.price)
                            .execute(pool)
                            .await;
                        }
                    }

                    upd
                });

                if ok {
                    updated += 1;
                    if parsed.price != old_price {
                        println!(
                            "PRICE CHANGED id={id}: {} -> {} копеек",
                            old_price, parsed.price
                        );
                    }
                }
            }
            Err(e) => {
                eprintln!("Ошибка обновления товара id={id}: {e}");
            }
        }
        let done = index + 1;
        let elapsed_ms = cycle_started.elapsed().as_millis() as u64;
        let avg_ms = (elapsed_ms / done as u64).max(800);

        {
            let (lock, _) = &*state.inner;
            let mut guard = lock.lock().unwrap();
            guard.checked_count = done;
            guard.updated_count = updated;
            guard.avg_item_ms = avg_ms;
        }
        let _ = app.emit("refresh-status", state.snapshot());
    }

    (total, updated)
}

#[tauri::command]
pub fn get_refresh_status(state: State<'_, RefreshState>) -> RefreshStatus {
    state.snapshot()
}

#[tauri::command]
pub fn check_prices_now(state: State<'_, RefreshState>) -> Result<(), String> {
    state.trigger_now(); Ok(())
}

#[derive(serde::Serialize, sqlx::FromRow)]
pub struct PriceHistoryPoint {
    pub id: i64,
    pub price: i64,
    pub checked_at: String,
}

#[derive(serde::Serialize)]
pub struct ProductDetails {
    pub id: i64,
    pub name: String,
    pub url: String,
    pub store_name: String,
    pub current_price: i64,
    pub target_price: Option<i64>,
    pub currency: String,
    pub image_url: Option<String>,
    pub created_at: String,
    pub min_price: i64,
    pub max_price: i64,
    pub history: Vec<PriceHistoryPoint>,
    pub rating: Option<f64>,
}

async fn fetch_product_details(
    id: i64,
    user_id: i64,
    pool: &SqlitePool,
) -> Result<ProductDetails, String> {
    ensure_rating_column(pool).await?;
    let row = sqlx::query_as::<_, (i64, String, String, String, i64, Option<i64>, String, Option<String>, String, Option<f64>)>(
        "SELECT
            p.id,
            p.name,
            p.url,
            s.name AS store_name,
            p.current_price,
            p.target_price,
            p.currency,
            p.image_url,
            p.created_at,
            p.rating
         FROM products p
         JOIN stores s ON s.id = p.store_id
         WHERE p.id = ? AND p.user_id = ?"
    )
    .bind(id)
    .bind(user_id)
    .fetch_optional(pool)
    .await
    .map_err(|e| e.to_string())?
    .ok_or("Товар не найден")?;

    let mut history = sqlx::query_as::<_, PriceHistoryPoint>(
        "SELECT id, price, recorded_at AS checked_at
         FROM price_history
         WHERE product_id = ?
         ORDER BY id ASC"
    )
    .bind(id)
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?;

    if history.is_empty() {
        sqlx::query(
            "INSERT INTO price_history (product_id, price, recorded_at) VALUES (?, ?, ?)"
        )
        .bind(id)
        .bind(row.4)
        .bind(&row.8)
        .execute(pool)
        .await
        .map_err(|e| e.to_string())?;

        history = sqlx::query_as::<_, PriceHistoryPoint>(
            "SELECT id, price, recorded_at AS checked_at
             FROM price_history
             WHERE product_id = ?
             ORDER BY id ASC"
        )
        .bind(id)
        .fetch_all(pool)
        .await
        .map_err(|e| e.to_string())?;
    }

    let mut filtered_history: Vec<PriceHistoryPoint> = Vec::with_capacity(history.len());
    for point in history {
        let same_as_prev = filtered_history
            .last()
            .map(|prev| prev.price == point.price)
            .unwrap_or(false);

        if !same_as_prev {
            filtered_history.push(point);
        }
    }

    let min_price = filtered_history.iter().map(|h| h.price).min().unwrap_or(row.4);
    let max_price = filtered_history.iter().map(|h| h.price).max().unwrap_or(row.4);

    Ok(ProductDetails {
        id: row.0,
        name: row.1,
        url: row.2,
        store_name: row.3,
        current_price: row.4,
        target_price: row.5,
        currency: row.6,
        image_url: row.7,
        created_at: row.8,
        min_price,
        max_price,
        history: filtered_history,
        rating: row.9,
    })
}

#[tauri::command]
pub async fn get_product_details(
    id: i64,
    pool: State<'_, SqlitePool>,
) -> Result<ProductDetails, String> {
    let pool = pool.inner();

    let (user_id,) = sqlx::query_as::<_, (i64,)>("SELECT user_id FROM sessions LIMIT 1")
        .fetch_optional(pool)
        .await
        .map_err(|e| e.to_string())?
        .ok_or("Сначала войди в аккаунт")?;

    fetch_product_details(id, user_id, pool).await
}

#[tauri::command]
pub async fn mark_product_seen(id: i64, pool: State<'_, SqlitePool>) -> Result<(), String> {
    sqlx::query("UPDATE products SET has_unseen_change = 0 WHERE id = ?")
        .bind(id)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn refresh_product(
    app: AppHandle,
    id: i64,
    pool: State<'_, SqlitePool>,
) -> Result<ProductDetails, String> {
    let pool = pool.inner();
    let _ = ensure_rating_column(pool).await;

    let (user_id,) = sqlx::query_as::<_, (i64,)>("SELECT user_id FROM sessions LIMIT 1")
        .fetch_optional(pool)
        .await
        .map_err(|e| e.to_string())?
        .ok_or("Сначала войди в аккаунт")?;

    let row = sqlx::query_as::<_, (String, i64, String)>(
        "SELECT p.url, p.current_price, s.parser_type
         FROM products p
         JOIN stores s ON s.id = p.store_id
         WHERE p.id = ? AND p.user_id = ? AND s.is_active = 1",
    )
    .bind(id)
    .bind(user_id)
    .fetch_optional(pool)
    .await
    .map_err(|e| e.to_string())?
    .ok_or("Товар не найден")?;

    let (url, old_price, parser_type) = row;

    let parsed = match parser_type.as_str() {
        "WILDBERRIES" => wildberries::parse_product(&app, &url).await?,
        "OZON" => ozon::parse_product(&app, &url).await?,
        "LETOILE" => letu::parse_product(&app, &url).await?,
        _ => return Err("Парсер этого магазина пока не реализован".into()),
    };

    sqlx::query(
        "UPDATE products
        SET current_price = ?,
            image_url = COALESCE(image_url, ?),
            rating = COALESCE(?, rating),
            has_unseen_change = CASE
                WHEN current_price != ? THEN 1
                ELSE has_unseen_change
            END,
            updated_at = CASE
                WHEN current_price != ? THEN datetime('now')
                ELSE updated_at
            END,
            last_checked_at = datetime('now')
        WHERE id = ? AND user_id = ?",
    )
    .bind(parsed.price)
    .bind(&parsed.image_url)
    .bind(parsed.rating)
    .bind(parsed.price)
    .bind(id)
    .bind(user_id)
    .execute(pool)
    .await
    .map_err(|e| e.to_string())?;

    let last_recorded: Option<(i64,)> = sqlx::query_as(
        "SELECT price FROM price_history
         WHERE product_id = ?
         ORDER BY id DESC
         LIMIT 1",
    )
    .bind(id)
    .fetch_optional(pool)
    .await
    .map_err(|e| e.to_string())?;

    let price_changed = match last_recorded {
        Some((last_price,)) => last_price != parsed.price,
        None => true,
    };

    if price_changed {
        sqlx::query("INSERT INTO price_history (product_id, price) VALUES (?, ?)")
            .bind(id)
            .bind(parsed.price)
            .execute(pool)
            .await
            .map_err(|e| e.to_string())?;
    }

    if parsed.price != old_price {
        println!(
            "SINGLE REFRESH CHANGED id={id}: {} -> {} копеек",
            old_price, parsed.price
        );
    }

    fetch_product_details(id, user_id, pool).await
}

#[tauri::command]
pub async fn set_target_price(
    id: i64,
    target_price: Option<i64>,
    pool: State<'_, SqlitePool>,
) -> Result<(), String> {
    let pool = pool.inner();

    let (user_id,) = sqlx::query_as::<_, (i64,)>("SELECT user_id FROM sessions LIMIT 1")
        .fetch_optional(pool)
        .await
        .map_err(|e| e.to_string())?
        .ok_or("Сначала войди в аккаунт")?;

    if let Some(price) = target_price {
        if price <= 0 {
            return Err("Целевая цена должна быть больше 0".into());
        }
    }

    let result = sqlx::query(
        "UPDATE products
         SET target_price = ?,
             updated_at = datetime('now')
         WHERE id = ? AND user_id = ?",
    )
    .bind(target_price)
    .bind(id)
    .bind(user_id)
    .execute(pool)
    .await
    .map_err(|e| e.to_string())?;

    if result.rows_affected() == 0 {
        return Err("Товар не найден".into());
    }

    Ok(())
}

async fn ensure_pinned_column(pool: &SqlitePool) -> Result<(), String> {
    let has_col = sqlx::query_as::<_, (i64, String)>(
        "SELECT cid, name FROM pragma_table_info('products') WHERE name = 'is_pinned'",
    )
    .fetch_optional(pool)
    .await
    .map_err(|e| e.to_string())?
    .is_some();

    if !has_col {
        sqlx::query("ALTER TABLE products ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0")
            .execute(pool)
            .await
            .map_err(|e| e.to_string())?;
    }

    Ok(())
}

async fn ensure_unseen_change_column(pool: &SqlitePool) -> Result<(), String> {
    let has_col = sqlx::query_as::<_, (i64, String)>(
        "SELECT cid, name FROM pragma_table_info('products') WHERE name = 'has_unseen_change'"
    )
    .fetch_optional(pool)
    .await
    .map_err(|e| e.to_string())?
    .is_some();

    if !has_col {
        sqlx::query(
            "ALTER TABLE products ADD COLUMN has_unseen_change INTEGER NOT NULL DEFAULT 0"
        )
        .execute(pool)
        .await
        .map_err(|e| e.to_string())?;
    }

    Ok(())
}

const MAX_PRODUCTS: i64 = 30;
const MAX_PINNED_PRODUCTS: i64 = 3;

#[tauri::command]
pub async fn toggle_pin_product(id: i64, pool: State<'_, SqlitePool>) -> Result<bool, String> {
    let pool = pool.inner();
    ensure_pinned_column(pool).await?;

    let (user_id,) = sqlx::query_as::<_, (i64,)>("SELECT user_id FROM sessions LIMIT 1")
        .fetch_optional(pool)
        .await
        .map_err(|e| e.to_string())?
        .ok_or("Сначала войди в аккаунт")?;

    let current =
        sqlx::query_as::<_, (bool,)>("SELECT is_pinned FROM products WHERE id = ? AND user_id = ?")
            .bind(id)
            .bind(user_id)
            .fetch_optional(pool)
            .await
            .map_err(|e| e.to_string())?
            .ok_or("Товар не найден")?;

    let next = !current.0;

    if next {
        let (pinned_count,) = sqlx::query_as::<_, (i64,)>(
            "SELECT COUNT(*) FROM products WHERE user_id = ? AND is_pinned = 1",
        )
        .bind(user_id)
        .fetch_one(pool)
        .await
        .map_err(|e| e.to_string())?;

        if pinned_count >= MAX_PINNED_PRODUCTS {
            return Err("Можно закрепить максимум 3 товара".into());
        }
    }

    sqlx::query(
        "UPDATE products
         SET is_pinned = ?,
             updated_at = datetime('now')
         WHERE id = ? AND user_id = ?",
    )
    .bind(next)
    .bind(id)
    .bind(user_id)
    .execute(pool)
    .await
    .map_err(|e| e.to_string())?;

    Ok(next)
}