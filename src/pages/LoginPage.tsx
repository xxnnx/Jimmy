
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { AuthLayout } from "../components/auth/AuthLayout";
import "./LoginPage.css";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function handleLogin() {
    try {
      setError("");
      await login(username, password);
      navigate("/");
    } catch (error) {
      setError(String(error));
    }
  }

  return (
    <AuthLayout>
      <div className="fe-brand">
        <h1 className="fe-lead">
          Добро пожаловать в{" "}
          <span className="fe-script fe-lead-brand">
            fair<span className="fe-script-eye">Eye</span>
          </span>
        </h1>
      </div>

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

        <button
          className="fe-btn fe-btn--primary"
          onClick={handleLogin}
        >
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
