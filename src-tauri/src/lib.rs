mod database;
mod commands;
mod parsers;
use tauri::Manager;
use std::time::Duration;

const GITHUB_REPO: &str = "xxnnx/Jimmy";
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Rust работает! {}", name)
}

#[derive(serde::Deserialize)]
struct GithubReleaseApi {
    id: u64,
    tag_name: String,
    name: Option<String>,
    body: Option<String>,
    html_url: String,
    published_at: Option<String>,
    created_at: Option<String>,
    prerelease: bool,
    draft: bool,
}

#[derive(serde::Serialize)]
struct GithubRelease {
    id: u64,
    tag_name: String,
    title: String,
    body: String,
    html_url: String,
    published_at: String,
    prerelease: bool,
}

#[derive(serde::Serialize)]
struct NewsResponse {current_version: String, releases: Vec<GithubRelease>}

#[tauri::command]
async fn get_github_releases(app: tauri::AppHandle) -> Result<NewsResponse, String> {
    let current_version = app.package_info().version.to_string();

    let url = format!("https://api.github.com/repos/{GITHUB_REPO}/releases?per_page=20");

    let client = reqwest::Client::builder().timeout(Duration::from_secs(10)).user_agent("Jimmy").build().map_err(|e| e.to_string())?;

    let response = client.get(&url).header("Accept", "application/vnd.github+json").send().await.map_err(|e| format!("Не удалось подключиться к GitHub: {e}"))?;

    let status = response.status();

    if status.as_u16() == 404 { return Err("Репозиторий или релизы не найдены на GitHub".into());}
    if status.as_u16() == 403 || status.as_u16() == 429 { return Err("Лимит запросов GitHub API временно исчерпан, попробуй позже".into());}

    if !status.is_success() { return Err(format!("GitHub API вернул HTTP {status}"));}

    let text = response.text().await.map_err(|e| format!("Ошибка чтения ответа GitHub: {e}"))?;

    let raw: Vec<GithubReleaseApi> = serde_json::from_str(&text).map_err(|e| format!("Ошибка разбора JSON GitHub: {e}"))?;

    let releases = raw.into_iter().filter(|r| !r.draft).map(|r| {
            let title = r.name.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| r.tag_name.clone());
            let date = r.published_at.or(r.created_at).unwrap_or_default();

            GithubRelease {
                id: r.id,
                tag_name: r.tag_name,
                title,
                body: r.body.unwrap_or_default(),
                html_url: r.html_url,
                published_at: date,
                prerelease: r.prerelease,
            }
        })
        .collect();

    Ok(NewsResponse {current_version, releases,})
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let refresh_state = commands::products::RefreshState::new();

    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .manage(refresh_state.clone())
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
            get_github_releases,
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
            commands::products::mark_product_seen,
            commands::auth::get_last_account,
            commands::auth::quick_login,
            commands::auth::forget_last_account,
            commands::auth::change_password,
            commands::auth::get_account_info,
            commands::auth::change_email,
            commands::auth::change_username,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}