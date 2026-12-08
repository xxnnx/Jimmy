import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";

type ThemeMode = "dark" | "light";

type Props = {
  theme: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  snowEnabled: boolean;
  onToggleSnow: (enabled: boolean) => void;
};

export default function SettingsSection({
  theme,
  onChangeTheme,
  snowEnabled,
  onToggleSnow,
}: Props) {
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (!isPasswordModalOpen) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !saving) {
        setIsPasswordModalOpen(false);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isPasswordModalOpen, saving]);

  function openPasswordModal() {
    setError("");
    setSuccess("");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setIsPasswordModalOpen(true);
  }

  function closePasswordModal() {
    if (saving) return;
    setIsPasswordModalOpen(false);
  }

  async function handlePasswordSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError("Заполни все поля");
      return;
    }

    if (newPassword.length < 8) {
      setError("Новый пароль должен содержать минимум 8 символов");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Новые пароли не совпадают");
      return;
    }

    try {
      setSaving(true);
      await invoke("change_password", {
        currentPassword,
        newPassword,
      });

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setIsPasswordModalOpen(false);
      setSuccess("Пароль успешно изменён");
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fe-settings">
      <div className="fe-settings-stack">
        {/* Раздел 1: Оформление */}
        <div className="fe-settings-section">
          <h2 className="fe-settings-section-title">Оформление</h2>

          <section className="fe-settings-card">
            <div className="fe-setting-row">
              <div className="fe-setting-info">
                <span className="fe-setting-title">Тема приложения</span>
                <span className="fe-setting-desc">
                  Переключение между тёмным и светлым оформлением
                </span>
              </div>

              <div
                className="fe-theme-segmented"
                role="group"
                aria-label="Тема приложения"
              >
                <button
                  type="button"
                  className={`fe-seg-btn ${theme === "dark" ? "is-active" : ""}`}
                  onClick={() => onChangeTheme("dark")}
                  title="Тёмная тема"
                  aria-label="Тёмная тема"
                >
                  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path
                      d="M13.2 10.4A5.6 5.6 0 0 1 5.6 2.8a5.6 5.6 0 1 0 7.6 7.6Z"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                <button
                  type="button"
                  className={`fe-seg-btn ${theme === "light" ? "is-active" : ""}`}
                  onClick={() => onChangeTheme("light")}
                  title="Светлая тема"
                  aria-label="Светлая тема"
                >
                  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <circle
                      cx="8"
                      cy="8"
                      r="3"
                      stroke="currentColor"
                      strokeWidth="1.4"
                    />
                    <path
                      d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>
            </div>

            <div className="fe-setting-row">
              <div className="fe-setting-info">
                <span className="fe-setting-title">Выпадение снега</span>
                <span className="fe-setting-desc">
                  Анимация падающего снега на фоне приложения
                </span>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={snowEnabled}
                className={`fe-switch ${snowEnabled ? "is-on" : ""}`}
                onClick={() => onToggleSnow(!snowEnabled)}
                aria-label="Переключить выпадение снега"
              >
                <span className="fe-switch-thumb" />
              </button>
            </div>
          </section>
        </div>

        {/* Раздел 2: Безопасность */}
        <div className="fe-settings-section">
          <h2 className="fe-settings-section-title">Безопасность</h2>

          <section className="fe-settings-card">
            <div className="fe-setting-row">
              <div className="fe-setting-info">
                <span className="fe-setting-title">Пароль</span>
                {success ? (
                  <span className="fe-settings-success">{success}</span>
                ) : (
                  <span className="fe-setting-desc">
                    Изменение пароля от текущего аккаунта
                  </span>
                )}
              </div>

              <button
                type="button"
                className="fe-settings-action-btn"
                onClick={openPasswordModal}
              >
                Сменить пароль
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Модальное окно смены пароля */}
      {isPasswordModalOpen && (
        <div
          className="fe-modal-backdrop"
          onClick={closePasswordModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="fe-password-modal-title"
        >
          <div className="fe-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="fe-modal-top">
              <h3 id="fe-password-modal-title">Смена пароля</h3>
              <button
                type="button"
                className="fe-modal-close"
                onClick={closePasswordModal}
                aria-label="Закрыть окно"
              >
                ×
              </button>
            </div>

            <form className="fe-modal-form" onSubmit={handlePasswordSubmit}>
              <label className="fe-modal-field">
                <span>Текущий пароль</span>
                <input
                  type="password"
                  placeholder="Введите текущий пароль"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoComplete="current-password"
                  autoFocus
                />
              </label>

              <label className="fe-modal-field">
                <span>Новый пароль</span>
                <input
                  type="password"
                  placeholder="Минимум 8 символов"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </label>

              <label className="fe-modal-field">
                <span>Подтверждение пароля</span>
                <input
                  type="password"
                  placeholder="Повторите новый пароль"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </label>

              {error && <p className="fe-home-error">{error}</p>}

              <div className="fe-modal-actions">
                <button
                  type="button"
                  className="fe-modal-cancel"
                  onClick={closePasswordModal}
                  disabled={saving}
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="fe-modal-submit"
                  disabled={saving}
                >
                  {saving ? "Сохранение..." : "Сохранить"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}