import { useEffect, useState } from "react";
import "./CardChangeAura.css";

interface Props {
  active?: boolean;
}

export function CardChangeGlow({ active = true }: Props) {
  const [mounted, setMounted] = useState(active);

  useEffect(() => {
    if (active) setMounted(true);
  }, [active]);

  if (!mounted && !active) return null;

  return (
    <div
      className={`fe-glow${active ? "" : " is-leaving"}`}
      aria-hidden="true"
      onAnimationEnd={(e) => {
        if (!active && e.target === e.currentTarget && e.animationName === "fe-glow-out") {
          setMounted(false);
        }
      }}
    >
      <div className="fe-glow-blobs">
        <span className="fe-blob b1" />
        <span className="fe-blob b2" />
        <span className="fe-blob b3" />
        <span className="fe-blob b4" />
        <span className="fe-blob b5" />
      </div>
      <div className="fe-glow-matte" />
      <div className="fe-glow-sweep" />
    </div>
  );
}