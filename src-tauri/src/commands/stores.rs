use sqlx::SqlitePool;
use tauri::State;

#[derive(serde::Serialize, sqlx::FromRow)]
pub struct Store {
    pub id: i64,
    pub name: String,
    pub base_url: String,
    pub parser_type: String,
}

#[tauri::command]
pub async fn get_stores(pool: State<'_, SqlitePool>) -> Result<Vec<Store>, String> {
    let stores = sqlx::query_as::<_, Store>(
        "SELECT id, name, base_url, parser_type FROM stores WHERE is_active = 1",
    )
    .fetch_all(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    Ok(stores)
}
