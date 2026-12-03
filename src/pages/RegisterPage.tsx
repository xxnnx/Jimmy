
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { AuthLayout } from "../components/auth/AuthLayout";
import "./RegisterPage.css";

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function handleRegister() {
    try {
      setError("");

      await register(username, email, password);

      navigate("/login");
    } catch (error) {
      setError(String(error));
    }
  }

  return (
    <AuthLayout>
      <div className="register-page">
        <div className="fe-brand">
          <h1 className="fe-lead">
            Создайте свой аккаунт в{" "}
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
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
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
            onClick={handleRegister}
          >
            Зарегистрироваться
          </button>

          <div className="fe-switch-row">
            <span className="fe-switch-hint">Уже есть аккаунт?</span>

            <Link className="fe-glass-pill" to="/login">
              Войти
            </Link>
          </div>
        </div>
      </div>
        {error && <p className="fe-status">{error}</p>}
    </AuthLayout>
  );
}
