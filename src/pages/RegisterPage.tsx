import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { AuthLayout } from "../components/auth/AuthLayout";
import { PasswordInput } from "../components/auth/PasswordInput";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleRegister(e?: FormEvent) {
    e?.preventDefault();
    if (loading) return;

    if (password !== confirm) {
      setError("Пароли не совпадают");
      return;
    }

    try {
      setError("");
      setLoading(true);
      await register(username, email, password);
      navigate("/login");
    } catch (err) {
      setError(String(err));
      setLoading(false);
    }
  }

  const steps = [
    { label: "Логин", done: username.trim().length > 2 },
    { label: "Почта", done: EMAIL_RE.test(email.trim()) },
    { label: "Пароль", done: password.length > 7 },
    { label: "Повтор пароля", done: confirm.length > 7 && confirm === password },
  ];

  return (
    <AuthLayout steps={steps} showLegal>
      <h1 className="fe-title">Создайте аккаунт</h1>
      <p className="fe-subtitle">
        Расскажите о себе, и Джимми откроет вам дверь
      </p>

      <form className="fe-form" onSubmit={handleRegister}>
        <input
          className="fe-input"
          placeholder="Логин"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />

        <input
          className="fe-input"
          type="email"
          placeholder="Почта"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <div className="fe-row">
          <PasswordInput
            placeholder="Пароль"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <PasswordInput
            placeholder="Повтор пароля"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>

        <button className="fe-btn fe-btn--primary" type="submit" disabled={loading}>
          {loading ? "Создаём..." : "Зарегистрироваться"}
        </button>
      </form>

      {error && <p className="fe-status">{error}</p>}

      <p className="fe-auth-switch">
        Уже есть аккаунт? <Link to="/login">Войти</Link>
      </p>
    </AuthLayout>
  );
}