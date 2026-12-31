import { useEffect, useRef, useState } from "react";
import ProductDetailsModal, { type ProductDetails } from "./ProductDetailsModal";
import type { PointerEvent, FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useAuth } from "../context/AuthContext";
import "./HomePage.css";
import { openUrl } from "@tauri-apps/plugin-opener";
import { listen } from "@tauri-apps/api/event";
import SettingsSection from "../components/SettingsSection";
import NewsSection from "./NewsSection";
import { CardChangeGlow } from "../components/CardChangeAura";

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
  total_count: number;
  updated_count: number;
  avg_item_ms: number;
};

type Product = {
  id: number;
  name: string;
  url: string;
  store_name: string;
  current_price: number;
  target_price: number | null;
  previous_price: number | null;
  initial_price: number | null;
  currency: string;
  is_pinned: boolean;
  image_url: string | null;
  has_unseen_change: boolean;
  rating: number | null;
};

type DetectedStore = {
  code: string;
  parserType: string;
  variant: "wb" | "ozon" | "letu";
};

type NavTab = "news" | "overview" | "settings";
type ThemeMode = "dark" | "light";

function getStoreVariant(parserType: string, storeName: string) {
  const p = parserType.toUpperCase();
  const n = storeName.toLowerCase();
  if (p === "WILDBERRIES" || n.includes("wildberries") || n === "wb") {
    return "wb";
  }
  if (p === "OZON" || n.includes("ozon")) {
    return "ozon";
  }
  if (p === "LETOILE" || n.includes("лэтуаль") || n.includes("л'этуаль") || n.includes("letu")) {
    return "letu";
  }
  return "default";
}

function formatEta(seconds: number): string {
  if (seconds <= 1) return "~1 сек";
  if (seconds < 60) return `~${seconds} сек`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs > 0 ? `~${mins} мин ${secs} сек` : `~${mins} мин`;
}

function detectStoreFromUrl(rawUrl: string): DetectedStore | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const host = new URL(normalized).hostname.toLowerCase();

    if (host === "wildberries.ru" || host.endsWith(".wildberries.ru")) {
      return { code: "WB", parserType: "WILDBERRIES", variant: "wb" };
    }
    if (host === "ozon.ru" || host.endsWith(".ozon.ru")) {
      return { code: "OZON", parserType: "OZON", variant: "ozon" };
    }
    if (host === "letu.ru" || host.endsWith(".letu.ru")) {
      return { code: "Л’ЭТУАЛЬ", parserType: "LETOILE", variant: "letu" };
    }
  } catch {
    return null;
  }

  return null;
}

function EyeLogo({ pupilOffset }: { pupilOffset: { x: number; y: number } }) {
  return (
    <svg viewBox="0 0 120 120" className="fe-home-logo" aria-hidden="true">
      {/* Органичная пятилучевая звезда-клякса */}
      <path
        d="M66 13 C77 14, 81 26, 84 41 C98 46, 113 51, 114 62 C114 71, 102 72, 85 69 C85 83, 98 96, 95 106 C91 114, 80 109, 71 91 C63 77, 57 74, 43 79 C29 84, 21 87, 17 79 C13 71, 21 62, 37 59 C25 51, 14 44, 16 34 C19 25, 32 28, 47 37 C56 42, 60 40, 61 25 C62 17, 63 13, 66 13 Z"
        fill="#ff1744"
      />

      {/* Тёмный круг-основа под черепком */}
      <ellipse cx="67" cy="55" rx="10.5" ry="9" fill="#050507" />

      {/* Базовая позиция черепка: меняй dx и dy здесь */}
      <g transform="translate(-6, -11)">
        <path
          d="M71 31 C82 31, 88 39, 87 50 C86 56, 82 59, 78 60.5 L78 67.5 C78 71.5, 70 71.5, 70 67.5 L70 60.5 C64 58, 61 52.5, 62.5 44 C64 35.5, 66.5 31, 71 31 Z"
          fill="#ffffff"
        />

        {/* Глаза с твоим динамическим pupilOffset */}
        <g
          className="fe-home-pupil"
          style={{
            transform: `translate(${pupilOffset.x}px, ${pupilOffset.y}px)`,
          }}
        >
          <rect x="68.5" y="40" width="4" height="8" rx="1.4" fill="#050507" />
          <rect x="76.2" y="40" width="4" height="8" rx="1.4" fill="#050507" />
        </g>
      </g>
    </svg>
  );
}

