mod database;
mod commands;
mod parsers;
use tauri::Manager;

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Привет, {}! Rust успешно работает!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            tauri::async_runtime::block_on(async {
                let pool = database::init_db().await;
                app.manage(pool);
                Ok::<(), Box<dyn std::error::Error>>(())
            })?;

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![greet, commands::auth::register, commands::auth::login, commands::auth::get_current_user,
            commands::auth::logout,
            commands::stores::get_stores,
            commands::products::add_product,
            commands::products::get_products,
            commands::products::delete_product])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}