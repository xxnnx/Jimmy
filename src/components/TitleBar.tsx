
import { getCurrentWindow } from "@tauri-apps/api/window";
import "./TitleBar.css";

const appWindow = getCurrentWindow();

export default function TitleBar() {
  return (
    <div
      className="titlebar"
      onMouseDown={(e) => {
        if (e.buttons === 1 && e.target === e.currentTarget) {
          appWindow.startDragging();
        }
      }}
    >
      <div
        className="titlebar-left"
        onMouseDown={(e) => {
          if (e.buttons === 1) {
            appWindow.startDragging();
          }
        }}
      >
        <span className="titlebar-logo">fairEye</span>
      </div>

      <div className="titlebar-controls">
        <button
          className="titlebar-button minimize"
          onClick={() => appWindow.minimize()}
          title="Свернуть"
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
          className="titlebar-button close"
          onClick={() => appWindow.close()}
          title="Закрыть"
        >
          ×
        </button>
      </div>
    </div>
  );
}
