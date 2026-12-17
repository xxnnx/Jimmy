import { useEffect, useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import "./UpdateBanner.css";

export default function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [updating, setUpdating] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let pending: Update | null = null;

    check()
      .then((res) => {
        if (active && res) {
          pending = res;
          setUpdate(res);
        } else {
          res?.close();
        }
      })
      .catch(() => {
        // В dev-режиме, без сети или до первого релиза молча игнорируем
      });

    return () => {
      active = false;
      pending?.close();
    };
  }, []);

  async function handleInstall() {
    if (!update || updating) return;
    setError("");

    try {
      setUpdating(true);
      let downloaded = 0;
      let total = 0;

      await update.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
          setProgress(0);
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          if (total > 0) {
            setProgress(Math.min(100, Math.round((downloaded / total) * 100)));
          }
        } else if (event.event === "Finished") {
          setProgress(100);
        }
      });

      await relaunch();
    } catch (err) {
      setError(String(err));
      setUpdating(false);
    }
  }

  function handleDismiss() {
    if (updating) return;
    update?.close();
    setUpdate(null);
  }

  if (!update) return null;

  return (
    <div className="fe-update-toast" role="status" aria-live="polite">
      <div className="fe-update-top">
        <div className="fe-update-badge-wrap">
          <span className="fe-update-dot" aria-hidden="true" />
          <span className="fe-update-title">
            Доступна <strong>v{update.version}</strong>
          </span>
        </div>

        {!updating && (
          <button
            type="button"
            className="fe-update-close"
            onClick={handleDismiss}
            title="Напомнить позже"
            aria-label="Скрыть уведомление"
          >
            ×
          </button>
        )}
      </div>

      {error && <p className="fe-update-error">{error}</p>}

      <button
        type="button"
        className="fe-update-btn"
        onClick={handleInstall}
        disabled={updating}
      >
        {updating
          ? progress !== null
            ? `Загрузка ${progress}%...`
            : "Установка..."
          : "Обновить и перезапустить"}
      </button>

      {updating && progress !== null && (
        <div className="fe-update-bar">
          <div
            className="fe-update-bar-fill"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}
    </div>
  );
}