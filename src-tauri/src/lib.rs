mod database;
mod commands;
mod parsers;
use tauri::Manager;
use std::time::Duration;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{MenuBuilder, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::image::Image;

struct AppExitFlag(AtomicBool);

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
        .manage(AppExitFlag(AtomicBool::new(false)))
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    let should_exit = window
                        .app_handle()
                        .try_state::<AppExitFlag>()
                        .map(|f| f.0.load(Ordering::Relaxed))
                        .unwrap_or(false);

                    if !should_exit {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        })
        .setup(move |app| {
            #[cfg(desktop)]
            if let Err(err) = app
                .handle()
                .plugin(tauri_plugin_updater::Builder::new().build())
            {
                eprintln!("Updater init error: {err}");
            }

            let show_item =
                MenuItem::with_id(app, "show", "Открыть Jimmy", true, None::<&str>)?;
            let check_item =
                MenuItem::with_id(app, "check_now", "Проверить цены сейчас", true, None::<&str>)?;
            let quit_item =
                MenuItem::with_id(app, "quit", "Закрыть", true, None::<&str>)?;

            let tray_menu = MenuBuilder::new(app)
                .item(&show_item)
                .item(&check_item)
                .separator()
                .item(&quit_item)
                .build()?;

            let tray_builder = TrayIconBuilder::<tauri::Wry>::with_id("main-tray")
                .tooltip("Jimmy")
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                    "check_now" => {
                        if let Some(state) = app.try_state::<commands::products::RefreshState>() {
                            state.trigger_now();
                        }
                    }
                    "quit" => {
                        if let Some(flag) = app.try_state::<AppExitFlag>() {
                            flag.0.store(true, Ordering::Relaxed);
                        }
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, ..} = event
                    {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            let visible = win.is_visible().unwrap_or(false);
                            if visible {
                                let _ = win.hide();
                            } else {
                                let _ = win.show();
                                let _ = win.unminimize();
                                let _ = win.set_focus();
                            }
                        }
                    }
                });

            let png_bytes = include_bytes!("../icons/tray-icon.png");
            let decoded = image::load_from_memory_with_format(png_bytes, image::ImageFormat::Png)
                .expect("не удалось декодировать PNG")
                .into_rgba8();

            let (width, height) = decoded.dimensions();
            let tray_icon = Image::new_owned(decoded.into_raw(), width, height);

            let _tray = tray_builder
                .icon(tray_icon)
                .build(app)?;

            let pool = tauri::async_runtime::block_on(async {
                database::init_db().await
            });
            println!("DB initialized, managing pool...");
            app.manage(pool);
            commands::products::start_price_scheduler(app.handle().clone(), refresh_state.clone());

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