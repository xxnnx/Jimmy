import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getName, getTauriVersion, getVersion } from "@tauri-apps/api/app";

type ThemeMode = "dark" | "light";
type SettingsCategory = "account" | "personalization" | "extras" | "about";

type Props = {
  theme: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  snowEnabled: boolean;
  onToggleSnow: (enabled: boolean) => void;
  username: string;
  productsCount: number;
  pinnedCount: number;
};

type AppMetrics = {
  memory_mb: number;
  cpu_percent: number;
  uptime_secs: number;
  db_size_bytes: number;
};
export default function SettingsSection({
  theme,
  onChangeTheme,
  snowEnabled,
  onToggleSnow,
  username,
  productsCount,
  pinnedCount,
}: Props) {
  const [selectedCategory, setSelectedCategory] =
    useState<SettingsCategory | null>(null);

  const [accountEmail, setAccountEmail] = useState("");
  const [accountUsername, setAccountUsername] = useState(username);

  // Модалка смены пароля
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");

  // Модалка смены почты
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [emailSuccess, setEmailSuccess] = useState("");

  const [appName, setAppName] = useState("fairEye");
  const [appVersion, setAppVersion] = useState("0.1.0");
  const [tauriVersion, setTauriVersion] = useState("2.x");
  const [copiedInfo, setCopiedInfo] = useState(false);

  const displayName = accountUsername || username || "Пользователь";
  const avatarLetter = displayName.trim().slice(0, 1).toUpperCase() || "?";

  const [appMetrics, setAppMetrics] = useState<AppMetrics | null>(null);
  const uptimeFmt = appMetrics ? formatUptime(appMetrics.uptime_secs) : null;
  const [peakCpu, setPeakCpu] = useState(0);

  const MAX_PRODUCTS = 30;
  const MAX_RAM_MB = 650;
  const MAX_CPU_PERCENT = 40;


  useEffect(() => {
    Promise.all([getName(), getVersion(), getTauriVersion()])
      .then(([name, version, tauriVer]) => {
        setAppName(name);
        setAppVersion(version);
        setTauriVersion(tauriVer);
      })
      .catch(() => {});
  }, []);

  async function handleCopySystemInfo() {
    const info = `${appName} v${appVersion} | Tauri v${tauriVersion} | ${navigator.platform}`;
    try {
      await navigator.clipboard.writeText(info);
      setCopiedInfo(true);
      setTimeout(() => setCopiedInfo(false), 2000);
    } catch {
    }
  }

  useEffect(() => {
    invoke<[string, string]>("get_account_info")
      .then(([name, email]) => {
        if (name) setAccountUsername(name);
        setAccountEmail(email);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (selectedCategory !== "about") return;

    let active = true;

    const fetchMetrics = () => {
      invoke<AppMetrics>("get_app_metrics")
        .then((data) => {
          if (active) setAppMetrics(data); setPeakCpu((prev) => Math.max(prev, data.cpu_percent));
        })
        .catch(() => {});
    };

    fetchMetrics();
    const timer = setInterval(fetchMetrics, 1000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [selectedCategory]);

  useEffect(() => {
    if (!isPasswordModalOpen && !isEmailModalOpen) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (isPasswordModalOpen && !savingPassword) {
        setIsPasswordModalOpen(false);
      }
      if (isEmailModalOpen && !savingEmail) {
        setIsEmailModalOpen(false);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isPasswordModalOpen, isEmailModalOpen, savingPassword, savingEmail]);

  function toggleCategory(cat: SettingsCategory) {
    setSelectedCategory((prev) => (prev === cat ? null : cat));
  }

  function openPasswordModal() {
    setPasswordError("");
    setPasswordSuccess("");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setIsPasswordModalOpen(true);
  }

  function formatUptime(totalSecs: number) {
    const days = Math.floor(totalSecs / 86400);
    const hours = Math.floor((totalSecs % 86400) / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;

    if (days > 0) return { num: `${days}д ${hours}ч`, unit: "" };
    if (hours > 0) {
      return { num: `${hours}ч ${String(mins).padStart(2, "0")}м`, unit: "" };
    }
    if (mins > 0) {
      return { num: `${mins}м ${String(secs).padStart(2, "0")}с`, unit: "" };
    }
    return { num: `${secs}`, unit: "сек" };
  }

  function CpuGaugeCard({
  cpuPercent,
  peakCpu,
}: {
  cpuPercent: number | null;
  peakCpu: number;
}) {
  const value = cpuPercent ?? 0;
  const ratio = Math.min(1, Math.max(0, value / MAX_CPU_PERCENT));

  // 0..30% (до 0.75 от 40%) -> зелёная зона, 30..40% -> красная зона справа
  const rawMainPct = Math.min(100, (ratio / 0.75) * 100);
  const mainFillPct = value > 0 ? Math.max(4, rawMainPct) : 0;
  const dangerFillPct =
    ratio > 0.75 ? Math.min(100, ((ratio - 0.75) / 0.25) * 100) : 0;

  const statusText =
    cpuPercent === null
      ? "Замер..."
      : value >= 30
        ? "Высокая нагрузка"
        : value >= 8
          ? "Активная работа"
          : "В покое";

  return (
    <div
      className="fe-cpu-card"
      title={`Текущая нагрузка ЦП: ${cpuPercent !== null ? value.toFixed(1) : "—"}% (порог ${MAX_CPU_PERCENT}%)`}
    >
      <div className="fe-ram-top">
        <span className="fe-ram-badge">НАГРУЗКА ЦП</span>
      </div>

      <div className="fe-cpu-middle">
        <div className="fe-ram-value-row">
          <span className="fe-ram-value">
            {cpuPercent !== null ? value.toFixed(1) : "—"}
          </span>
          <span className="fe-ram-unit">%</span>
          <span className="fe-ram-max">/ {MAX_CPU_PERCENT}</span>
        </div>

        <p className="fe-cpu-sub">
          {statusText} · Пик {peakCpu.toFixed(1)}%
        </p>
      </div>

      <div className="fe-cpu-bars" aria-hidden="true">
        <div className="fe-cpu-track-main">
          <div
            className="fe-cpu-fill-main"
            style={{ width: `${mainFillPct.toFixed(1)}%` }}
          />
        </div>

        <div className="fe-cpu-track-danger">
          <div
            className="fe-cpu-fill-danger"
            style={{ width: `${dangerFillPct.toFixed(1)}%` }}
          />
        </div>
      </div>
    </div>
  );
}

  function RamGaugeCard({ memoryMb }: { memoryMb: number | null }) {
    const value = memoryMb ?? 0;
    const ratio = Math.min(1, Math.max(0, value / MAX_RAM_MB));

    // Дуга от -130° (левый край) до -50° (правый край) в viewBox 200x100
    const cx = 100;
    const cy = 155;
    const r = 128;
    const angleDeg = -130 + ratio * 80;
    const angleRad = (angleDeg * Math.PI) / 180;
    const dotX = cx + r * Math.cos(angleRad);
    const dotY = cy + r * Math.sin(angleRad);

    const tier =
      value >= 550
        ? { label: "Высокая", color: "#e11d48", bg: "rgba(225, 29, 72, 0.16)" }
        : value >= 400
          ? { label: "Средняя", color: "#f59e0b", bg: "rgba(245, 158, 11, 0.16)" }
          : { label: "Норма", color: "#34d399", bg: "rgba(52, 211, 153, 0.14)" };

    return (
      <div
        className="fe-ram-card"
        title={`Используется ${memoryMb !== null ? Math.round(value) : "—"} из ${MAX_RAM_MB} МБ`}
      >
        <div className="fe-ram-top">
          <span className="fe-ram-badge">ПАМЯТЬ (RAM)</span>
        </div>

        <div className="fe-ram-value-row">
          <span className="fe-ram-value">
            {memoryMb !== null ? Math.round(value) : "—"}
          </span>
          <span className="fe-ram-unit">МБ</span>
          <span className="fe-ram-max">/ {MAX_RAM_MB}</span>
        </div>

        <div className="fe-ram-arc-wrap">
          <svg viewBox="0 0 200 92" className="fe-ram-svg" aria-hidden="true">
            <defs>
              <linearGradient id="feRamStrokeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={tier.color} stopOpacity="0.08" />
                <stop offset="22%" stopColor={tier.color} stopOpacity="0.85" />
                <stop offset="50%" stopColor="#ffffff" stopOpacity="0.95" />
                <stop offset="78%" stopColor={tier.color} stopOpacity="0.85" />
                <stop offset="100%" stopColor={tier.color} stopOpacity="0.08" />
              </linearGradient>

              <radialGradient id="feRamGlowGrad" cx="50%" cy="22%" r="65%">
                <stop offset="0%" stopColor={tier.color} stopOpacity="0.34" />
                <stop offset="65%" stopColor={tier.color} stopOpacity="0.1" />
                <stop offset="100%" stopColor={tier.color} stopOpacity="0" />
              </radialGradient>
            </defs>

            <path
              d="M 17.7 56.9 A 128 128 0 0 1 182.3 56.9 L 182.3 90 L 17.7 90 Z"
              fill="url(#feRamGlowGrad)"
            />

            <path
              d="M 17.7 56.9 A 128 128 0 0 1 182.3 56.9"
              fill="none"
              stroke="url(#feRamStrokeGrad)"
              strokeWidth="3.2"
              strokeLinecap="round"
            />

            <g
              className="fe-ram-dot-group"
              style={{ transform: `translate(${dotX.toFixed(2)}px, ${dotY.toFixed(2)}px)` }}
            >
              <circle cx="0" cy="0" r="10.5" className="fe-ram-dot-halo" />
              <circle cx="0" cy="0" r="4.6" className="fe-ram-dot-core" />
            </g>
          </svg>
        </div>

        <div className="fe-ram-bottom">
          <span
            className="fe-ram-status-pill"
            style={{ color: tier.color, background: tier.bg }}
          >
            <span className="fe-ram-status-dot" style={{ background: tier.color }} />
            {memoryMb !== null ? tier.label : "Замер..."}
          </span>
        </div>
      </div>
    );
  }

  function closePasswordModal() {
    if (savingPassword) return;
    setIsPasswordModalOpen(false);
  }

  function openEmailModal() {
    setEmailError("");
    setEmailSuccess("");
    setNewEmail("");
    setEmailPassword("");
    setIsEmailModalOpen(true);
  }

  function closeEmailModal() {
    if (savingEmail) return;
    setIsEmailModalOpen(false);
  }

  async function handlePasswordSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPasswordError("");
    setPasswordSuccess("");

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError("Заполни все поля");
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError("Новый пароль должен содержать минимум 8 символов");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("Новые пароли не совпадают");
      return;
    }

    try {
      setSavingPassword(true);
      await invoke("change_password", {
        currentPassword,
        newPassword,
      });

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setIsPasswordModalOpen(false);
      setPasswordSuccess("Пароль успешно изменён");
    } catch (err) {
      setPasswordError(String(err));
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleEmailSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setEmailError("");
    setEmailSuccess("");

    if (!newEmail.trim() || !emailPassword) {
      setEmailError("Заполни все поля");
      return;
    }

    try {
      setSavingEmail(true);
      const updatedEmail = await invoke<string>("change_email", {
        newEmail: newEmail.trim(),
        currentPassword: emailPassword,
      });

      setAccountEmail(updatedEmail);
      setNewEmail("");
      setEmailPassword("");
      setIsEmailModalOpen(false);
      setEmailSuccess("Почта успешно обновлена");
    } catch (err) {
      setEmailError(String(err));
    } finally {
      setSavingEmail(false);
    }
  }

  return (
    <div className="fe-settings">
      <div className="fe-settings-layout">
        {/* Левая панель категорий (в стиле Tasks с референса) */}
        {/* Левая колонка квадратных карточек категорий (в стиле Coonect/Apps с референса) */}
        <aside className="fe-settings-cat-col" aria-label="Категории настроек">
          <button
            type="button"
            className={`fe-cat-square ${
              selectedCategory === "account" ? "is-selected" : ""
            }`}
            onClick={() => toggleCategory("account")}
          >
            <div className="fe-cat-square-top">
              <div className="fe-cat-square-titles">
                <span className="fe-cat-square-title">Аккаунт</span>
                <span className="fe-cat-square-sub">Данные входа</span>
              </div>
              <span className="fe-cat-square-plus" aria-hidden="true">
                +
              </span>
            </div>

            <div className="fe-cat-tiles">
              <span className="fe-cat-tile" title="Почта">
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <rect
                    x="2"
                    y="3.5"
                    width="12"
                    height="9"
                    rx="2"
                    stroke="currentColor"
                    strokeWidth="1.35"
                  />
                  <path
                    d="m2.8 4.5 5.2 4 5.2-4"
                    stroke="currentColor"
                    strokeWidth="1.35"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>

              <span className="fe-cat-tile" title="Пароль">
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <rect
                    x="3"
                    y="7"
                    width="10"
                    height="6.5"
                    rx="2"
                    stroke="currentColor"
                    strokeWidth="1.35"
                  />
                  <path
                    d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"
                    stroke="currentColor"
                    strokeWidth="1.35"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </div>
          </button>

          <button
            type="button"
            className={`fe-cat-square ${
              selectedCategory === "personalization" ? "is-selected" : ""
            }`}
            onClick={() => toggleCategory("personalization")}
          >
            <div className="fe-cat-square-top">
              <div className="fe-cat-square-titles">
                <span className="fe-cat-square-title">Персонализация</span>
                <span className="fe-cat-square-sub">Вид и эффекты</span>
              </div>
              <span className="fe-cat-square-plus" aria-hidden="true">
                +
              </span>
            </div>

            <div className="fe-cat-tiles">
              <span className="fe-cat-tile" title="Тема приложения">
                {theme === "dark" ? (
                  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path
                      d="M13.2 10.4A5.6 5.6 0 0 1 5.6 2.8a5.6 5.6 0 1 0 7.6 7.6Z"
                      stroke="currentColor"
                      strokeWidth="1.35"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : (
                  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <circle
                      cx="8"
                      cy="8"
                      r="3"
                      stroke="currentColor"
                      strokeWidth="1.35"
                    />
                    <path
                      d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1"
                      stroke="currentColor"
                      strokeWidth="1.35"
                      strokeLinecap="round"
                    />
                  </svg>
                )}
              </span>

              <span
                className={`fe-cat-tile ${snowEnabled ? "is-active-tile" : ""}`}
                title="Снег"
              >
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M8 1.8v12.4M2.6 4.9l10.8 6.2M13.4 4.9 2.6 11.1M6.4 3 8 4.4 9.6 3M6.4 13 8 11.6 9.6 13"
                    stroke="currentColor"
                    strokeWidth="1.25"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </div>
          </button>

          <button
            type="button"
            className={`fe-cat-square ${
              selectedCategory === "extras" ? "is-selected" : ""
            }`}
            onClick={() => toggleCategory("extras")}
          >
            <div className="fe-cat-square-top">
              <div className="fe-cat-square-titles">
                <span className="fe-cat-square-title">Доп. возможности</span>
                <span className="fe-cat-square-sub">Модули</span>
              </div>
              <span className="fe-cat-square-plus" aria-hidden="true">
                +
              </span>
            </div>

            <div className="fe-cat-tiles">
              <span className="fe-cat-tile" title="Уведомления">
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M4.2 6.6a3.8 3.8 0 0 1 7.6 0c0 2.5.9 3.6 1.4 4.2H2.8c.5-.6 1.4-1.7 1.4-4.2ZM6.6 12.6a1.5 1.5 0 0 0 2.8 0"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </div>
          </button>

          <button
            type="button"
            className={`fe-cat-square ${
              selectedCategory === "about" ? "is-selected" : ""
            }`}
            onClick={() => toggleCategory("about")}
          >
            <div className="fe-cat-square-top">
              <div className="fe-cat-square-titles">
                <span className="fe-cat-square-title">О приложении</span>
                <span className="fe-cat-square-sub">Версия и инфо</span>
              </div>
              <span className="fe-cat-square-plus" aria-hidden="true">
                +
              </span>
            </div>

            <div className="fe-cat-tiles">
              <span className="fe-cat-tile" title="Версия программы">
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <circle
                    cx="8"
                    cy="8"
                    r="5.8"
                    stroke="currentColor"
                    strokeWidth="1.3"
                  />
                  <path
                    d="M8 7.2v3.6M8 5.1h.01"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </span>

              <span className="fe-cat-tile" title="Стек и хранилище">
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M5.5 5 2.5 8l3 3M10.5 5l3 3-3 3M9 3.5l-2 9"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </div>
          </button>
        </aside>

        {/* Правая панель выбранной категории */}
        <section className="fe-settings-detail-card">
          {selectedCategory === null && (
            <div className="fe-settings-empty-state">
              <span className="fe-settings-empty-title">Пока тут пусто</span>
              <span className="fe-settings-empty-sub">
                Выберите категорию слева, чтобы открыть параметры
              </span>
            </div>
          )}

          {selectedCategory === "account" && (
            <div className="fe-settings-pane fe-home-enter">
              <h3 className="fe-settings-pane-title">Аккаунт</h3>

              <div className="fe-account-overview">
                <div className="fe-account-identity">
                  <div className="fe-account-avatar" aria-hidden="true">
                    {avatarLetter}
                  </div>
                  <span className="fe-account-username" title={displayName}>
                    {displayName}
                  </span>
                </div>

                <div className="fe-account-stats">
                  <div className="fe-account-stat">
                    <span className="fe-account-stat-label">
                      Отслеживается товаров
                    </span>
                    <div className="fe-account-stat-val">
                      <span>{productsCount}</span>
                      <span className="fe-account-stat-max">/ {MAX_PRODUCTS}</span>
                    </div>
                  </div>

                  <div className="fe-account-stat">
                    <span className="fe-account-stat-label">Закреплено</span>
                    <div className="fe-account-stat-val">
                      <span>{pinnedCount}</span>
                      <span className="fe-account-stat-max">/ 3</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="fe-setting-row">
                <div className="fe-setting-info">
                  <span className="fe-setting-title">Почта</span>
                  {emailSuccess ? (
                    <span className="fe-settings-success">{emailSuccess}</span>
                  ) : (
                    <span className="fe-setting-desc">
                      {accountEmail
                        ? `Текущая: ${accountEmail}`
                        : "Изменение электронной почты"}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  className="fe-settings-action-btn"
                  onClick={openEmailModal}
                >
                  Сменить почту
                </button>
              </div>

              <div className="fe-setting-row">
                <div className="fe-setting-info">
                  <span className="fe-setting-title">Пароль</span>
                  {passwordSuccess ? (
                    <span className="fe-settings-success">{passwordSuccess}</span>
                  ) : (
                    <span className="fe-setting-desc">
                      Сменить пароль у аккаунта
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
            </div>
          )}

          {selectedCategory === "personalization" && (
            <div className="fe-settings-pane fe-home-enter">
              <h3 className="fe-settings-pane-title">Персонализация</h3>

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
            </div>
          )}

          {selectedCategory === "extras" && (
            <div className="fe-settings-pane fe-home-enter">
              <h3 className="fe-settings-pane-title">Доп. возможности</h3>

              <div className="fe-setting-row">
                <div className="fe-setting-info">
                  <span className="fe-setting-title">
                    Уведомления о снижении цены
                  </span>
                  <span className="fe-setting-desc">
                    Системные пуши и оповещения при достижении целевой цены
                  </span>
                </div>

                <span className="fe-settings-soon-pill">Скоро</span>
              </div>
            </div>
          )}

          {selectedCategory === "about" && (
            <div className="fe-settings-pane fe-home-enter">
              <div className="fe-about-hero">
                <div className="fe-about-brand">
                  <h3 className="fe-settings-pane-title">{appName}</h3>
                  <span className="fe-about-version-pill">v{appVersion}</span>
                </div>

                <button
                  type="button"
                  className="fe-settings-action-btn"
                  onClick={handleCopySystemInfo}
                >
                  {copiedInfo ? "Скопировано ✓" : "Скопировать инфо"}
                </button>
              </div>

              <div className="fe-setting-row">
                <div className="fe-setting-info">
                  <span className="fe-setting-title">Движок и база</span>
                  <span className="fe-setting-desc">
                    Tauri v{tauriVersion} · React + Rust · Локальная SQLite
                  </span>
                </div>
              </div>

              <div className="fe-setting-row">
                <div className="fe-setting-info">
                  <span className="fe-setting-title">Параметры трекера</span>
                  <span className="fe-setting-desc">
                    Автопроверка раз в 1 час · Лимит 30 товаров · До 3 закрепов
                  </span>
                </div>
              </div>

              <div className="fe-setting-row">
                <div className="fe-setting-info">
                  <span className="fe-setting-title">Площадки</span>
                  <span className="fe-setting-desc">
                    Активен Wildberries, Ozon · В планах Л’Этуаль и другие площадки
                  </span>
                </div>
              </div>
              <div className="fe-about-metrics">
                <RamGaugeCard
                  memoryMb={appMetrics ? appMetrics.memory_mb : null}
                />

                <div className="fe-about-metric-box">
                  <CpuGaugeCard
                    cpuPercent={appMetrics ? appMetrics.cpu_percent : null}
                    peakCpu={peakCpu}
                  />
                </div>
                <div className="fe-about-metric-box">
                  <span className="fe-about-metric-label">Время работы</span>
                  <div className="fe-about-metric-val">
                    <span>{uptimeFmt ? uptimeFmt.num : "—"}</span>
                    {uptimeFmt?.unit && (
                      <span className="fe-about-metric-unit">{uptimeFmt.unit}</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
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

              {passwordError && <p className="fe-home-error">{passwordError}</p>}

              <div className="fe-modal-actions">
                <button
                  type="button"
                  className="fe-modal-cancel"
                  onClick={closePasswordModal}
                  disabled={savingPassword}
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="fe-modal-submit"
                  disabled={savingPassword}
                >
                  {savingPassword ? "Сохранение..." : "Сохранить"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Модальное окно смены почты */}
      {isEmailModalOpen && (
        <div
          className="fe-modal-backdrop"
          onClick={closeEmailModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="fe-email-modal-title"
        >
          <div className="fe-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="fe-modal-top">
              <h3 id="fe-email-modal-title">Смена почты</h3>
              <button
                type="button"
                className="fe-modal-close"
                onClick={closeEmailModal}
                aria-label="Закрыть окно"
              >
                ×
              </button>
            </div>

            <form className="fe-modal-form" onSubmit={handleEmailSubmit}>
              <label className="fe-modal-field">
                <span>Новая почта</span>
                <input
                  type="email"
                  placeholder="name@example.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  autoComplete="email"
                  autoFocus
                />
              </label>

              <label className="fe-modal-field">
                <span>Текущий пароль (для подтверждения)</span>
                <input
                  type="password"
                  placeholder="Введите текущий пароль"
                  value={emailPassword}
                  onChange={(e) => setEmailPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </label>

              {emailError && <p className="fe-home-error">{emailError}</p>}

              <div className="fe-modal-actions">
                <button
                  type="button"
                  className="fe-modal-cancel"
                  onClick={closeEmailModal}
                  disabled={savingEmail}
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="fe-modal-submit"
                  disabled={savingEmail}
                >
                  {savingEmail ? "Сохранение..." : "Сохранить"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}