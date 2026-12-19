import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode, PointerEvent, Ref, CSSProperties } from "react";
import "./AuthLayout.css";

export type AuthStep = {
  label: string;
  done: boolean;
};

function BrandWordmark() {
  return <span>Джимми</span>;
}

function HeroVisual({
  pupilOffset,
  svgRef,
}: {
  pupilOffset: { x: number; y: number };
  svgRef: Ref<SVGSVGElement>;
}) {
  return (
    <div className="fe-visual">
      <div className="fe-speech-wrap" role="status" aria-live="polite">
        <div className="fe-speech-bubble">Привет, Я Джимми!</div>
        <span className="fe-speech-dot" aria-hidden="true" />
      </div>

      <svg
        ref={svgRef}
        viewBox="0 0 120 120"
        className="fe-hero-svg"
        aria-hidden="true"
      >
        <path
          d="M57 10 C68 10, 76 23, 84 41 C98 46, 113 51, 114 62 C114 71, 102 72, 85 69 C85 83, 98 96, 95 106 C91 114, 80 109, 71 91 C63 77, 57 74, 43 79 C29 84, 21 87, 17 79 C13 71, 21 62, 37 59 C25 51, 14 44, 16 34 C19 25, 32 28, 47 37 C53 40, 55 36, 53 22 C52 14, 53 10, 57 10 Z"
          fill="#ff1744"
        />

        <ellipse cx="67" cy="55" rx="10.5" ry="9" fill="#050507" />

        <g transform="translate(-6, -11)">
          <path
            d="M71 31 C82 31, 88 39, 87 50 C86 56, 82 59, 78 60.5 L78 67.5 C78 71.5, 70 71.5, 70 67.5 L70 60.5 C64 58, 61 52.5, 62.5 44 C64 35.5, 66.5 31, 71 31 Z"
            fill="#ffffff"
          />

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

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path
        d="M3.5 8.5 6.5 11.5 12.5 4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Steps({ steps }: { steps: AuthStep[] }) {
  const activeIndex = steps.findIndex((s) => !s.done);

  return (
    <ol className="fe-steps" aria-label="Прогресс заполнения">
      {steps.map((step, i) => {
        const cls = [
          "fe-step",
          step.done ? "is-done" : "",
          i === activeIndex ? "is-active" : "",
        ]
          .filter(Boolean)
          .join(" ");

        return (
          <li key={step.label} className={cls}>
            <span className="fe-step-dot">
              {step.done ? <CheckIcon /> : i + 1}
            </span>
            <span className="fe-step-label">{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

type AuthLayoutProps = {
  children: ReactNode;
  steps: AuthStep[];
  showLegal?: boolean;
};

export function AuthLayout({ children, steps, showLegal = false }: AuthLayoutProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const shellRef = useRef<HTMLElement>(null);
  const [pupilOffset, setPupilOffset] = useState({ x: 0, y: 0 });
  const [shellHeight, setShellHeight] = useState<string>("100vh");

  useLayoutEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prev = {
      htmlOverflow: html.style.overflow,
      bodyOverflow: body.style.overflow,
      htmlOverscroll: html.style.overscrollBehavior,
      bodyOverscroll: body.style.overscrollBehavior,
    };

    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.overscrollBehavior = "none";

    return () => {
      html.style.overflow = prev.htmlOverflow;
      body.style.overflow = prev.bodyOverflow;
      html.style.overscrollBehavior = prev.htmlOverscroll;
      body.style.overscrollBehavior = prev.bodyOverscroll;
    };
  }, []);

  useLayoutEffect(() => {
    function measure() {
      const el = shellRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setShellHeight(`${Math.max(0, window.innerHeight - top)}px`);
    }
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  function handlePointerMove(e: PointerEvent<HTMLElement>) {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const rect = svgEl.getBoundingClientRect();
    const eyeCenterX = rect.left + rect.width * 0.5;
    const eyeCenterY = rect.top + rect.height * (64 / 120);

    const dx = e.clientX - eyeCenterX;
    const dy = e.clientY - eyeCenterY;
    const dist = Math.hypot(dx, dy) || 1;
    const maxOffset = 4.2;
    const pull = Math.min(maxOffset, dist / 28);

    setPupilOffset({
      x: (dx / dist) * pull,
      y: (dy / dist) * pull,
    });
  }

  function handlePointerLeave() {
    setPupilOffset({ x: 0, y: 0 });
  }

  return (
    <main
      ref={shellRef}
      className="fe-shell"
      style={{ "--shell-h": shellHeight } as CSSProperties}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <aside className="fe-stage">
        <div className="fe-glow" aria-hidden="true" />

        <div className="fe-stage-hero">
          <HeroVisual pupilOffset={pupilOffset} svgRef={svgRef} />
        </div>

        <div className="fe-stage-bottom">
          <Steps steps={steps} />

          {showLegal && (
            <nav className="fe-legal" aria-label="Правовая информация">
              <a href="#" onClick={(e) => e.preventDefault()}>
                Условия использования
              </a>
              <span aria-hidden="true">·</span>
              <a href="#" onClick={(e) => e.preventDefault()}>
                Политика конфиденциальности
              </a>
            </nav>
          )}
        </div>
      </aside>

      <section className="fe-right">
        <div className="fe-content fe-view-enter">{children}</div>

        <footer className="fe-footer">
          <BrandWordmark /> 2027. Все права защищены
        </footer>
      </section>
    </main>
  );
}