import { useEffect, useRef } from "react";

type Snowflake = {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  speedX: number;
  phase: number;
  alpha: number;
};

type SnowOverlayProps = {
  enabled: boolean;
};

export function SnowOverlay({ enabled }: SnowOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let flakes: Snowflake[] = [];

    const createFlakes = (w: number, h: number): Snowflake[] => {
      const targetCount = Math.min(75, Math.max(24, Math.floor((w * h) / 18000)));
      return Array.from({ length: targetCount }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        radius: 1 + Math.random() * 1.9,
        speedY: 0.4 + Math.random() * 0.85,
        speedX: (Math.random() - 0.5) * 0.3,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.25 + Math.random() * 0.5,
      }));
    };

    const syncSize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (flakes.length === 0) {
        flakes = createFlakes(width, height);
      } else {
        for (const flake of flakes) {
          if (flake.x > width) flake.x = Math.random() * width;
          if (flake.y > height) flake.y = Math.random() * height;
        }
      }
    };

    syncSize();
    window.addEventListener("resize", syncSize, { passive: true });

    let lastTime = performance.now();

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);

      if (document.hidden) {
        lastTime = now;
        return;
      }

      const dt = Math.min((now - lastTime) / 16.6667, 2.5);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      const isLight =
        document.documentElement.getAttribute("data-theme") === "light";
      const rgb = isLight ? "130, 160, 200" : "255, 255, 255";

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.phase += 0.015 * dt;
        f.y += f.speedY * dt;
        f.x += (f.speedX + Math.sin(f.phase) * 0.22) * dt;

        if (f.y > height + 6) {
          f.y = -6;
          f.x = Math.random() * width;
        }
        if (f.x > width + 6) f.x = -6;
        if (f.x < -6) f.x = width + 6;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${f.alpha})`;
        ctx.fill();
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", syncSize);
    };
  }, [enabled]);

  if (!enabled) return null;

  return <canvas ref={canvasRef} className="fe-snow-canvas" aria-hidden="true" />;
}