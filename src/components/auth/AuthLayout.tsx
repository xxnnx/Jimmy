import { useState } from "react";
import type { ReactNode, CSSProperties, PointerEvent } from "react";
import "./AuthLayout.css";

function BrandWordmark() {
  return (
    <span>
      Джимми
    </span>
  );
}

function HeroVisual({ pupilOffset }: { pupilOffset: { x: number; y: number } }) {
  return (
    <div className="fe-visual">
      <div className="fe-speech-wrap" role="status" aria-live="polite">
        <div className="fe-speech-bubble">Привет, Я Джимми!</div>
        <span className="fe-speech-dot" aria-hidden="true" />
      </div>

      <svg viewBox="0 0 120 120" className="fe-hero-svg" aria-hidden="true">
        {/* Органичная пятилучевая звезда-клякса: верхний луч вытянут левее и выше */}
        <path
          d="M57 10 C68 10, 76 23, 84 41 C98 46, 113 51, 114 62 C114 71, 102 72, 85 69 C85 83, 98 96, 95 106 C91 114, 80 109, 71 91 C63 77, 57 74, 43 79 C29 84, 21 87, 17 79 C13 71, 21 62, 37 59 C25 51, 14 44, 16 34 C19 25, 32 28, 47 37 C53 40, 55 36, 53 22 C52 14, 53 10, 57 10 Z"
          fill="#ff1744"
        />

        {/* Тёмный круг-основа под черепком */}
        <ellipse cx="67" cy="55" rx="10.5" ry="9" fill="#050507" />

        {/* Базовая позиция черепка */}
        <g transform="translate(-6, -11)">
          <path
            d="M71 31 C82 31, 88 39, 87 50 C86 56, 82 59, 78 60.5 L78 67.5 C78 71.5, 70 71.5, 70 67.5 L70 60.5 C64 58, 61 52.5, 62.5 44 C64 35.5, 66.5 31, 71 31 Z"
            fill="#ffffff"
          />

          {/* Глаза с динамическим pupilOffset */}
          <g
            className="fe-pupil"
            style={{
              transform: `translate(${pupilOffset.x}px, ${pupilOffset.y}px)`,
            }}
          >
            <rect x="68.5" y="40" width="4" height="8" rx="1.4" fill="#050507" />
            <rect x="76.2" y="40" width="4" height="8" rx="1.4" fill="#050507" />
          </g>
        </g>
      </svg>
    </div>
  );
}

export function AuthLayout({ children }: { children: ReactNode }) {
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(
    null
  );
  const [pupilOffset, setPupilOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });

  function handlePointerMove(e: PointerEvent<HTMLElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setCursorPos({ x, y });

    const svgEl = e.currentTarget.querySelector<SVGSVGElement>(".fe-hero-svg");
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
    setCursorPos(null);
    setPupilOffset({ x: 0, y: 0 });
  }

  const shellStyle = {
    "--mx": cursorPos ? `${cursorPos.x}px` : "50%",
    "--my": cursorPos ? `${cursorPos.y}px` : "50%",
    "--cursor-glow": cursorPos ? "1" : "0",
  } as CSSProperties;

  return (
    <main
      className="fe-shell"
      style={shellStyle}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <div className="fe-bg-glow" aria-hidden="true" />

      <div className="fe-panel-wrap">
        <section className="fe-panel fe-glass fe-view-enter">
          <div className="fe-left">{children}</div>

          <div className="fe-right">
            <HeroVisual pupilOffset={pupilOffset} />
          </div>
        </section>

        <footer className="fe-footer">
          <BrandWordmark /> 2027. Все права защищены
        </footer>
      </div>
    </main>
  );
}