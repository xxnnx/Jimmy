mod database;
mod commands;
mod parsers;
use tauri::Manager;

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Rust работает! {}", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let refresh_state = commands::products::RefreshState::new();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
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
            commands::auth::change_username,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}