import { useState } from "react";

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
};

type Props = {
  details: ProductDetails | null;
  loading: boolean;
  error: string;
  onClose: () => void;
  onOpenExternal: (url: string) => void;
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

function PriceChart({
  history,
  currency,
}: {
  history: PriceHistoryPoint[];
  currency: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (history.length === 0) {
    return (
      <div className="fe-chart-empty">
        История цен пока пуста.
      </div>
    );
  }

  const width = 560;
  const height = 186;
  const padLeft = 78;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const prices = history.map((h) => h.price);
  const minP = Math.min(...prices);
  const maxP = Math.max(...prices);
  const isFlat = minP === maxP;

  const points = history.map((point, idx) => {
    const x =
      history.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (history.length - 1)) * plotW;
    const y = isFlat
      ? padTop + plotH / 2
      : padTop + ((maxP - point.price) / (maxP - minP)) * plotH;

    return { x, y, point };
  });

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
        <span className="fe-chart-title">График изменения цены</span>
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
            Цена пока не менялась — после первого изменения здесь построится график динамики.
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
}: Props) {
  const [imgBroken, setImgBroken] = useState(false);

  const historyNewestFirst = details
    ? details.history
        .map((item, idx) => {
          const prev = idx > 0 ? details.history[idx - 1].price : null;
          const delta = prev !== null ? item.price - prev : null;
          return { ...item, delta };
        })
        .reverse()
    : [];

  return (
    <div
      className="fe-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="fe-details-title"
    >
      <div
        className="fe-modal-card fe-details-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fe-modal-top">
          <div className="fe-details-head-meta">
            {details && (
              <span className="fe-product-store">
                <span className="fe-product-store-dot" aria-hidden="true" />
                {details.store_name}
              </span>
            )}
            <h3 id="fe-details-title">
              {loading ? "Загрузка..." : details?.name || "Информация о товаре"}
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
            </div>

            <PriceChart history={details.history} currency={details.currency} />

            <div className="fe-history-section">
              <div className="fe-history-head">
                <span>История проверок</span>
                <span className="fe-home-count">{details.history.length}</span>
              </div>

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
                      ) : row.delta === 0 ? (
                        <span className="fe-history-delta is-neutral">
                          без изменений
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

            <div className="fe-details-footer">
              <button
                type="button"
                className="fe-modal-cancel"
                onClick={() => onOpenExternal(details.url)}
              >
                Открыть в магазине ↗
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
        )}
      </div>
    </div>
  );
}