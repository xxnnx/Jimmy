use sqlx::sqlite::{SqliteConnectOptions, SqlitePool};
use std::fs;

pub async fn init_db() -> SqlitePool {
    let db_dir = dirs::data_local_dir()
        .expect("Cannot find local data directory")
        .join("fairEye");

    fs::create_dir_all(&db_dir).expect("Cannot create database directory");

    let db_path = db_dir.join("fairEye.db");

    let options = SqliteConnectOptions::new()
        .filename(db_path)
        .create_if_missing(true)
        .foreign_keys(true);

    let pool = SqlitePool::connect_with(options)
        .await
        .expect("Cannot connect to database");

    let tables = sqlx::query_scalar::<_, String>(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    )
    .fetch_all(&pool)
    .await
    .expect("Cannot read tables");

    println!("DATABASE TABLES: {:?}", tables);

    sqlx::migrate!("./migrations")
        .run(&pool)
        .await
        .expect("Database migration failed");

    pool
}
