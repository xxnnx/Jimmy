<div align="center">
  <img src="https://github.com/user-attachments/assets/0cb0e361-4912-46c0-a3df-1968ad69c1e2" alt="Джимми" width="96"  />

  <h1>Джимми всегда на страже</h1>

  <p>
    <strong>Показываешь товар один раз — Джимми следит за его ценой 24/7.</strong><br />
    Десктопное приложение для автоматического мониторинга скидок и истории цен на маркетплейсах.
  </p>

  <p>
    <a href="https://github.com/xxnnx/Jimmy/releases/latest">
      <img src="https://img.shields.io/badge/Скачать Jimmy-e11d48?style=for-the-badge&logo=github" alt="Скачать Jimmy" />
    </a>
    <img src="https://shields.io/badge/Tauri-v2-24C8D8?style=for-the-badge&logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="React + TS" />
    <img src="https://shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white" alt="Rust" />
    <img src="https://shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite" />
  </p>
</div>

<img width="2688" height="1512" alt="a648edb0-9928-4e36-9265-c24fdbaca928 (1)" src="https://github.com/user-attachments/assets/9d84163b-799b-456b-a0a7-0b4fbbe38180" />

## Что умеет Джимми

* **Добавление товаров** — просто вставь URL, а приложение само подтянет название, актуальную цену и фото товара.
* **Фоновый дозор каждый час** — Джимми проверяет все сохранённые товары.
* **История цен** — записываются изменения цены;
* **Целевая цена** — задаётся прямо в карточке товара, и скажет тебе когда достигло цели

## Скачать

Актуальные установщики для **Windows** и **macOS** всегда лежат на странице последнего релиза:

👉 **[Скачать](https://github.com/xxnnx/Jimmy/releases/latest)**

> **Важно при первом запуске:**
> - **Windows:** может появиться предупреждение SmartScreen (так как установщик без платного сертификата Microsoft) — нажми *«Подробнее» → «Выполнить в любом случае»*.
> - **macOS:** перетащи приложение в `Программы`. Если система напишет, что разработчик не проверен — открой *Системные настройки → Конфиденциальность и безопасность → Открыть всё равно* (или выполни в терминале `xattr -cr /Applications/fair-eye.app`).
> - После установки приложение **само проверяет обновления** и умеет обновляться в один клик.

## Быстрый старт

> [!IMPORTANT]
> Перед запуском убедись, что в системе установлены **Node.js**, **Rust** и системные зависимости Tauri. Подробный чек-лист подготовки окружения лежит в [docs/setup.md](./docs/setup.md).

1. **Клонируй репозиторий и перейди в папку проекта:**
   ```bash
   git clone https://github.com/xxnnx/fairEye.git
   cd fairEye
   ```

2. **Установи зависимости фронтенда:**
   ```bash
   npm install
   ```

3. **Запусти приложение в режиме разработки:**
   ```bash
   npx tauri dev
   ```

---

## Документация

| Раздел | О чём внутри |
| :--- | :--- |
| **[Установка и окружение](./docs/setup.md)** | Пошаговая настройка зависимостей для Windows, macOS и Linux перед первым запуском. |
| **[Архитектура и устройство](./docs/architecture.md)** | Как устроены парсер Wildberries, фоновый планировщик проверок и работа с SQLite. |
