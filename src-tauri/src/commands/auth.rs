
use argon2::{
    password_hash::{
        rand_core::OsRng,
        PasswordHash,
        PasswordHasher,
        PasswordVerifier,
        SaltString,
    },
    Argon2,
};
use sqlx::SqlitePool;
use tauri::State;

#[tauri::command]
pub async fn register(username: String, email: String, password: String, pool: State<'_, SqlitePool>,) -> Result<String, String> {

    if username.trim().is_empty() || email.trim().is_empty() || password.is_empty(){
        return Err("Заполни все поля".into());
    }

    if password.len() < 8 {
        return Err("Пароль должен содержать минимум 8 символов".into());
    }

    let existing = sqlx::query(
        "SELECT id FROM users WHERE username = ? OR email = ?"
    )
    .bind(username.trim())
    .bind(email.trim().to_lowercase())
    .fetch_optional(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    if existing.is_some() {
        return Err("Пользователь с таким логином или email уже существует".into());
    }

    let salt = SaltString::generate(&mut OsRng);

    let password_hash = Argon2::default().hash_password(password.as_bytes(), &salt).map_err(|e| e.to_string())?.to_string();

    sqlx::query("INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)")
    .bind(username.trim())
    .bind(email.trim().to_lowercase())
    .bind(password_hash)
    .execute(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    Ok("Регистрация успешна!".into())
}


#[tauri::command]
pub async fn login(username: String, password: String, pool: State<'_, SqlitePool>,) -> Result<i64, String> {
    if username.trim().is_empty() || password.is_empty() { return Err("Заполни все поля".into()); }

    let user = sqlx::query_as::<_, (i64, String)>(
        "SELECT id, password_hash FROM users WHERE username = ?"
    )
    .bind(username.trim())
    .fetch_optional(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    let Some((user_id, password_hash)) = user else { return Err("Неверный логин или пароль".into()); };

    let parsed_hash = PasswordHash::new(&password_hash)
        .map_err(|e| e.to_string())?;

    Argon2::default()
        .verify_password(password.as_bytes(), &parsed_hash)
        .map_err(|_| "Неверный логин или пароль".to_string())?;

    sqlx::query("INSERT OR REPLACE INTO sessions (user_id) VALUES (?)")
    .bind(user_id)
    .execute(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    Ok(user_id)
}

#[tauri::command]
pub async fn get_current_user(pool: State<'_, SqlitePool>,) -> Result<Option<(i64, String)>, String> {
    let user = sqlx::query_as::<_, (i64, String)>(
        "SELECT users.id, users.username
         FROM sessions
         JOIN users ON users.id = sessions.user_id
         LIMIT 1"
    )
    .fetch_optional(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    Ok(user)
}

#[tauri::command]
pub async fn logout(pool: State<'_, SqlitePool>) -> Result<(), String> {
    sqlx::query("DELETE from sessions").execute(pool.inner()).await.map_err(|e| e.to_string())?;
    Ok(()) 
}

