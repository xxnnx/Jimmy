import { useEffect, useState } from "react";
import type { FormEvent } from "react";

export type PriceHistoryPoint = {
  id: number;
  price: number;
  checked_at: string;
};

export type ProductDetails = {
  id: number;
  name: string;
  url: string;
  store_name: string;
  current_price: number;
  target_price: number | null;
  currency: string;
  image_url: string | null;
  created_at: string;
  min_price: number;
  max_price: number;
  history: PriceHistoryPoint[];
  rating: number | null;
};

type Props = {
  details: ProductDetails | null;
  loading: boolean;
  error: string;
  onClose: () => void;
  onOpenExternal: (url: string) => void;
  onSaveTargetPrice: (id: number, targetPrice: number | null) => Promise<void>;
  onRefreshProduct: (id: number) => Promise<ProductDetails>;
};

function formatPrice(kopecks: number, currency: string) {
  const symbol = currency === "RUB" ? "₽" : currency;
  return `${(kopecks / 100).toLocaleString("ru-RU", {
    maximumFractionDigits: 2,
  })} ${symbol}`;
}

function formatDateTime(raw: string) {
  const normalized = raw.includes("T") ? raw : `${raw.replace(" ", "T")}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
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

function PriceChart({
  history,
  targetPrice,
  currency,
}: {
  history: PriceHistoryPoint[];
  targetPrice: number | null;
  currency: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (history.length === 0) {
    return <div className="fe-chart-empty">История цен пока пуста.</div>;
  }

  const width = 560;
  const height = 192;
  const padLeft = 78;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const prices = history.map((h) => h.price);
  const hasTarget = targetPrice !== null && targetPrice > 0;
  const scaleValues = hasTarget ? [...prices, targetPrice] : prices;

  const minP = Math.min(...scaleValues);
  const maxP = Math.max(...scaleValues);
  const isFlat = minP === maxP;

  const valueToY = (val: number) =>
    isFlat ? padTop + plotH / 2 : padTop + ((maxP - val) / (maxP - minP)) * plotH;

  const points = history.map((point, idx) => {
    const x =
      history.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (history.length - 1)) * plotW;
    const y = valueToY(point.price);
    return { x, y, point };
  });

  const targetY = hasTarget ? valueToY(targetPrice) : null;
  const targetLabelY =
    targetY !== null
      ? targetY < padTop + 16
        ? targetY + 13
        : targetY - 5
      : null;

  const linePath =
    points.length > 1
      ? `M ${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" L ")}`
      : `M ${padLeft} ${points[0].y.toFixed(1)} L ${padLeft + plotW} ${points[0].y.toFixed(1)}`;

  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : "";

  const activeIdx =
    hoverIdx !== null && hoverIdx < points.length ? hoverIdx : points.length - 1;
  const activePoint = points[activeIdx];

  const yTicks = isFlat
    ? [{ y: padTop + plotH / 2, val: minP }]
    : [
        { y: padTop, val: maxP },
        { y: padTop + plotH / 2, val: Math.round((maxP + minP) / 2) },
        { y: padTop + plotH, val: minP },
      ];

  return (
    <div className="fe-chart-wrap">
      <div className="fe-chart-header">
        <div className="fe-chart-legend">
          <span className="fe-chart-title">График цены</span>
        </div>

        {activePoint && (
          <span className="fe-chart-hover-info">
            {formatPrice(activePoint.point.price, currency)} ·{" "}
            {formatDateTime(activePoint.point.checked_at)}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="fe-chart-svg"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="feChartFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e11d48" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#e11d48" stopOpacity="0" />
          </linearGradient>
        </defs>

        {yTicks.map((t, i) => (
          <g key={i}>
            <line
              x1={padLeft}
              y1={t.y}
              x2={padLeft + plotW}
              y2={t.y}
              className="fe-chart-grid"
            />
            <text
              x={padLeft - 10}
              y={t.y + 4}
              textAnchor="end"
              className="fe-chart-axis"
            >
              {formatPrice(t.val, currency)}
            </text>
          </g>
        ))}

        {areaPath && <path d={areaPath} fill="url(#feChartFill)" />}

        <path
          d={linePath}
          fill="none"
          className={`fe-chart-line ${points.length === 1 ? "is-single" : ""}`}
        />

        {targetY !== null && targetLabelY !== null && (
          <g>
            <line
              x1={padLeft}
              y1={targetY}
              x2={padLeft + plotW}
              y2={targetY}
              className="fe-chart-target-line"
            />
            <text
              x={padLeft + plotW}
              y={targetLabelY}
              textAnchor="end"
              className="fe-chart-target-label"
            >
              Цель {formatPrice(targetPrice!, currency)}
            </text>
          </g>
        )}

        {activePoint && (
          <line
            x1={activePoint.x}
            y1={padTop}
            x2={activePoint.x}
            y2={padTop + plotH}
            className="fe-chart-cursor"
          />
        )}

        {points.map((p, idx) => {
          const isActive = idx === activeIdx;
          return (
            <g
              key={p.point.id}
              onMouseEnter={() => setHoverIdx(idx)}
              style={{ cursor: "pointer" }}
            >
              <circle cx={p.x} cy={p.y} r={12} fill="transparent" />
              <circle
                cx={p.x}
                cy={p.y}
                r={isActive ? 5 : 3.5}
                className={`fe-chart-dot ${isActive ? "is-active" : ""}`}
              />
            </g>
          );
        })}

        <text x={padLeft} y={height - 6} textAnchor="start" className="fe-chart-axis">
          {formatDateTime(history[0].checked_at)}
        </text>
        {history.length > 1 && (
          <text
            x={padLeft + plotW}
            y={height - 6}
            textAnchor="end"
            className="fe-chart-axis"
          >
            {formatDateTime(history[history.length - 1].checked_at)}
          </text>
        )}
      </svg>

      {history.length === 1 && (
        <p className="fe-chart-note">
          Цена пока не менялась — после первого изменения здесь построится линия динамики.
        </p>
      )}
    </div>
  );
}

export default function ProductDetailsModal({
  details,
  loading,
  error,
  onClose,
  onOpenExternal,
  onSaveTargetPrice,
  onRefreshProduct,
}: Props) {
  const [imgBroken, setImgBroken] = useState(false);
  const [isEditingTarget, setIsEditingTarget] = useState(false);
  const [targetInput, setTargetInput] = useState("");
  const [savingTarget, setSavingTarget] = useState(false);
  const [targetError, setTargetError] = useState("");

  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshStatusText, setRefreshStatusText] = useState("");
  const [refreshError, setRefreshError] = useState("");
  // состояние drawer
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (details?.target_price != null) {
      setTargetInput(String(details.target_price / 100));
    } else {
      setTargetInput("");
    }
    setIsEditingTarget(false);
    setTargetError("");
    setImgBroken(false);
  }, [details?.id, details?.target_price]);

  useEffect(() => {
    function onMouseDown(e: MouseEvent) {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;

      if (
        target.closest(".fe-details-drawer, .fe-product-card, .titlebar, .fe-toast, .fe-update-toast")
      ) { return; }

      requestClose();
    }

    window.addEventListener("mousedown", onMouseDown);
    return () => window.removeEventListener("mousedown", onMouseDown);
  }, [isClosing]);

  useEffect(() => {
    setIsHistoryOpen(false);
    setRefreshing(false);
    setIsClosing(false);
    setRefreshStatusText("");
    setRefreshError("");
  }, [details?.id]);

useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      requestClose();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isEditingTarget, refreshing, onClose]);

  function openTargetEditor() {
    if (!details) return;
    setTargetInput(
      details.target_price != null ? String(details.target_price / 100) : ""
    );
    setTargetError("");
    setIsEditingTarget(true);
  }
    function requestClose() {
    if (isClosing) return;
    setIsClosing(true);
    window.setTimeout(() => { onClose(); }, 220);
  }

  async function handleTargetSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!details) return;
    setTargetError("");

    const normalized = targetInput.trim().replace(/\s+/g, "").replace(",", ".");
    let kopecks: number | null = null;

    if (normalized !== "") {
      const rubles = Number(normalized);
      if (!Number.isFinite(rubles) || rubles <= 0) {
        setTargetError("Укажи цену больше 0");
        return;
      }
      kopecks = Math.round(rubles * 100);
    }

    try {
      setSavingTarget(true);
      await onSaveTargetPrice(details.id, kopecks);
      setIsEditingTarget(false);
    } catch (err) {
      setTargetError(String(err));
    } finally {
      setSavingTarget(false);
    }
  }

  async function handleRefreshClick() {
    if (!details || refreshing) return;
    const prevPrice = details.current_price;
    setRefreshError("");
    setRefreshStatusText("");

    try {
      setRefreshing(true);
      const updated = await onRefreshProduct(details.id);
      setRefreshStatusText(
        updated.current_price !== prevPrice
          ? "Обновлена"
          : "Без изменений"
      );
    } catch (err) {
      setRefreshError(String(err));
    } finally {
      setRefreshing(false);
    }
  }

  const historyNewestFirst = details
    ? details.history
        .map((item, idx) => {
          const prev = idx > 0 ? details.history[idx - 1].price : null;
          const delta = prev !== null ? item.price - prev : null;
          return { ...item, delta };
        })
        .reverse()
    : [];

    const parsedTitle = details ? splitProductTitle(details.name, details.store_name) : null;
    const hasSeparateSeller = Boolean(details && parsedTitle && parsedTitle.seller.toLowerCase() !== details.store_name.trim().toLowerCase());

  return (
    <div
      className={`fe-modal-backdrop fe-details-backdrop ${
        isClosing ? "is-closing" : ""
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="fe-details-title"
    >
      <div
        className={`fe-modal-card fe-details-modal fe-details-drawer ${
          isClosing ? "is-closing" : ""
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fe-modal-top fe-details-top">
          <div className="fe-details-head-meta">
            {details && (
              <div className="fe-details-badges">
                <span className="fe-product-store">
                  <span className="fe-product-store-dot" aria-hidden="true" />
                  {details.store_name}
                </span>

                {hasSeparateSeller && parsedTitle && (
                  <span className="fe-details-seller-pill">
                    {parsedTitle.seller}
                  </span>
                )}

                {details.rating !== null && (
                  <span className="fe-details-rating-pill" title="Рейтинг товара">
                    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                      <path d="M8 1.8l1.85 3.75 4.14.6-3 2.92.71 4.12L8 11.24 4.3 13.19l.71-4.12-3-2.92 4.14-.6L8 1.8Z" />
                    </svg>
                    <span>{details.rating.toFixed(1)}</span>
                  </span>
                )}
              </div>
            )}

            <h3 id="fe-details-title">
              {loading
                ? "Загрузка..."
                : parsedTitle?.title || "Информация о товаре"}
            </h3>
          </div>

          <button
            type="button"
            className="fe-modal-close"
            onClick={onClose}
            aria-label="Закрыть окно"
          >
            ×
          </button>
        </div>

        <div className="fe-details-scroll">
          {error && <p className="fe-home-error">{error}</p>}

          {loading && !details && (
            <p className="fe-home-empty">Загружаем историю цен...</p>
          )}

          {details && (
            <div className="fe-details-body">
              <div className="fe-details-overview">
                {details.image_url && !imgBroken && (
                  <img
                    src={details.image_url}
                    alt={details.name}
                    className="fe-details-img"
                    onError={() => setImgBroken(true)}
                  />
                )}

                <div className="fe-details-price-summary">
                  <span className="fe-details-current-label">Текущая цена</span>
                  <div className="fe-details-current-price">
                    {formatPrice(details.current_price, details.currency)}
                  </div>

                  <div className="fe-details-minmax">
                    <span className="fe-details-minmax-item">
                      <span className="fe-details-minmax-label">Мин:</span>
                      <strong className="fe-details-minmax-val is-min">
                        {formatPrice(details.min_price, details.currency)}
                      </strong>
                    </span>

                    <span className="fe-details-minmax-item">
                      <span className="fe-details-minmax-label">Макс:</span>
                      <strong className="fe-details-minmax-val">
                        {formatPrice(details.max_price, details.currency)}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="fe-target-box">
                  {isEditingTarget ? (
                    <form className="fe-target-edit-box" onSubmit={handleTargetSubmit}>
                      <span className="fe-target-box-label">
                        Целевая цена ({details.currency === "RUB" ? "₽" : details.currency})
                      </span>

                      <input
                        type="text"
                        inputMode="decimal"
                        className="fe-target-big-input"
                        placeholder="0"
                        value={targetInput}
                        readOnly={savingTarget}
                        onChange={(e) => {
                          setTargetInput(e.target.value);
                          if (targetError) setTargetError("");
                        }}
                        onFocus={(e) => e.currentTarget.select()}
                        onBlur={() => {
                          if (!savingTarget) {
                            setIsEditingTarget(false);
                            setTargetError("");
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.stopPropagation();
                            setIsEditingTarget(false);
                            setTargetError("");
                          }
                        }}
                        autoFocus
                      />

                      {targetError ? (
                        <span className="fe-target-error">{targetError}</span>
                      ) : (
                        <span className="fe-target-hint">
                          {savingTarget ? "Сохранение..." : "Enter — применить"}
                        </span>
                      )}
                    </form>
                  ) : details.target_price !== null ? (
                    <button
                      type="button"
                      className="fe-target-filled-box"
                      onClick={openTargetEditor}
                      title="Нажмите, чтобы изменить целевую цену"
                    >
                      <span className="fe-target-box-label">Целевая цена</span>

                      <span className="fe-target-value-row">
                        <span className="fe-target-price-val">
                          {formatPrice(details.target_price, details.currency)}
                        </span>

                        <span className="fe-target-edit-icon" aria-hidden="true">
                          <svg viewBox="0 0 16 16" fill="none">
                            <path
                              d="M11.5 2.5a1.414 1.414 0 0 1 2 2L5.25 12.75 2 13.5l.75-3.25L11.5 2.5Z"
                              stroke="currentColor"
                              strokeWidth="1.35"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </span>
                      </span>

                      {details.current_price <= details.target_price && (
                        <span className="fe-target-reached">Цель достигнута</span>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="fe-target-empty-btn"
                      onClick={openTargetEditor}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        className="fe-target-plus-icon"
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
                      <span>Задайте целевую цену</span>
                    </button>
                  )}
                </div>
              </div>

              <PriceChart
                history={details.history}
                targetPrice={details.target_price}
                currency={details.currency}
              />

              {/* Сворачиваемый слайдер-блок истории (по умолчанию скрыт) */}
              <div className="fe-history-section">
                <button
                  type="button"
                  className="fe-history-toggle"
                  onClick={() => setIsHistoryOpen((prev) => !prev)}
                  aria-expanded={isHistoryOpen}
                >
                  <span className="fe-history-toggle-left">
                    <span>История изменений</span>
                    <span className="fe-home-count">{details.history.length}</span>
                  </span>

                  <span className="fe-history-toggle-right">
                    <span className="fe-history-toggle-hint">
                      {isHistoryOpen ? "Скрыть" : "Показать"}
                    </span>
                    <svg
                      viewBox="0 0 16 16"
                      className={`fe-history-chevron ${
                        isHistoryOpen ? "is-open" : ""
                      }`}
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="m4 6 4 4 4-4"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                </button>

                <div
                  className={`fe-history-collapse ${isHistoryOpen ? "is-open" : ""}`}
                >
                  <div className="fe-history-collapse-inner">
                    <div className="fe-history-list">
                      {historyNewestFirst.map((row) => (
                        <div className="fe-history-row" key={row.id}>
                          <span className="fe-history-date">
                            {formatDateTime(row.checked_at)}
                          </span>

                          <div className="fe-history-right">
                            {row.delta === null ? (
                              <span className="fe-history-delta is-neutral">
                                первый замер
                              </span>
                            ) : row.delta < 0 ? (
                              <span className="fe-history-delta is-down">
                                {formatPrice(row.delta, details.currency)}
                              </span>
                            ) : (
                              <span className="fe-history-delta is-up">
                                +{formatPrice(row.delta, details.currency)}
                              </span>
                            )}

                            <span className="fe-history-price">
                              {formatPrice(row.price, details.currency)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {details && (
          <div className="fe-details-footer-sticky">
            {refreshError && <p className="fe-home-error">{refreshError}</p>}

            <div className="fe-details-footer">
              <div className="fe-details-footer-left">
                <button
                  type="button"
                  className="fe-details-refresh-btn"
                  onClick={handleRefreshClick}
                  disabled={refreshing}
                >
                  <svg
                    viewBox="0 0 16 16"
                    className={`fe-details-refresh-icon ${
                      refreshing ? "is-spinning" : ""
                    }`}
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M13.5 8a5.5 5.5 0 1 1-1.35-3.6M13.5 2.5v2.4h-2.4"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span>{refreshing ? "Обновление..." : "Обновить цену"}</span>
                </button>

                {refreshStatusText && (
                  <span className="fe-details-refresh-note">
                    {refreshStatusText}
                  </span>
                )}
              </div>

              <div className="fe-details-footer-right">
                <button
                  type="button"
                  className="fe-modal-cancel"
                  onClick={() => onOpenExternal(details.url)}
                >
                  В магазин ↗
                </button>
                <button
                  type="button"
                  className="fe-modal-submit"
                  onClick={onClose}
                >
                  Закрыть
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}