<div align="center">
  <img src="https://github.com/user-attachments/assets/b22f2b5f-db2f-4c94-94de-420fddca2f05" alt="Джимми — маскот fairEye" width="96" />

  <h1>Джимми всегда на страже</h1>

  <p>
    <strong>Показываешь товар один раз — Джимми следит за его ценой 24/7.</strong><br />
    Десктопное приложение для автоматического мониторинга скидок и истории цен на маркетплейсах.
  </p>

  <p>
    <img src="https://shields.io/badge/Tauri-v2-24C8D8?style=for-the-badge&logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="React + TS" />
    <img src="https://shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white" alt="Rust" />
    <img src="https://shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite" />
  </p>
</div>

<img width="1728" height="576" alt="ed6cf3d3-4500-4b10-bb24-d8d7210355de" src="https://github.com/user-attachments/assets/5ba968d3-e3f3-4506-a84f-6bee27e7f673" />



## Что умеет Джимми

* **Добавление товаров** — просто вставь URL, а приложение само подтянет название, актуальную цену и фото товара.
* **Фоновый дозор каждый час** — Джимми проверяет все сохранённые товары.
* **История цен** — записываются изменения цены;
* **Целевая цена** — задаётся прямо в карточке товара, и скажет тебе когда достигло цели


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
