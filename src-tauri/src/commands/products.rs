use sqlx::SqlitePool;
use tauri::State;
use url::Url;

use crate::parsers::wildberries;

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

    let parsed_url = Url::parse(url)
        .map_err(|_| "Некорректная ссылка".to_string())?;

    if parsed_url.scheme() != "https" && parsed_url.scheme() != "http" {
        return Err("Поддерживаются только HTTP и HTTPS ссылки".into());
    }

    let host = parsed_url
        .host_str()
        .ok_or("Не удалось определить магазин")?
        .to_lowercase();

    let pool = pool.inner();

    let store = sqlx::query_as::<_, (i64, String)>(
        "SELECT id, parser_type FROM stores WHERE is_active = 1"
    )
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?
    .into_iter()
    .find(|(_, parser_type)| {
        match parser_type.as_str() {
            "WILDBERRIES" => host == "wildberries.ru" || host.ends_with(".wildberries.ru"),
            "OZON" => host == "ozon.ru" || host.ends_with(".ozon.ru"),
            "LETOILE" => host == "letu.ru" || host.ends_with(".letu.ru"),
            _ => false,
        }
    })
    .ok_or("Этот магазин пока не поддерживается")?;

    let session = sqlx::query_as::<_, (i64,)>(
        "SELECT user_id FROM sessions LIMIT 1"
    )
    .fetch_optional(pool)
    .await
    .map_err(|e| e.to_string())?
    .ok_or("Сначала войди в аккаунт")?;

    let product = match store.1.as_str() {
        "WILDBERRIES" => wildberries::parse_product(&app, url).await?,
        _ => return Err("Парсер этого магазина пока не реализован".into()),
    };

    let result = sqlx::query(
        "INSERT INTO products
         (user_id, store_id, name, url, current_price, image_url)
         VALUES (?, ?, ?, ?, ?, ?)"
    )
    .bind(session.0)
    .bind(store.0)
    .bind(&product.name)
    .bind(url)
    .bind(product.price)
    .bind(&product.image_url)
    .execute(pool)
    .await
    .map_err(|e| e.to_string())?;

    Ok(result.last_insert_rowid())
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
}

#[tauri::command]
pub async fn get_products(
    pool: State<'_, SqlitePool>,
) -> Result<Vec<Product>, String> {
    let pool = pool.inner();

    let (user_id,) = sqlx::query_as::<_, (i64,)>(
        "SELECT user_id FROM sessions LIMIT 1"
    )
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
            p.currency
         FROM products p
         JOIN stores s ON s.id = p.store_id
         WHERE p.user_id = ?
         ORDER BY p.created_at DESC"
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?;

    Ok(products)
}

#[tauri::command]
pub async fn delete_product(
    id: i64,
    pool: State<'_, SqlitePool>,
) -> Result<(), String> {
    let pool = pool.inner();

    let (user_id,) = sqlx::query_as::<_, (i64,)>(
        "SELECT user_id FROM sessions LIMIT 1"
    )
    .fetch_optional(pool)
    .await
    .map_err(|e| e.to_string())?
    .ok_or("Сначала войди в аккаунт")?;

    let result = sqlx::query(
        "DELETE FROM products WHERE id = ? AND user_id = ?"
    )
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
