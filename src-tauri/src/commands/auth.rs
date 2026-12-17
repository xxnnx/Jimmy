use argon2::{
    Argon2,
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString, rand_core::OsRng},
};
use sqlx::SqlitePool;
use tauri::State;

#[tauri::command]
pub async fn register(
    username: String,
    email: String,
    password: String,
    pool: State<'_, SqlitePool>,
) -> Result<String, String> {
    if username.trim().is_empty() || email.trim().is_empty() || password.is_empty() {
        return Err("Заполни все поля".into());
    }

    if password.len() < 8 {
        return Err("Пароль должен содержать минимум 8 символов".into());
    }

    let existing = sqlx::query("SELECT id FROM users WHERE username = ? OR email = ?")
        .bind(username.trim())
        .bind(email.trim().to_lowercase())
        .fetch_optional(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    if existing.is_some() {
        return Err("Пользователь с таким логином или email уже существует".into());
    }

    let salt = SaltString::generate(&mut OsRng);

    let password_hash = Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map_err(|e| e.to_string())?
        .to_string();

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
pub async fn login(
    username: String,
    password: String,
    pool: State<'_, SqlitePool>,
) -> Result<i64, String> {
    if username.trim().is_empty() || password.is_empty() {
        return Err("Заполни все поля".into());
    }

    let user = sqlx::query_as::<_, (i64, String)>(
        "SELECT id, password_hash FROM users WHERE username = ?",
    )
    .bind(username.trim())
    .fetch_optional(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    let Some((user_id, password_hash)) = user else {
        return Err("Неверный логин или пароль".into());
    };

    let parsed_hash = PasswordHash::new(&password_hash).map_err(|e| e.to_string())?;

    Argon2::default()
        .verify_password(password.as_bytes(), &parsed_hash)
        .map_err(|_| "Неверный логин или пароль".to_string())?;

    sqlx::query("INSERT OR REPLACE INTO sessions (user_id) VALUES (?)")
        .bind(user_id)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;
    remember_account(pool.inner(), user_id).await?;

    Ok(user_id)
}

#[tauri::command]
pub async fn get_current_user(
    pool: State<'_, SqlitePool>,
) -> Result<Option<(i64, String)>, String> {
    let user = sqlx::query_as::<_, (i64, String)>(
        "SELECT users.id, users.username
         FROM sessions
         JOIN users ON users.id = sessions.user_id
         LIMIT 1",
    )
    .fetch_optional(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    Ok(user)
}

#[tauri::command]
pub async fn logout(pool: State<'_, SqlitePool>) -> Result<(), String> {
    sqlx::query("DELETE from sessions")
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(serde::Serialize, sqlx::FromRow)]
pub struct SavedAccount {
    pub id: i64,
    pub username: String,
    pub email: String,
}

async fn ensure_saved_accounts_table(pool: &SqlitePool) -> Result<(), String> {
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS saved_accounts (
            user_id INTEGER PRIMARY KEY,
            last_used_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )",
    )
    .execute(pool)
    .await
    .map_err(|e| e.to_string())?;
    Ok(())
}

async fn remember_account(pool: &SqlitePool, user_id: i64) -> Result<(), String> {
    ensure_saved_accounts_table(pool).await?;
    sqlx::query(
        "INSERT INTO saved_accounts (user_id, last_used_at)
         VALUES (?, datetime('now'))
         ON CONFLICT(user_id) DO UPDATE SET last_used_at = datetime('now')",
    )
    .bind(user_id)
    .execute(pool)
    .await
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn get_last_account(pool: State<'_, SqlitePool>) -> Result<Option<SavedAccount>, String> {
    ensure_saved_accounts_table(pool.inner()).await?;

    let account = sqlx::query_as::<_, SavedAccount>(
        "SELECT u.id, u.username, u.email
         FROM saved_accounts sa
         JOIN users u ON u.id = sa.user_id
         ORDER BY sa.last_used_at DESC
         LIMIT 1",
    )
    .fetch_optional(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    Ok(account)
}

#[tauri::command]
pub async fn quick_login(
    user_id: i64,
    pool: State<'_, SqlitePool>,
) -> Result<(i64, String), String> {
    ensure_saved_accounts_table(pool.inner()).await?;

    let account = sqlx::query_as::<_, (i64, String)>(
        "SELECT u.id, u.username
         FROM saved_accounts sa
         JOIN users u ON u.id = sa.user_id
         WHERE sa.user_id = ?",
    )
    .bind(user_id)
    .fetch_optional(pool.inner())
    .await
    .map_err(|e| e.to_string())?
    .ok_or("Сохранённый аккаунт не найден")?;

    sqlx::query("DELETE FROM sessions")
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    sqlx::query("INSERT INTO sessions (user_id) VALUES (?)")
        .bind(account.0)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    remember_account(pool.inner(), account.0).await?;

    Ok(account)
}

#[tauri::command]
pub async fn forget_last_account(user_id: i64, pool: State<'_, SqlitePool>) -> Result<(), String> {
    ensure_saved_accounts_table(pool.inner()).await?;

    sqlx::query("DELETE FROM saved_accounts WHERE user_id = ?")
        .bind(user_id)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub async fn change_password(
    current_password: String,
    new_password: String,
    pool: State<'_, SqlitePool>,
) -> Result<(), String> {
    if current_password.is_empty() || new_password.is_empty() {
        return Err("Заполни все поля".into());
    }

    if new_password.len() < 8 {
        return Err("Новый пароль должен содержать минимум 8 символов".into());
    }

    if current_password == new_password {
        return Err("Новый пароль должен отличаться от текущего".into());
    }

    let (user_id,) = sqlx::query_as::<_, (i64,)>("SELECT user_id FROM sessions LIMIT 1")
        .fetch_optional(pool.inner())
        .await
        .map_err(|e| e.to_string())?
        .ok_or("Сначала войди в аккаунт")?;

    let (password_hash,) =
        sqlx::query_as::<_, (String,)>("SELECT password_hash FROM users WHERE id = ?")
            .bind(user_id)
            .fetch_optional(pool.inner())
            .await
            .map_err(|e| e.to_string())?
            .ok_or("Пользователь не найден")?;

    let parsed_hash = PasswordHash::new(&password_hash).map_err(|e| e.to_string())?;

    Argon2::default()
        .verify_password(current_password.as_bytes(), &parsed_hash)
        .map_err(|_| "Текущий пароль указан неверно".to_string())?;

    let salt = SaltString::generate(&mut OsRng);
    let new_hash = Argon2::default()
        .hash_password(new_password.as_bytes(), &salt)
        .map_err(|e| e.to_string())?
        .to_string();

    sqlx::query("UPDATE users SET password_hash = ? WHERE id = ?")
        .bind(new_hash)
        .bind(user_id)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub async fn get_account_info(pool: State<'_, SqlitePool>) -> Result<(String, String), String> {
    let (user_id,) = sqlx::query_as::<_, (i64,)>("SELECT user_id FROM sessions LIMIT 1")
        .fetch_optional(pool.inner())
        .await
        .map_err(|e| e.to_string())?
        .ok_or("Сначала войди в аккаунт")?;

    let info =
        sqlx::query_as::<_, (String, String)>("SELECT username, email FROM users WHERE id = ?")
            .bind(user_id)
            .fetch_optional(pool.inner())
            .await
            .map_err(|e| e.to_string())?
            .ok_or("Пользователь не найден")?;

    Ok(info)
}

#[tauri::command]
pub async fn change_email(
    new_email: String,
    current_password: String,
    pool: State<'_, SqlitePool>,
) -> Result<String, String> {
    let clean_email = new_email.trim().to_lowercase();

    if clean_email.is_empty() || current_password.is_empty() {
        return Err("Заполни все поля".into());
    }

    if !clean_email.contains('@') || !clean_email.contains('.') {
        return Err("Введи корректный email".into());
    }

    let (user_id,) = sqlx::query_as::<_, (i64,)>("SELECT user_id FROM sessions LIMIT 1")
        .fetch_optional(pool.inner())
        .await
        .map_err(|e| e.to_string())?
        .ok_or("Сначала войди в аккаунт")?;

    let (current_email, password_hash) = sqlx::query_as::<_, (String, String)>(
        "SELECT email, password_hash FROM users WHERE id = ?",
    )
    .bind(user_id)
    .fetch_optional(pool.inner())
    .await
    .map_err(|e| e.to_string())?
    .ok_or("Пользователь не найден")?;

    if current_email == clean_email {
        return Err("Новая почта совпадает с текущей".into());
    }

    let parsed_hash = PasswordHash::new(&password_hash).map_err(|e| e.to_string())?;

    Argon2::default()
        .verify_password(current_password.as_bytes(), &parsed_hash)
        .map_err(|_| "Текущий пароль указан неверно".to_string())?;

    let taken = sqlx::query_as::<_, (i64,)>("SELECT id FROM users WHERE email = ? AND id != ?")
        .bind(&clean_email)
        .bind(user_id)
        .fetch_optional(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    if taken.is_some() {
        return Err("Эта почта уже используется".into());
    }

    sqlx::query("UPDATE users SET email = ? WHERE id = ?")
        .bind(&clean_email)
        .bind(user_id)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    Ok(clean_email)
}

#[tauri::command]
pub async fn change_username(
    new_username: String,
    current_password: String,
    pool: State<'_, SqlitePool>,
) -> Result<String, String> {
    let clean_name = new_username.trim();

    if clean_name.is_empty() || current_password.is_empty() {
        return Err("Заполни все поля".into());
    }
    if clean_name.len() < 3 {
        return Err("Имя должно содержать минимум 3 символа".into());
    }
    if clean_name.len() > 32 {
        return Err("Имя слишком длинное (максимум 32 символа)".into());
    }

    let (user_id,) = sqlx::query_as::<_, (i64,)>("SELECT user_id FROM sessions LIMIT 1")
        .fetch_optional(pool.inner())
        .await
        .map_err(|e| e.to_string())?
        .ok_or("Сначала войди в аккаунт")?;

    let (current_name, password_hash) = sqlx::query_as::<_, (String, String)>(
        "SELECT username, password_hash FROM users WHERE id = ?",
    )
    .bind(user_id)
    .fetch_optional(pool.inner())
    .await
    .map_err(|e| e.to_string())?
    .ok_or("Пользователь не найден")?;

    if current_name == clean_name {
        return Err("Новое имя совпадает с текущим".into());
    }

    let parsed_hash = PasswordHash::new(&password_hash).map_err(|e| e.to_string())?;

    Argon2::default()
        .verify_password(current_password.as_bytes(), &parsed_hash)
        .map_err(|_| "Текущий пароль указан неверно".to_string())?;

    let taken = sqlx::query_as::<_, (i64,)>(
        "SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?",
    )
    .bind(clean_name)
    .bind(user_id)
    .fetch_optional(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    if taken.is_some() {
        return Err("Это имя уже занято другим пользователем".into());
    }

    sqlx::query("UPDATE users SET username = ? WHERE id = ?")
        .bind(clean_name)
        .bind(user_id)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    Ok(clean_name.to_string())
}
