import { useEffect, useState } from "react";
import ProductDetailsModal, { type ProductDetails } from "./ProductDetailsModal";
import type { PointerEvent, FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useAuth } from "../context/AuthContext";
import "./HomePage.css";
import { openUrl } from "@tauri-apps/plugin-opener";
import { listen } from "@tauri-apps/api/event";
import { PromoChartBg } from "../components/PromoChartBg";

type Store = {
  id: number;
  name: string;
  base_url: string;
  parser_type: string;
};

type RefreshStatus = {
  next_check_at: number;
  is_checking: boolean;
  last_checked_at: number | null;
  checked_count: number;
  updated_count: number;
};

type Product = {
  id: number;
  name: string;
  url: string;
  store_name: string;
  current_price: number;
  target_price: number | null;
  previous_price: number | null;
  currency: string;
};

type NavTab = "overview" | "stores";
type ThemeMode = "dark" | "light";

function EyeLogo({ pupilOffset }: { pupilOffset: { x: number; y: number } }) {
  return (
    <svg viewBox="0 0 120 120" className="fe-home-logo" aria-hidden="true">
      <path
        d="M26 64c13-10 25-28 23-43 10 6 15 17 13 28 10-4 23-4 30 4-8 6-19 8-25 15 10 6 21 15 19 28-10-2-19-10-26-17-4 11-2 26-11 34-4-11-2-25 4-36-10 2-17 0-23-13z"
        fill="#e11d48"
      />
      <circle cx="60" cy="64" r="10.5" fill="#f5f5f7" />
      <circle
        cx="60"
        cy="64"
        r="4.2"
        fill="#050507"
        className="fe-home-pupil"
        style={{
          transform: `translate(${pupilOffset.x}px, ${pupilOffset.y}px)`,
        }}
      />
    </svg>
  );
}

function ScannerMark() {
  return (
    <svg viewBox="0 0 120 120" className="fe-banner-mark" aria-hidden="true">
      <path
        d="M20 42V26a6 6 0 0 1 6-6h16M78 20h16a6 6 0 0 1 6 6v16M100 78v16a6 6 0 0 1-6 6H78M42 100H26a6 6 0 0 1-6-6V78"
        fill="none"
        stroke="currentColor"
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx="60"
        cy="60"
        r="21"
        fill="none"
        stroke="currentColor"
        strokeWidth="7.5"
      />
      <line
        x1="60"
        y1="31"
        x2="60"
        y2="43"
        stroke="currentColor"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <line
        x1="60"
        y1="77"
        x2="60"
        y2="89"
        stroke="currentColor"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <line
        x1="31"
        y1="60"
        x2="43"
        y2="60"
        stroke="currentColor"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <line
        x1="77"
        y1="60"
        x2="89"
        y2="60"
        stroke="currentColor"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <circle cx="60" cy="60" r="6.5" className="fe-banner-core" />
    </svg>
  );
}

async function handleOpenProduct(e: React.MouseEvent, url: string) {
  e.preventDefault();
  try {
    await openUrl(url);
  } catch (err) {
    console.error("Не удалось открыть ссылку:", err);
  }
}

function formatPrice(kopecks: number, currency: string) {
  const symbol = currency === "RUB" ? "₽" : currency;
  return `${(kopecks / 100).toLocaleString("ru-RU", {
    maximumFractionDigits: 2,
  })} ${symbol}`;
}

function formatStoreTag(storeName: string) {
  return storeName.trim().toLowerCase() === "wildberries" ? "WB" : storeName;
}

