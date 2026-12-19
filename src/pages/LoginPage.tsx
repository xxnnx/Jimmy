import { useEffect, useState } from "react";
import type { MouseEvent, FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { useAuth } from "../context/AuthContext";
import { AuthLayout } from "../components/auth/AuthLayout";
import { PasswordInput } from "../components/auth/PasswordInput";
import "./LoginPage.css";

type SavedAccount = {
  id: number;
  username: string;
  email: string;
};

export default function LoginPage() {
  const { login, quickLogin } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [lastAccount, setLastAccount] = useState<SavedAccount | null>(null);
  const [quickLoading, setQuickLoading] = useState(false);

  useEffect(() => {
    invoke<SavedAccount | null>("get_last_account")
      .then(setLastAccount)
      .catch(() => {});
  }, []);

  async function handleLogin(e?: FormEvent) {
    e?.preventDefault();
    if (loading) return;
    try {
      setError("");
      setLoading(true);
      await login(username, password);
      navigate("/");
    } catch (err) {
      setError(String(err));
      setLoading(false);
    }
  }

  async function handleQuickLogin() {
    if (!lastAccount || quickLoading) return;
    try {
      setError("");
      setQuickLoading(true);
      await quickLogin(lastAccount.id);
      navigate("/");
    } catch (err) {
      setError(String(err));
    } finally {
      setQuickLoading(false);
    }
  }

  async function handleForgetAccount(e: MouseEvent<HTMLButtonElement>) {
    e.stopPropagation();
    if (!lastAccount) return;
    await invoke("forget_last_account", { userId: lastAccount.id }).catch(() => {});
    setLastAccount(null);
  }

  const loginDone = username.trim().length > 2;
  const passwordDone = password.length > 7;

  const steps = [
    { label: "Логин", done: loginDone },
    { label: "Пароль", done: passwordDone },
    { label: "Вход", done: loading },
  ];

  return (
    <AuthLayout steps={steps}>
      <h1 className="fe-title">Войдите в аккаунт</h1>
      <p className="fe-subtitle">
        Введите нужные слова, чтобы попасть в гости к Джимми
      </p>

      {lastAccount && (
        <div className="fe-quick-wrap">
          <span className="fe-quick-caption">Последняя сессия</span>

          <div
            className="fe-quick-card"
            role="button"
            tabIndex={0}
            onClick={handleQuickLogin}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleQuickLogin();
              }
            }}
          >
            <div className="fe-quick-avatar">
              {lastAccount.username.slice(0, 1).toUpperCase()}
            </div>

            <div className="fe-quick-meta">
              <span className="fe-quick-name">{lastAccount.username}</span>
              <span className="fe-quick-sub">
                {quickLoading ? "Входим..." : "Нажмите, чтобы войти"}
              </span>
            </div>

            <button
              type="button"
              className="fe-quick-forget"
              onClick={handleForgetAccount}
              title="Убрать с экрана входа"
              aria-label="Убрать с экрана входа"
            >
              ×
            </button>
          </div>
        </div>
      )}

      <form className="fe-form" onSubmit={handleLogin}>
        <input
          className="fe-input"
          placeholder="Логин"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />

        <PasswordInput
          placeholder="Пароль"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        <button className="fe-btn fe-btn--primary" type="submit" disabled={loading}>
          {loading ? "Входим..." : "Вход"}
        </button>
      </form>

      {error && <p className="fe-status">{error}</p>}

      <p className="fe-auth-switch">
        Ещё нет аккаунта? <Link to="/register">Создай его!</Link>
      </p>
    </AuthLayout>
  );
}