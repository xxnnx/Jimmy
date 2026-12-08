export function PromoChartBg() {
  return (
    <svg
      className="fe-promo-chart-bg"
      viewBox="0 0 800 180"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        {/* Мягкое затухание сетки и линии по краям */}
        <linearGradient id="fe-chart-fade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="white" stopOpacity="0.15" />
          <stop offset="25%" stopColor="white" stopOpacity="0.85" />
          <stop offset="85%" stopColor="white" stopOpacity="1" />
          <stop offset="100%" stopColor="white" stopOpacity="0.2" />
        </linearGradient>

        <mask id="fe-chart-mask">
          <rect width="800" height="180" fill="url(#fe-chart-fade)" />
        </mask>

        {/* Градиент заливки под линией графика */}
        <linearGradient id="fe-chart-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.16" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>

      <g mask="url(#fe-chart-mask)">
        {/* Координатная сетка */}
        <g stroke="currentColor" strokeOpacity="0.08" strokeWidth="1">
          {/* Горизонтальные линии */}
          <line x1="0" y1="36" x2="800" y2="36" />
          <line x1="0" y1="72" x2="800" y2="72" />
          <line x1="0" y1="108" x2="800" y2="108" />
          <line x1="0" y1="144" x2="800" y2="144" />

          {/* Вертикальные линии */}
          <line x1="100" y1="0" x2="100" y2="180" />
          <line x1="200" y1="0" x2="200" y2="180" />
          <line x1="300" y1="0" x2="300" y2="180" />
          <line x1="400" y1="0" x2="400" y2="180" />
          <line x1="500" y1="0" x2="500" y2="180" />
          <line x1="600" y1="0" x2="600" y2="180" />
          <line x1="700" y1="0" x2="700" y2="180" />
        </g>

        {/* Мягкая заливка под кривой графика */}
        <path
          d="M 0 132 C 80 128, 120 96, 190 104 C 260 112, 310 64, 385 72 C 455 80, 505 122, 575 94 C 645 66, 705 38, 800 28 L 800 180 L 0 180 Z"
          fill="url(#fe-chart-area)"
        />

        {/* Основная линия графика */}
        <path
          d="M 0 132 C 80 128, 120 96, 190 104 C 260 112, 310 64, 385 72 C 455 80, 505 122, 575 94 C 645 66, 705 38, 800 28"
          stroke="currentColor"
          strokeOpacity="0.28"
          strokeWidth="2"
          strokeLinecap="round"
        />

        {/* Ключевые точки на графике */}
        <g fill="currentColor" fillOpacity="0.45">
          <circle cx="190" cy="104" r="3" />
          <circle cx="385" cy="72" r="3" />
          <circle cx="575" cy="94" r="3.5" />
          <circle cx="715" cy="42" r="3" />
        </g>
      </g>
    </svg>
  );
}