import { useEffect, useState } from "react";
import type { MouseEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { useAuth } from "../context/AuthContext";
import { AuthLayout } from "../components/auth/AuthLayout";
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
  const [lastAccount, setLastAccount] = useState<SavedAccount | null>(null);
  const [quickLoading, setQuickLoading] = useState(false);

  useEffect(() => {
    invoke<SavedAccount | null>("get_last_account")
      .then(setLastAccount)
      .catch(() => {});
  }, []);

  async function handleLogin() {
    try {
      setError("");
      await login(username, password);
      navigate("/");
    } catch (err) {
      setError(String(err));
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

  return (
    <AuthLayout>
      <div className="fe-brand">
        <h1 className="fe-lead"> </h1>
      </div>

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

      <div className="fe-form">
        <input
          className="fe-input"
          placeholder="Логин"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />

        <input
          className="fe-input"
          type="password"
          placeholder="Пароль"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        <button className="fe-btn fe-btn--primary" onClick={handleLogin}>
          Войти
        </button>

        <Link className="fe-link" to="/register">
          Создать аккаунт
        </Link>
      </div>

      {error && <p className="fe-status">{error}</p>}
    </AuthLayout>
  );
}