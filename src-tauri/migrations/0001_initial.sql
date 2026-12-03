
PRAGMA foreign_keys = ON;

-- Пользователи
CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Магазины
CREATE TABLE stores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    base_url TEXT NOT NULL,
    parser_type TEXT NOT NULL UNIQUE,
    is_active INTEGER NOT NULL DEFAULT 1
);

-- Товары
CREATE TABLE products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    store_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    image_url TEXT,
    current_price INTEGER NOT NULL CHECK(current_price >= 0),
    target_price INTEGER CHECK(target_price > 0),
    currency TEXT NOT NULL DEFAULT 'RUB',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_checked_at TEXT,

    FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE CASCADE,

    FOREIGN KEY (store_id)
        REFERENCES stores(id) ON DELETE RESTRICT,

    UNIQUE(user_id, url)
);

-- История цен
CREATE TABLE price_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    price INTEGER NOT NULL CHECK(price >= 0),
    recorded_at TEXT NOT NULL DEFAULT (datetime('now')),

    FOREIGN KEY (product_id)
        REFERENCES products(id) ON DELETE CASCADE
);

-- Уведомления
CREATE TABLE notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    message TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),

    FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE CASCADE,

    FOREIGN KEY (product_id)
        REFERENCES products(id) ON DELETE CASCADE
);

-- Индексы
CREATE INDEX idx_products_user_id
    ON products(user_id);

CREATE INDEX idx_products_store_id
    ON products(store_id);

CREATE INDEX idx_price_history_product_id
    ON price_history(product_id);

CREATE INDEX idx_price_history_recorded_at
    ON price_history(recorded_at);

CREATE INDEX idx_notifications_user_id
    ON notifications(user_id);

INSERT INTO stores (name, base_url, parser_type)
VALUES
    ('Wildberries', 'https://www.wildberries.ru', 'WILDBERRIES'),
    ('Ozon', 'https://www.ozon.ru', 'OZON'),
    ('Л''Этуаль', 'https://www.letu.ru', 'LETOILE');