function AlertEyeIcon() {
  return (
    <svg viewBox="0 0 64 64" className="fe-toast-eye-svg" aria-hidden="true">
      <path
        d="M31 4c4 8 8 14 11 19 3-2 5-4 8-6-2 6-3 10-4 14 5 8 10 15 13 22-9-2-16-2-20-1-2 3-4 6-6 8-2-4-4-7-6-8-8-1-15 0-22 1 5-8 9-15 12-21-3-3-5-6-7-10 5 1 9 2 12 3 3-7 6-14 9-21Z"
        fill="#e11d48"
      />
      <path d="M19 38c6.5-8 19.5-8 26 0-6.5 8-19.5 8-26 0Z" fill="#ffffff"/>
      <ellipse cx="32" cy="38" rx="2.7" ry="4.4" fill="#050507" />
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

function splitProductTitle(fullName: string, fallbackStore: string) {
  const sepIndex = fullName.indexOf(" / ");
  if (sepIndex > 0) {
    return {
      seller: fullName.slice(0, sepIndex).trim(),
      title: fullName.slice(sepIndex + 3).trim(),
    };
  }
  return {
    seller: fallbackStore,
    title: fullName,
  };
}

function StoreAvatar({
  storeName,
  fallbackLetter,
}: {
  storeName: string;
  fallbackLetter: string;
}) {
  const normalized = storeName.trim().toLowerCase();

  if (normalized.includes("wildberries") || normalized === "wb") {
    return (
      <div className="fe-card-avatar is-wb" aria-hidden="true">
        <svg viewBox="0 0 36 36" className="fe-store-logo-svg">
          <text
            x="18"
            y="22.5"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="14.5"
            fontWeight="800"
            fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
            letterSpacing="-0.5"
          >
            WB
          </text>
        </svg>
      </div>
    );
  }

  if (
    normalized.includes("лэтуаль") ||
    normalized.includes("л'этуаль") ||
    normalized.includes("л’этуаль") ||
    normalized.includes("letu")
  ) {
    return (
      <div className="fe-card-avatar is-letu" aria-hidden="true">
        <svg viewBox="0 0 36 36" className="fe-store-logo-svg">
          <text
            x="18"
            y="21.5"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="11"
            fontWeight="800"
            fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
            letterSpacing="-0.2"
          >
            letu
          </text>
        </svg>
      </div>
    );
  }

  if (normalized.includes("ozon")) {
    return (
      <div className="fe-card-avatar is-ozon" aria-hidden="true">
        <svg viewBox="0 0 36 36" className="fe-store-logo-svg">
          <text
            x="18"
            y="21"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="8.8"
            fontWeight="900"
            fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
            letterSpacing="0.35"
          >
            OZON
          </text>
        </svg>
      </div>
    );
  }

  return (
    <div className="fe-card-avatar is-fallback" aria-hidden="true">
      {fallbackLetter}
    </div>
  );
}

export default function HomePage() {
  const { user, logout } = useAuth();

  const [activeTab, setActiveTab] = useState<NavTab>("overview");

  const [theme, setTheme] = useState<ThemeMode>(() => localStorage.getItem("fe-theme") === "light" ? "light" : "dark");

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

  const [openMenuId, setOpenMenuId] = useState<number | null>(null);

  const [brokenImages, setBrokenImages] = useState<Record<number, boolean>>({});

  const detectedStore = detectStoreFromUrl(productUrl);

  const MAX_PRODUCTS = 30;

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

  // ==========
  // логика удержания кнопки при удалении товара
  // ==========

  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [holdingDeleteId, setHoldingDeleteId] = useState<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);

  function cancelDeleteHold() {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldingDeleteId(null);
  }

  function startDeleteHold(id: number) {
    if (deletingId === id) return;
    cancelDeleteHold();
    setHoldingDeleteId(id);

    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      setHoldingDeleteId(null);
      setConfirmDeleteId(null);
      handleDeleteProduct(id);
    }, 1000);
  }

  useEffect(() => {
    return () => cancelDeleteHold();
  }, []);

  useEffect(() => {
    if (confirmDeleteId === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        cancelDeleteHold();
        setConfirmDeleteId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmDeleteId]);

  async function openProductDetails(id: number) {
    if (detailsOpen && selectedDetails?.id === id) return;

    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, has_unseen_change: false } : p)));
    invoke("mark_product_seen", { id }).catch(console.error);
    setDetailsOpen(true);
    setDetailsLoading(true);
    setDetailsError("");
    // setSelectedDetails(null);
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

  async function handleRefreshProduct(id: number): Promise<ProductDetails> {
    const updated = await invoke<ProductDetails>("refresh_product", { id });
    setSelectedDetails(updated);
    await loadData();
    return updated;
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
    if (openMenuId === null) return;

    const closeMenu = () => setOpenMenuId(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuId(null);
    };

    window.addEventListener("click", closeMenu);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("click", closeMenu);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuId]);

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

  useEffect(() => {
    if (!error || isModalOpen) return;

    const timer = setTimeout(() => {
      setError("");
    }, 4500);

    return () => clearTimeout(timer);
  }, [error, isModalOpen]);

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
    if (products.length >= MAX_PRODUCTS) {
      setError(`Можно добавить максимум ${MAX_PRODUCTS} товаров`);
      return;
    }
    setError("");
    setIsModalOpen(true);
  }

  function closeAddModal() {
    if (loading) return;
    setError("");
    setIsModalOpen(false);
  }

  function getDiscountPercent(current: number | null, base: number | null): { kind: "down" | "up"; percent: number } | null {
    if (current == null || base == null || base <= 0 || current === base) { return null; }
    const percent = Math.max(1, Math.round((Math.abs(current - base) / base) * 100));
    return {kind: current < base ? "down" : "up", percent}
  }

  async function handleAddProduct(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    if (products.length >= MAX_PRODUCTS) {
      setError(`Можно добавить максимум ${MAX_PRODUCTS} товаров`);
      return;
    }

    if (!productUrl.trim()) {
      setError("Укажите ссылку на товар");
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
    if (detailsOpen && selectedDetails?.id === id) {
      closeProductDetails();
    }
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

  async function handleTogglePin(id: number) {
    setError("");
    try {
      await invoke<boolean>("toggle_pin_product", { id });
      await loadData();
    } catch (err) {
      setError(String(err));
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

  const checkTotal = refreshStatus?.total_count ?? 0;
  const checkDone = refreshStatus?.checked_count ?? 0;
  const checkPct =
    checkTotal > 0 ? Math.min(100, Math.round((checkDone / checkTotal) * 100)) : 0;
  const remainingItems = Math.max(0, checkTotal - checkDone);
  const etaSeconds = Math.ceil(
    (remainingItems * (refreshStatus?.avg_item_ms || 2500)) / 1000
  );
  const isCheckingProgress = Boolean(
    refreshStatus?.is_checking && checkTotal > 0
  );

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
            className={`fe-nav-item ${ activeTab === "overview" ? "is-active" : "" }`}
            onClick={() => setActiveTab("overview")}
            title="Главная"
            aria-label="Главная"
          >
            <svg
              viewBox="0 0 20 20"
              className="fe-nav-icon"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M3.5 8.8 10 3.5l6.5 5.3v6.7a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5V8.8Z"
                stroke="currentColor"
                strokeWidth="1.55"
                strokeLinejoin="round"
              />
              <path
                d="M8 17v-4.5a1.5 1.5 0 0 1 1.5-1.5h1A1.5 1.5 0 0 1 12 12.5V17"
                stroke="currentColor"
                strokeWidth="1.55"
                strokeLinecap="round"
              />
            </svg>
          </button>

          <button
            type="button"
            className={`fe-nav-item ${activeTab === "news" ? "is-active" : ""}`}
            onClick={() => setActiveTab("news")}
            title="Новости и обновления"
            aria-label="Новости и обновления"
          >
            <svg
              viewBox="0 0 20 20"
              className="fe-nav-icon"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M10 5.5c-1.8-1.3-4.2-1.7-6.5-1.2v10.2c2.3-.5 4.7-.1 6.5 1.2m0-10.2c1.8-1.3 4.2-1.7 6.5-1.2v10.2c-2.3-.5-4.7-.1-6.5 1.2m0-10.2v10.2"
                stroke="currentColor"
                strokeWidth="1.55"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </nav>

        <button
          type="button"
          className={`fe-nav-item fe-settings-nav-btn ${
            activeTab === "settings" ? "is-active" : ""
          }`}
          onClick={() => setActiveTab("settings")}
          title="Настройки"
          aria-label="Настройки"
        >
          <svg
            viewBox="0 0 20 20"
            className="fe-nav-icon"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M8.5 2.7h3l.5 1.9c.5.18.96.45 1.38.8l1.82-.55 1.5 2.6-1.32 1.3c.06.48.06.98 0 1.46l1.32 1.3-1.5 2.6-1.82-.55c-.42.35-.88.62-1.38.8l-.5 1.9h-3l-.5-1.9a5.4 5.4 0 0 1-1.38-.8l-1.82.55-1.5-2.6 1.32-1.3a5.6 5.6 0 0 1 0-1.46L3.3 7.45l1.5-2.6 1.82.55c.42-.35.88-.62 1.38-.8l.5-1.9Z"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <circle
              cx="10"
              cy="10"
              r="2.4"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </svg>
        </button>
      </aside>

      <div className="fe-main-col">
        <header className="fe-home-header">
          <div className="fe-home-brand" aria-label="fairEye">
            <EyeLogo pupilOffset={pupilOffset} />
            <span key={activeTab} className="fe-home-route-tag fe-route-swap">
              [ {activeTab === "overview" ? "Home" : activeTab === "news" ? "News" : "Settings"} ]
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
          {activeTab === "news" && <NewsSection />}
          {activeTab === "overview" && (
            <div className="fe-products">
              {/* {error && !isModalOpen && (
                <p className="fe-home-error">{error}</p>
              )} */}
              <h1>Добро пожаловать, {user?.username}!</h1>
              <div
                className={`fe-promo-banner fe-whop-banner ${
                  refreshStatus?.is_checking ? "is-checking" : ""
                }`}
              >
                {/* Верхняя 3D-сцена с сеткой, прожектором, плитками магазинов и словом Watch */}
                <div className="fe-whop-stage" aria-hidden="true">
                  <svg
                    viewBox="0 0 900 130"
                    preserveAspectRatio="xMidYMid slice"
                    className="fe-whop-grid-svg"
                  >
                    {/* Лучи сетки перспективы из верхней точки схода */}
                    <g stroke="rgba(255,255,255,0.065)" strokeWidth="1">
                      <line x1="450" y1="-25" x2="-40" y2="135" />
                      <line x1="450" y1="-25" x2="90" y2="135" />
                      <line x1="450" y1="-25" x2="215" y2="135" />
                      <line x1="450" y1="-25" x2="335" y2="135" />
                      <line x1="450" y1="-25" x2="450" y2="135" />
                      <line x1="450" y1="-25" x2="565" y2="135" />
                      <line x1="450" y1="-25" x2="685" y2="135" />
                      <line x1="450" y1="-25" x2="810" y2="135" />
                      <line x1="450" y1="-25" x2="940" y2="135" />
                      <line x1="0" y1="26" x2="900" y2="26" />
                      <line x1="0" y1="54" x2="900" y2="54" />
                      <line x1="0" y1="88" x2="900" y2="88" />
                    </g>

                    {/* Звёздочки-искры на полу */}
                    <g fill="rgba(255,255,255,0.28)">
                      <path d="M232 68l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5Z" />
                      <path d="M645 96l2.4 6 6 2.4-6 2.4-2.4 6-2.4-6-6-2.4 6-2.4 2.4-6Z" />
                      <path d="M326 24l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6 1.6-4Z" />
                      <path d="M598 30l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6 1.6-4Z" />
                    </g>
                  </svg>

                  {/* Прожектор и объёмные лучи сверху */}
                  <div className="fe-whop-rays" />
                  <div className="fe-whop-emitter">
                    <span className="fe-whop-wing is-left" />
                    <span className="fe-whop-wing is-right" />
                    <span className="fe-whop-core" />
                  </div>

                  {/* Главное 3D-слово в перспективе */}
                  <div className="fe-whop-word-wrap">
                    <span className="fe-whop-word">JIMMY</span>
                  </div>

                  <div className="fe-whop-stage-fade" />
                </div>

                {/* Нижняя тёмная панель с текстом, таймером и кнопкой */}
                <div className="fe-whop-bottom">
                  <div className="fe-promo-main-row">
                    <div className="fe-promo-body">
                      <div className="fe-promo-title-row">
                        <h2 className="fe-promo-title">Мониторинг цен</h2>
                      </div>
                      <p className="fe-promo-text">
                        Добавь ссылку на товар — джимми сам отследит изменения
                        цены.
                      </p>
                    </div>

                    <div className="fe-promo-right">
                      <div
                        className="fe-banner-timer-box"
                        title="Время до следующей автоматической проверки"
                      >
                        <div className="fe-banner-timer-info">
                          <span className="fe-banner-timer-label">
                            {refreshStatus?.is_checking
                              ? "ПРОВЕРЯЕМ"
                              : "СЛЕД. ПРОВЕРКА"}
                          </span>
                          <span className="fe-banner-timer-value">
                            {isCheckingProgress ? "•••" : countdown}
                          </span>
                        </div>

                        <button
                          type="button"
                          className="fe-banner-refresh-btn"
                          onClick={handleCheckPricesNow}
                          disabled={
                            refreshStatus?.is_checking || products.length === 0
                          }
                          title="Проверить цены сейчас"
                          aria-label="Проверить цены сейчас"
                        >
                          <svg
                            viewBox="0 0 16 16"
                            className={
                              refreshStatus?.is_checking ? "is-spinning" : ""
                            }
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M13.5 8a5.5 5.5 0 1 1-1.35-3.6M13.5 2.5v2.4h-2.4"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </button>
                      </div>

                      <button
                        type="button"
                        className="fe-promo-btn"
                        onClick={openAddModal}
                      >
                        <svg
                          viewBox="0 0 180 68"
                          preserveAspectRatio="none"
                          className="fe-promo-btn-shape"
                          aria-hidden="true"
                        >
                          <path
                            d="M10 36C9 20 12 10 26 9c14-1 26 4 42 3 16-1 20-7 36-6 16 1 22 6 38 5 16-1 28 0 30 11 2 9-5 13-2 23 2 9-5 15-20 14-15-1-25-5-40-3-15 2-20 7-36 6-16-1-24-7-40-5-16 2-23-5-24-21Z"
                            className="fe-promo-btn-fill"
                          />
                        </svg>

                        <span className="fe-promo-btn-content">
                          <span>Добавить</span>
                          <svg
                            viewBox="0 0 16 16"
                            className="fe-promo-btn-icon"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M8 3.2v9.6M3.2 8h9.6"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                            />
                          </svg>
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Плавный бабл прогресс-бара */}
                  <div
                    className={`fe-banner-progress-collapse ${
                      isCheckingProgress ? "is-open" : ""
                    }`}
                    aria-hidden={!isCheckingProgress}
                  >
                    <div className="fe-banner-progress-inner">
                      <div className="fe-banner-progress-panel">
                        <div className="fe-banner-progress-meta">
                          <div className="fe-banner-progress-left">
                            <span className="fe-banner-progress-pct">
                              {checkPct}%
                            </span>
                            <span
                              className="fe-banner-mini-spin"
                              aria-hidden="true"
                            />
                            <span className="fe-banner-progress-state">
                              Проверка товаров
                            </span>
                          </div>

                          <span className="fe-banner-progress-eta">
                            {remainingItems > 0
                              ? `Осталось ${formatEta(etaSeconds)}`
                              : "Завершение..."}
                          </span>
                        </div>

                        <div className="fe-banner-progress-track">
                          <div
                            className="fe-banner-progress-fill"
                            style={{
                              width: `${Math.max(4, checkPct)}%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="fe-products-head">
                <div className="fe-home-stores-head">
                  <h2>Отслеживаемые товары</h2>
                  <span className="fe-home-count">{products.length} / {MAX_PRODUCTS}</span>
                </div>
              </div>

              {products.length === 0 ? (
                <p className="fe-home-empty">
                  Пока нет товаров. Нажмите «Добавить» в баннере выше.
                </p>
              ) : (
                <div className="fe-product-list">
                  {products.map((product) => {
                    const { seller, title } = splitProductTitle(
                      product.name,
                      product.store_name
                    );
                    const discount = getDiscountPercent(product.current_price, product.initial_price);
                    const avatarLetter = seller.trim().slice(0, 1).toUpperCase() || "?";
                    const isMenuOpen = openMenuId === product.id;
                    const isConfirmingDelete = confirmDeleteId === product.id;
                    const isDetailActive = detailsOpen && selectedDetails?.id === product.id;

                    return (
                      <article
                        className={`fe-product-card ${
                          product.is_pinned ? "is-pinned" : ""
                        } ${product.has_unseen_change ? "has-change" : ""} ${
                          isMenuOpen ? "is-menu-open" : ""
                        } ${isConfirmingDelete ? "is-confirming" : ""} ${
                          isDetailActive ? "is-detail-active" : ""
                        }`}
                        key={product.id}
                      >
                        {isConfirmingDelete ? (
                          <div className="fe-card-confirm">
                            <div className="fe-card-confirm-text">
                              <h3 className="fe-card-confirm-title">
                                Удалить товар?
                              </h3>
                              <p className="fe-card-confirm-sub">
                                Вся история будет удалена
                              </p>
                            </div>

                            <div className="fe-card-confirm-actions">
                              <button
                                type="button"
                                className={`fe-hold-delete-btn ${
                                  holdingDeleteId === product.id
                                    ? "is-holding"
                                    : ""
                                }`}
                                disabled={deletingId === product.id}
                                onPointerDown={(e) => {
                                  if (e.button === 0) {
                                    startDeleteHold(product.id);
                                  }
                                }}
                                onPointerUp={cancelDeleteHold}
                                onPointerLeave={cancelDeleteHold}
                                onPointerCancel={cancelDeleteHold}
                              >
                                <span
                                  className="fe-hold-delete-fill"
                                  aria-hidden="true"
                                />
                                <span className="fe-hold-delete-label">
                                  {deletingId === product.id
                                    ? "Удаление..."
                                    : holdingDeleteId === product.id
                                      ? "Удерживайте..."
                                      : "Зажмите, чтобы удалить"}
                                </span>
                              </button>

                              <button
                                type="button"
                                className="fe-confirm-cancel-btn"
                                disabled={deletingId === product.id}
                                onClick={() => {
                                  cancelDeleteHold();
                                  setConfirmDeleteId(null);
                                }}
                              >
                                Отменить
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            {product.previous_price !== null &&
                              product.current_price !==
                                product.previous_price && (
                                <CardChangeGlow
                                  key={product.current_price}
                                  active={product.has_unseen_change}
                                />
                              )}
                            {product.is_pinned && (
                              <div className="fe-card-pin-strip">
                                <svg
                                  viewBox="0 0 16 16"
                                  fill="currentColor"
                                  aria-hidden="true"
                                >
                                  <path
                                    d="M9.8 2.2 13.8 6.2l-1.4 1.4-.9-.3-2.6 2.6.5 2-.9.9-2.8-2.8L3 12.7 2.3 12l2.7-2.7-2.8-2.8.9-.9 2 .5 2.6-2.6-.3-.9 1.4-1.4Z"
                                    stroke="currentColor"
                                    strokeWidth="1.1"
                                    strokeLinejoin="round"
                                  />
                                </svg>
                              </div>
                            )}

                            <div className="fe-card-layout">
                              <div className="fe-card-media">
                                {product.image_url &&
                                !brokenImages[product.id] ? (
                                  <button
                                    type="button"
                                    className="fe-card-thumb-btn"
                                    onClick={() => openProductDetails(product.id)}
                                    title={title}
                                    aria-label={`Подробнее: ${title}`}
                                  >
                                    <img
                                      src={product.image_url}
                                      alt={title}
                                      className="fe-card-thumb"
                                      loading="lazy"
                                      onError={() =>
                                        setBrokenImages((prev) => ({
                                          ...prev,
                                          [product.id]: true,
                                        }))
                                      }
                                    />
                                  </button>
                                ) : (
                                  <div
                                    className="fe-card-thumb-empty"
                                    aria-hidden="true"
                                  >
                                    <svg viewBox="0 0 16 16" fill="none">
                                      <rect
                                        x="2"
                                        y="2.5"
                                        width="12"
                                        height="11"
                                        rx="2"
                                        stroke="currentColor"
                                        strokeWidth="1.2"
                                      />
                                      <circle
                                        cx="5.5"
                                        cy="6"
                                        r="1.1"
                                        fill="currentColor"
                                      />
                                      <path
                                        d="m3 11.5 3.2-3.2 2.4 2.2 2-1.8L13.5 11.5"
                                        stroke="currentColor"
                                        strokeWidth="1.2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                      />
                                    </svg>
                                  </div>
                                )}

                                {discount !== null && (
                                  <span
                                    className={`fe-card-badge ${
                                      discount.kind === "down" ? "is-discount" : "is-markup"
                                    }`}
                                    title={
                                      discount.kind === "down"
                                        ? "Скидка от начальной цены"
                                        : "Подорожание от начальной цены"
                                    }
                                  >
                                    {discount.kind === "down" ? "−" : "+"}
                                    {discount.percent}%
                                  </span>
                                )}

                                {product.target_price !== null ? (
                                  <span
                                    className="fe-card-badge is-target"
                                    title="Целевая цена"
                                  >
                                    {formatPrice(
                                      product.target_price,
                                      product.currency
                                    )}
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    className="fe-card-badge is-target is-empty"
                                    onClick={() => openProductDetails(product.id)}
                                  >
                                    + Цель
                                  </button>
                                )}
                              </div>

                              <div className="fe-card-right">
                                <div className="fe-product-top">
                                  <div className="fe-card-seller-wrap">
                                    <StoreAvatar
                                      storeName={product.store_name}
                                      fallbackLetter={avatarLetter}
                                    />
                                    <div className="fe-card-seller-meta">
                                      <span
                                        className="fe-card-seller"
                                        title={seller}
                                      >
                                        {seller}
                                      </span>
                                      <span className="fe-card-platform">
                                        {product.store_name}
                                        {product.rating !== null && (
                                          <span className="fe-card-rating">
                                            {" · "}
                                            <span className="fe-rating-star">★</span>{" "}
                                            {product.rating.toFixed(1)}
                                          </span>
                                        )}
                                      </span>
                                    </div>
                                  </div>

                                  <div
                                    className="fe-card-menu-wrap"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      className="fe-card-menu-btn"
                                      onClick={() =>
                                        setOpenMenuId((prev) =>
                                          prev === product.id
                                            ? null
                                            : product.id
                                        )
                                      }
                                      title="Действия"
                                      aria-label="Действия с товаром"
                                      aria-expanded={isMenuOpen}
                                    >
                                      <svg
                                        viewBox="0 0 16 16"
                                        fill="currentColor"
                                        aria-hidden="true"
                                      >
                                        <circle cx="3.2" cy="8" r="1.25" />
                                        <circle cx="8" cy="8" r="1.25" />
                                        <circle cx="12.8" cy="8" r="1.25" />
                                      </svg>
                                    </button>

                                    {isMenuOpen && (
                                      <div
                                        className="fe-card-dropdown"
                                        role="menu"
                                      >
                                        <button
                                          type="button"
                                          className="fe-card-dropdown-item"
                                          role="menuitem"
                                          onClick={() => {
                                            setOpenMenuId(null);
                                            handleTogglePin(product.id);
                                          }}
                                        >
                                          <svg
                                            viewBox="0 0 16 16"
                                            fill={
                                              product.is_pinned
                                                ? "currentColor"
                                                : "none"
                                            }
                                            aria-hidden="true"
                                          >
                                            <path
                                              d="M9.8 2.2 13.8 6.2l-1.4 1.4-.9-.3-2.6 2.6.5 2-.9.9-2.8-2.8L3 12.7 2.3 12l2.7-2.7-2.8-2.8.9-.9 2 .5 2.6-2.6-.3-.9 1.4-1.4Z"
                                              stroke="currentColor"
                                              strokeWidth="1.25"
                                              strokeLinejoin="round"
                                            />
                                          </svg>
                                          <span>
                                            {product.is_pinned
                                              ? "Открепить"
                                              : "Закрепить"}
                                          </span>
                                        </button>

                                        <button
                                          type="button"
                                          className="fe-card-dropdown-item"
                                          role="menuitem"
                                          onClick={(e) => {
                                            setOpenMenuId(null);
                                            handleOpenProduct(e, product.url);
                                          }}
                                        >
                                          <svg
                                            viewBox="0 0 16 16"
                                            fill="none"
                                            aria-hidden="true"
                                          >
                                            <path
                                              d="M5 11 11 5m0 0H5.5M11 5v5.5"
                                              stroke="currentColor"
                                              strokeWidth="1.4"
                                              strokeLinecap="round"
                                              strokeLinejoin="round"
                                            />
                                          </svg>
                                          <span>Открыть страницу</span>
                                        </button>

                                        <button
                                          type="button"
                                          className="fe-card-dropdown-item is-danger"
                                          role="menuitem"
                                          disabled={deletingId === product.id}
                                          onClick={() => {
                                            setOpenMenuId(null);
                                            cancelDeleteHold();
                                            setConfirmDeleteId(product.id);
                                          }}
                                        >
                                          <svg
                                            viewBox="0 0 16 16"
                                            fill="none"
                                            aria-hidden="true"
                                          >
                                            <path
                                              d="M2.5 4.5h11M6 4.5V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5m-5.5 0 .7 8.2a1 1 0 0 0 1 .8h3.6a1 1 0 0 0 1-.8l.7-8.2"
                                              stroke="currentColor"
                                              strokeWidth="1.35"
                                              strokeLinecap="round"
                                              strokeLinejoin="round"
                                            />
                                          </svg>
                                          <span>Удалить</span>
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <h3
                                  className="fe-product-title"
                                  title={title}
                                  onClick={() => openProductDetails(product.id)}
                                >
                                  {title}
                                </h3>

                                <div className="fe-product-price-row">
                                  <span className="fe-product-price">
                                    {formatPrice(
                                      product.current_price,
                                      product.currency
                                    )}
                                  </span>
                                  {product.previous_price !== null &&
                                    product.previous_price !==
                                      product.current_price && (
                                      <s className="fe-product-old-price">
                                        {formatPrice(
                                          product.previous_price,
                                          product.currency
                                        )}
                                      </s>
                                    )}
                                </div>
                              </div>
                            </div>
                          </>
                        )}
                      </article>
                    );
                  })}
                  {products.length < MAX_PRODUCTS && (
                    <button
                      type="button"
                      className="fe-product-add-card"
                      onClick={openAddModal}
                      title="Добавить товар"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        className="fe-product-add-plus"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M12 5v14M5 12h14"
                          stroke="currentColor"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                        />
                      </svg>
                      <span className="fe-product-add-label">
                        Добавить товар
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === "settings" && (
            <SettingsSection
              theme={theme}
              onChangeTheme={setTheme}
              snowEnabled={snowActive}
              onToggleSnow={handleToggleSnow}
              productsCount={products.length}
              username={user?.username ?? ""}
              pinnedCount={products.filter((p) => p.is_pinned).length}
            />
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
                <div className="fe-warn">
                  <button
                    type="button"
                    className="fe-warn-icon"
                    aria-label="Предупреждение"
                    aria-describedby="fe-warn-text"
                  >
                    !
                  </button>

                  <div className="fe-warn-pop" id="fe-warn-text" role="tooltip">
                    <strong>Добавляйте товары аккуратно</strong>
                    <p>Если добавлять слишком часто, магазин может принять это за действия бота и заблокировать доступ.</p>
                    <p>С включённым VPN или WARP выше риск блокировки и антибот-капчи. <b>Особенно с WARP!</b></p>
                  </div>
                </div>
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
              <div className="fe-url-input-wrap">
                <input
                  type="url"
                  placeholder="Ссылка"
                  value={productUrl}
                  onChange={(e) => setProductUrl(e.target.value)}
                  autoFocus
                />

                {detectedStore && (
                  <span
                    className={`fe-url-store-tag is-${detectedStore.variant}`}
                  >
                    {detectedStore.code}
                  </span>
                )}
              </div>
                  <div className="fe-modal-stores-list">
                    {stores.length > 0 && (
                      <div className="fe-modal-stores">
                        <span className="fe-modal-stores-label">
                          Поддерживаемые магазины
                        </span>
                        <div className="fe-modal-stores-banners">
                          {stores.map((store) => {
                            const variant = getStoreVariant(
                              store.parser_type,
                              store.name
                            );
                            const isMatched =
                              detectedStore?.parserType === store.parser_type;

                            return (
                              <button
                                type="button"
                                key={store.id}
                                className={`fe-promo is-${variant} ${isMatched ? "is-matched" : ""}`}
                              >
                                <span className="fe-promo-art" aria-hidden="true" />
                                <span className="fe-promo-brand">{store.name}</span>
                                <span className="fe-promo-title-window ">
                                  {{ wb: "WB", ozon: "OZON", letu: "LETU" }[variant as string] ?? store.name}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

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
          onRefreshProduct={handleRefreshProduct}
        />
      )}

      {error && !isModalOpen && (
        <div className="fe-toast" role="alert" aria-live="polite">
          <div className="fe-toast-icon" aria-hidden="true">
            <AlertEyeIcon />
          </div>

          <div className="fe-toast-body">
            <span className="fe-toast-title">Ошибка</span>
            <p className="fe-toast-text">{error}</p>
          </div>

          <button
            type="button"
            className="fe-toast-close"
            onClick={() => setError("")}
            title="Закрыть"
            aria-label="Закрыть уведомление"
          >
            ×
          </button>

          <span className="fe-toast-progress" aria-hidden="true" />
        </div>
      )}
    </main>
  );
}