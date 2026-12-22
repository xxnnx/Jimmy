import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import "./TitleBar.css";

export type TitlebarStyle = "island" | "classic";
export const TITLEBAR_CHANGE_EVENT = "fe:titlebar-change";

const appWindow = getCurrentWindow();

function readInitialTitlebar(): TitlebarStyle {
  return localStorage.getItem("fe-titlebar") === "classic"
    ? "classic"
    : "island";
}

export default function TitleBar() {
  const [style, setStyle] = useState<TitlebarStyle>(readInitialTitlebar);

  useEffect(() => {
    document.documentElement.dataset.titlebar = style;
  }, [style]);

  useEffect(() => {
    const onStyleChange = (e: Event) => {
      const next = (e as CustomEvent<TitlebarStyle>).detail;
      if (next === "island" || next === "classic") {
        setStyle(next);
      } else {
        setStyle(readInitialTitlebar());
      }
    };

    window.addEventListener(TITLEBAR_CHANGE_EVENT, onStyleChange);
    return () =>
      window.removeEventListener(TITLEBAR_CHANGE_EVENT, onStyleChange);
  }, []);

  function handleMouseDown(e: React.MouseEvent<HTMLDivElement>) {
    if (e.buttons === 1 && !(e.target as HTMLElement).closest("button")) {
      appWindow.startDragging();
    }
  }

  function handleDoubleClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!(e.target as HTMLElement).closest("button")) {
      appWindow.toggleMaximize();
    }
  }

  if (style === "classic") {
    return (
      <div
        className="titlebar is-classic"
        onMouseDown={handleMouseDown}
        onDoubleClick={handleDoubleClick}
      >
        <div className="titlebar-left">
          <span className="titlebar-logo">Джимми</span>
        </div>

        <div className="titlebar-controls">
          <button
            type="button"
            className="titlebar-button minimize"
            onClick={() => appWindow.minimize()}
            title="Свернуть"
            aria-label="Свернуть"
          >
            −
          </button>

          <button
            type="button"
            className="titlebar-button maximize"
            onClick={() => appWindow.toggleMaximize()}
            title="Развернуть"
            aria-label="Развернуть"
          >
            <svg
              viewBox="0 0 12 12"
              className="titlebar-icon"
              fill="none"
              aria-hidden="true"
            >
              <rect
                x="2"
                y="2"
                width="8"
                height="8"
                rx="1.2"
                stroke="currentColor"
                strokeWidth="1.25"
              />
            </svg>
          </button>

          <button
            type="button"
            className="titlebar-button close"
            onClick={() => appWindow.close()}
            title="Закрыть"
            aria-label="Закрыть"
          >
            ×
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="titlebar"
      onMouseDown={handleMouseDown}
      onDoubleClick={handleDoubleClick}
    >
      <div className="titlebar-drag-zone" aria-hidden="true" />

      <div className="titlebar-island">
        <div className="titlebar-controls">
          <button
            type="button"
            className="titlebar-button minimize"
            onClick={() => appWindow.minimize()}
            title="Свернуть"
            aria-label="Свернуть"
          >
            −
          </button>

          <button
            type="button"
            className="titlebar-button maximize"
            onClick={() => appWindow.toggleMaximize()}
            title="Развернуть"
            aria-label="Развернуть"
          >
            <svg
              viewBox="0 0 12 12"
              className="titlebar-icon"
              fill="none"
              aria-hidden="true"
            >
              <rect
                x="1.8"
                y="1.8"
                width="8.4"
                height="8.4"
                rx="1.4"
                stroke="currentColor"
                strokeWidth="1.3"
              />
            </svg>
          </button>

          <button
            type="button"
            className="titlebar-button close"
            onClick={() => appWindow.close()}
            title="Закрыть"
            aria-label="Закрыть"
          >
            ×
          </button>
        </div>
      </div>
    </div>
  );
}