export default function HomePage() {
  const { user, logout } = useAuth();

  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [stores, setStores] = useState<Store[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [productUrl, setProductUrl] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [selectedDetails, setSelectedDetails] = useState<ProductDetails | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");

  const [refreshStatus, setRefreshStatus] = useState<RefreshStatus | null>(null);
  const [countdown, setCountdown] = useState("--:--");

  const [pupilOffset, setPupilOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const [snowActive, setSnowActive] = useState<boolean>(() => {
    return localStorage.getItem("fe-snow") === "true";
  });
    
  const handleToggleSnow = () => {
    const next = !snowActive;
    setSnowActive(next);
    localStorage.setItem("fe-snow", String(next));
    window.dispatchEvent(new Event("fe:toggle-snow"));
  };

  async function openProductDetails(id: number) {
    setDetailsOpen(true);
    setDetailsLoading(true);
    setDetailsError("");
    setSelectedDetails(null);
    try {
      const data = await invoke<ProductDetails>("get_product_details", { id });
      setSelectedDetails(data);
    } catch (err) {
      setDetailsError(String(err));
    } finally {
      setDetailsLoading(false);
    }
  }

  function closeProductDetails() {
    setDetailsOpen(false);
    setSelectedDetails(null);
    setDetailsError("");
  }
  async function handleSaveTargetPrice(id: number, targetPrice: number | null) {
    await invoke("set_target_price", { id, targetPrice });

    setProducts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, target_price: targetPrice } : p))
    );
    setSelectedDetails((prev) =>
      prev && prev.id === id ? { ...prev, target_price: targetPrice } : prev
    );
  }

  async function loadData() {
    try {
      const [storesResult, productsResult] = await Promise.all([
        invoke<Store[]>("get_stores"),
        invoke<Product[]>("get_products"),
      ]);

      setStores(storesResult);
      setProducts(productsResult);
    } catch (err) {
      setError(String(err));
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("fe-theme", theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    let unlistenStatus: (() => void) | undefined;
    let unlistenUpdated: (() => void) | undefined;

    invoke<RefreshStatus>("get_refresh_status")
      .then((status) => {
        if (active) setRefreshStatus(status);
      })
      .catch((err) => {
        console.error("get_refresh_status error:", err);
        if (active) setError(String(err));
      });

    listen<RefreshStatus>("refresh-status", (event) => {
      if (active) setRefreshStatus(event.payload);
    }).then((fn) => {
      if (active) unlistenStatus = fn;
      else fn();
    });

    listen<RefreshStatus>("prices-updated", (event) => {
      if (active) {
        setRefreshStatus(event.payload);
        loadData();
      }
    }).then((fn) => {
      if (active) unlistenUpdated = fn;
      else fn();
    });

    return () => {
      active = false;
      unlistenStatus?.();
      unlistenUpdated?.();
    };
  }, []);

  useEffect(() => {
    function updateCountdown() {
      if (!refreshStatus) return;
      const diffSec = Math.max(
        0,
        Math.floor((refreshStatus.next_check_at - Date.now()) / 1000)
      );
      const mins = Math.floor(diffSec / 60);
      const secs = diffSec % 60;
      setCountdown(
        `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
      );
    }

    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [refreshStatus]);

  async function handleCheckPricesNow() {
    setError("");
    try {
      await invoke("check_prices_now");
    } catch (err) {
      setError(String(err));
    }
  }

  useEffect(() => {
    if (!isModalOpen) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setIsModalOpen(false);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isModalOpen]);

  function openAddModal() {
    setError("");
    setIsModalOpen(true);
  }

  function closeAddModal() {
    if (loading) return;
    setIsModalOpen(false);
  }

  async function handleAddProduct(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    if (!productUrl.trim()) {
      setError("Вставь ссылку на товар");
      return;
    }

    try {
      setLoading(true);

      await invoke<number>("add_product", {
        url: productUrl.trim(),
      });

      setProductUrl("");
      setIsModalOpen(false);
      await loadData();
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteProduct(id: number) {
    setError("");
    try {
      setDeletingId(id);
      await invoke("delete_product", { id });
      setProducts((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(String(err));
    } finally {
      setDeletingId(null);
    }
  }

  function handlePointerMove(e: PointerEvent<HTMLElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const svgEl = e.currentTarget.querySelector<SVGSVGElement>(".fe-home-logo");

    if (svgEl) {
      const svgRect = svgEl.getBoundingClientRect();
      const eyeCenterX = svgRect.left - rect.left + svgRect.width * 0.5;
      const eyeCenterY = svgRect.top - rect.top + svgRect.height * (64 / 120);

      const dx = x - eyeCenterX;
      const dy = y - eyeCenterY;
      const dist = Math.hypot(dx, dy) || 1;
      const maxOffset = 4.2;
      const pull = Math.min(maxOffset, dist / 28);

      setPupilOffset({
        x: (dx / dist) * pull,
        y: (dy / dist) * pull,
      });
    }
  }

  function handlePointerLeave() {
    setPupilOffset({ x: 0, y: 0 });
  }

  // function toggleTheme() {
  //   setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  // }

  return (
    <main
      className="fe-home"
      data-theme={theme}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <div className="fe-home-glow" aria-hidden="true" />

      <aside className="fe-sidebar" aria-label="Навигация">
        <nav className="fe-sidebar-nav">
          <button
            type="button"
            className={`fe-nav-item ${activeTab === "overview" ? "is-active" : ""}`}
            onClick={() => setActiveTab("overview")}
            title="Главная"
            aria-label="Главная"
          >
            <svg
              viewBox="0 0 16 16"
              className="fe-nav-icon"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M2.5 7.5 8 3l5.5 4.5V13a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V7.5Z"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <button
            type="button"
            className={`fe-nav-item ${activeTab === "stores" ? "is-active" : ""}`}
            onClick={() => setActiveTab("stores")}
            title="Магазины"
            aria-label="Магазины"
          >
            {stores.length > 0 && (
              <span
                className="fe-nav-badge"
                aria-label={`Магазинов: ${stores.length}`}
              >
                {stores.length}
              </span>
            )}

            <svg
              viewBox="0 0 16 16"
              className="fe-nav-icon"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M2.5 4.5h11l-1 4.5h-9l-1-4.5Zm2 4.5v4m7-4v4"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </nav>

        <div className="fe-sidebar-actions">
          <button
            type="button"
            className={`fe-snow-btn ${snowActive ? "is-active" : ""}`}
            onClick={handleToggleSnow}
            title={snowActive ? "Выключить снег" : "Включить снег"}
            aria-label={snowActive ? "Выключить снег" : "Включить снег"}
            aria-pressed={snowActive}
          >
            <svg
              viewBox="0 0 16 16"
              fill="none"
              className="fe-snow-icon"
              aria-hidden="true"
            >
              <path
                d="M8 1.5v13M2.4 4.75l11.2 6.5M13.6 4.75l-11.2 6.5M6.3 3.2 8 4.8l1.7-1.6M6.3 12.8 8 11.2l1.7 1.6M3.1 6.7l2.2.6-.6 2.2M12.9 6.7l-2.2.6.6 2.2M3.1 9.3l2.2-.6-.6-2.2M12.9 9.3l-2.2-.6.6-2.2"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <button
            type="button"
            className="fe-theme-btn"
            onClick={toggleTheme}
            title={theme === "dark" ? "Светлая тема" : "Тёмная тема"}
            aria-label={theme === "dark" ? "Светлая тема" : "Тёмная тема"}
          >
            {theme === "dark" ? (
              <svg
                viewBox="0 0 16 16"
                className="fe-theme-icon"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M13.2 10.4A5.6 5.6 0 0 1 5.6 2.8a5.6 5.6 0 1 0 7.6 7.6Z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <svg
                viewBox="0 0 16 16"
                className="fe-theme-icon"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="8"
                  cy="8"
                  r="3"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
                <path
                  d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </button>
        </div>
      </aside>

      <div className="fe-main-col">
        <header className="fe-home-header">
          <div className="fe-home-brand" aria-label="fairEye">
            <EyeLogo pupilOffset={pupilOffset} />
            <span key={activeTab} className="fe-home-route-tag fe-route-swap">
              [ {activeTab === "overview" ? "Home" : "Stores"} ]
            </span>
          </div>

          <div className="fe-home-userbar">
            {user?.username && (
              <span className="fe-home-username">{user.username}</span>
            )}

            <button
              type="button"
              className="fe-home-logout"
              onClick={logout}
              title="Выйти"
              aria-label="Выйти"
            >
              <svg
                viewBox="0 0 16 16"
                className="fe-home-logout-icon"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M6 2.5H3.5A1.5 1.5 0 0 0 2 4v8a1.5 1.5 0 0 0 1.5 1.5H6M10.5 11.5 14 8l-3.5-3.5M14 8H6"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
        </header>

        <section key={activeTab} className="fe-home-content fe-home-enter">
          <div className="fe-home-hero">
          </div>

          {activeTab === "overview" && (
            <div className="fe-products">
              {error && !isModalOpen && (
                <p className="fe-home-error">{error}</p>
              )}
              <h1>Добро пожаловать, {user?.username}!</h1>
              <div className="fe-promo-banner">
                <PromoChartBg />
                <div className="fe-promo-visual">
                  <ScannerMark />
                </div>

                <div className="fe-promo-body">
                  <span className="fe-promo-eyebrow">Мониторинг цен</span>
                  <h2 className="fe-promo-title">
                    Следите за изменением стоимости нужных товаров
                  </h2>
                  <p className="fe-promo-text">
                    Добавьте ссылку на товар из поддерживаемого магазина — цена
                    будет обновляться автоматически.
                  </p>
                </div>

                <button
                  type="button"
                  className="fe-promo-btn"
                  onClick={openAddModal}
                >
                  <span>Добавить</span>
                  <svg
                    viewBox="0 0 16 16"
                    className="fe-promo-btn-icon"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M8 3.5v9M3.5 8h9"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>

              <div className="fe-products-head">
                <div className="fe-home-stores-head">
                  <h2>Отслеживаемые товары</h2>
                  <span className="fe-home-count">{products.length}</span>
                </div>

                <div className="fe-refresh-bar">
                  <span
                    className="fe-refresh-timer"
                    title="Время до следующей автоматической проверки"
                  >
                    <span
                      className={`fe-refresh-dot ${
                        refreshStatus?.is_checking ? "is-checking" : ""
                      }`}
                      aria-hidden="true"
                    />
                    {refreshStatus?.is_checking
                      ? "Обновляем цены..."
                      : `След. проверка: ${countdown}`}
                  </span>

                  <button
                    type="button"
                    className="fe-refresh-btn"
                    onClick={handleCheckPricesNow}
                    disabled={refreshStatus?.is_checking || products.length === 0}
                    title="Проверить сейчас"
                    aria-label="Проверить сейчас"
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                      <path d="M3 3v5h5" />
                      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                      <path d="M16 16h5v5" />
                    </svg>
                  </button>
                </div>
              </div>

              {products.length === 0 ? (
                <p className="fe-home-empty">
                  Пока нет товаров. Нажмите «Добавить» в баннере выше.
                </p>
              ) : (
                <div className="fe-product-list">
                  {products.map((product) => (
                    <article className="fe-product-card" key={product.id}>
                      <div className="fe-product-top">
                        <span className="fe-product-store" title={product.store_name}>
                          <span className="fe-product-store-dot" aria-hidden="true" />
                          {formatStoreTag(product.store_name)}
                        </span>

                        <div className="fe-product-actions">
                          <button
                            type="button"
                            className="fe-product-action-btn"
                            onClick={(e) => handleOpenProduct(e, product.url)}
                            title="Открыть товар"
                            aria-label="Открыть товар"
                          >
                            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                              <path
                                d="M5 11 11 5m0 0H5.5M11 5v5.5"
                                stroke="currentColor"
                                strokeWidth="1.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </button>

                          <button
                            type="button"
                            className="fe-product-delete"
                            onClick={() => handleDeleteProduct(product.id)}
                            disabled={deletingId === product.id}
                            title="Удалить товар"
                            aria-label="Удалить товар"
                          >
                            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                              <path
                                d="M2.5 4.5h11M6 4.5V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5m-5.5 0 .7 8.2a1 1 0 0 0 1 .8h3.6a1 1 0 0 0 1-.8l.7-8.2"
                                stroke="currentColor"
                                strokeWidth="1.35"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </button>
                        </div>
                      </div>

                      <h3 className="fe-product-title" title={product.name} onClick={() => openProductDetails(product.id)}>
                        {product.name}
                      </h3>

                      <div className="fe-product-bottom">
                        <div className="fe-product-price-row">
                          <span className="fe-product-price">
                            {formatPrice(product.current_price, product.currency)}
                          </span>

                          {product.previous_price !== null &&
                            product.previous_price !== product.current_price && (
                              <s className="fe-product-old-price">
                                {formatPrice(product.previous_price, product.currency)}
                              </s>
                            )}
                        </div>

                        {product.target_price !== null && (
                          <span className="fe-product-target">
                            Цель {formatPrice(product.target_price, product.currency)}
                          </span>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "stores" && (
            <div className="fe-home-stores">
              <div className="fe-home-stores-head">
                <h2>Все подключённые магазины</h2>
                {stores.length > 0 && (
                  <span className="fe-home-count">{stores.length}</span>
                )}
              </div>

              {!error && stores.length === 0 ? (
                <p className="fe-home-empty">Пока нет подключённых магазинов.</p>
              ) : (
                <div className="fe-store-grid-compact">
                  {stores.map((store) => (
                    <div className="fe-store-card-compact" key={store.id}>
                      <div className="fe-store-card-top">
                        <span className="fe-store-name">{store.name}</span>
                        <span className="fe-store-status-pill">
                          <span className="fe-store-dot" aria-hidden="true" />
                          Подключён
                        </span>
                      </div>
                      <span className="fe-store-url">{store.base_url}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {isModalOpen && (
        <div
          className="fe-modal-backdrop"
          onClick={closeAddModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="fe-modal-title"
        >
          <div className="fe-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="fe-modal-top">
              <h3 id="fe-modal-title">Добавить товар</h3>
              <button
                type="button"
                className="fe-modal-close"
                onClick={closeAddModal}
                aria-label="Закрыть окно"
              >
                ×
              </button>
            </div>

            <form className="fe-modal-form" onSubmit={handleAddProduct}>
              <input
                type="url"
                placeholder="Вставь ссылку на товар..."
                value={productUrl}
                onChange={(e) => setProductUrl(e.target.value)}
                autoFocus
              />

              {error && <p className="fe-home-error">{error}</p>}

              <div className="fe-modal-actions">
                <button
                  type="button"
                  className="fe-modal-cancel"
                  onClick={closeAddModal}
                  disabled={loading}
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="fe-modal-submit"
                  disabled={loading}
                >
                  {loading ? "Добавление..." : "Добавить"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {detailsOpen && (
        <ProductDetailsModal
          details={selectedDetails}
          loading={detailsLoading}
          error={detailsError}
          onClose={closeProductDetails}
          onOpenExternal={(url) => openUrl(url)}
          onSaveTargetPrice={handleSaveTargetPrice}
        />
      )}
    </main>
  );
}