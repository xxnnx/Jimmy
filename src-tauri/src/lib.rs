mod database;
mod commands;
mod parsers;
use tauri::Manager;
use std::collections::HashSet;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Rust работает! {}", name)
}
#[derive(Clone, serde::Serialize)]
struct AppMetrics {
    memory_mb: f64,
    cpu_percent: f32,
    uptime_secs: u64,
    db_size_bytes: u64,
}

struct MetricsInner {
    system: System,
    started_at: Instant,
    db_path: Option<String>,
    last_refresh: Option<Instant>,
    cached: AppMetrics,
}

struct AppMetricsState(Mutex<MetricsInner>);

impl AppMetricsState {
    fn new() -> Self {
        let mut system = System::new();
        system.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing().with_memory().with_cpu(),
        );

        Self(Mutex::new(MetricsInner {
            system,
            started_at: Instant::now(),
            db_path: None,
            last_refresh: None,
            cached: AppMetrics {
                memory_mb: 0.0,
                cpu_percent: 0.0,
                uptime_secs: 0,
                db_size_bytes: 0,
            },
        }))
    }
}

fn measure_db_bytes(path: &str) -> u64 {
    let main_bytes = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    let wal_bytes = std::fs::metadata(format!("{path}-wal"))
        .map(|m| m.len())
        .unwrap_or(0);
    main_bytes.saturating_add(wal_bytes)
}

#[tauri::command]
async fn get_app_metrics(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppMetricsState>,
) -> Result<AppMetrics, String> {
    let known_db_path = {
        let inner = state.0.lock().unwrap();
        inner.db_path.clone()
    };

    let resolved_db_path = if known_db_path.is_some() {
        known_db_path
    } else if let Some(pool) = app.try_state::<sqlx::SqlitePool>() {
        let rows = sqlx::query_as::<_, (i64, String, String)>("PRAGMA database_list")
            .fetch_all(pool.inner())
            .await
            .unwrap_or_default();

        rows.into_iter()
            .find(|(_, name, file)| name == "main" && !file.is_empty())
            .map(|(_, _, file)| file)
    } else {
        None
    };

    let mut inner = state.0.lock().unwrap();

    if inner.db_path.is_none() {
        inner.db_path = resolved_db_path;
    }

    let uptime_secs = inner.started_at.elapsed().as_secs();
    let db_size_bytes = inner
        .db_path
        .as_deref()
        .map(measure_db_bytes)
        .unwrap_or(0);

    if let Some(last) = inner.last_refresh {
        if last.elapsed() < Duration::from_millis(400) {
            let mut snap = inner.cached.clone();
            snap.uptime_secs = uptime_secs;
            snap.db_size_bytes = db_size_bytes;
            return Ok(snap);
        }
    }

    let Ok(current_pid) = sysinfo::get_current_pid() else {
        let mut snap = inner.cached.clone();
        snap.uptime_secs = uptime_secs;
        snap.db_size_bytes = db_size_bytes;
        return Ok(snap);
    };

    inner.system.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing().with_memory().with_cpu(),
    );

    let mut tracked_pids: HashSet<Pid> = HashSet::new();
    tracked_pids.insert(current_pid);

    loop {
        let mut added = false;
        for (&pid, proc_) in inner.system.processes() {
            if !tracked_pids.contains(&pid) {
                if let Some(parent) = proc_.parent() {
                    if tracked_pids.contains(&parent) {
                        tracked_pids.insert(pid);
                        added = true;
                    }
                }
            }
        }
        if !added {
            break;
        }
    }

    let mut total_memory_bytes: u64 = 0;
    let mut total_cpu_raw: f32 = 0.0;

    for pid in tracked_pids {
        if let Some(proc_) = inner.system.process(pid) {
            total_memory_bytes = total_memory_bytes.saturating_add(proc_.memory());
            total_cpu_raw += proc_.cpu_usage();
        }
    }

    let cores = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(1) as f32;

    let metrics = AppMetrics {
        memory_mb: total_memory_bytes as f64 / (1024.0 * 1024.0),
        cpu_percent: (total_cpu_raw / cores).clamp(0.0, 100.0),
        uptime_secs,
        db_size_bytes,
    };

    inner.last_refresh = Some(Instant::now());
    inner.cached = metrics.clone();
    Ok(metrics)
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let refresh_state = commands::products::RefreshState::new();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(refresh_state.clone())
        .manage(AppMetricsState::new())
        .setup(move |app| {
            tauri::async_runtime::block_on(async {
                let pool = database::init_db().await;
                app.manage(pool);
                Ok::<(), Box<dyn std::error::Error>>(())
            })?;

            commands::products::start_price_scheduler(
                app.handle().clone(),
                refresh_state.clone(),
            );

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            greet,
            get_app_metrics,
            commands::auth::register,
            commands::auth::login,
            commands::auth::get_current_user,
            commands::auth::logout,
            commands::stores::get_stores,
            commands::products::add_product,
            commands::products::get_products,
            commands::products::delete_product,
            commands::products::get_refresh_status,
            commands::products::check_prices_now,
            commands::products::get_product_details,
            commands::products::set_target_price,
            commands::products::toggle_pin_product,
            commands::products::refresh_product,
            commands::auth::get_last_account,
            commands::auth::quick_login,
            commands::auth::forget_last_account,
            commands::auth::change_password,
            commands::auth::get_account_info,
            commands::auth::change_email,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}