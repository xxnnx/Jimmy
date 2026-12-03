import { useState } from "react";
import type { ReactNode, CSSProperties, PointerEvent } from "react";
import "./AuthLayout.css";

function BrandWordmark() {
  return (
    <span className="fe-script">
      fair<span className="fe-script-eye">Eye</span>
    </span>
  );
}

function HeroVisual({ pupilOffset }: { pupilOffset: { x: number; y: number } }) {
  return (
    <div className="fe-visual">
      <svg viewBox="0 0 120 120" className="fe-hero-svg" aria-hidden="true">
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
          className="fe-pupil"
          style={{
            transform: `translate(${pupilOffset.x}px, ${pupilOffset.y}px)`,
          }}
        />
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