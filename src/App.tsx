import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

import { useAuth } from "./context/AuthContext";
import { SnowOverlay } from "./components/SnowOverlay";

import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import HomePage from "./pages/HomePage";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import TitleBar from "./components/TitleBar";

import SplashScreen from "./components/SplashScreen";

import UpdateBanner from "./components/UpdateBanner";

export const SNOW_TOGGLE_EVENT = "fe:toggle-snow";

function App() {
  const { user, loading } = useAuth();
  const [snowEnabled, setSnowEnabled] = useState<boolean>(() => {
    return localStorage.getItem("fe-snow") === "true";
  });

  useEffect(() => {
    localStorage.setItem("fe-snow", String(snowEnabled));
  }, [snowEnabled]);

  useEffect(() => {
    const handleToggle = () => {
      setSnowEnabled((prev) => !prev);
    };
    window.addEventListener(SNOW_TOGGLE_EVENT, handleToggle);
    return () => window.removeEventListener(SNOW_TOGGLE_EVENT, handleToggle);
  }, []);

  return (
    <div className="app-shell">
      <TitleBar />
      <SnowOverlay enabled={snowEnabled} />
      <SplashScreen />

      {!loading && (
        <div className="app-content">
          <UpdateBanner />
          <Routes>
            <Route
              path="/login"
              element={user ? <Navigate to="/" replace /> : <LoginPage />}
            />

            <Route
              path="/register"
              element={user ? <Navigate to="/" replace /> : <RegisterPage />}
            />

            <Route element={<ProtectedRoute />}>
              <Route path="/" element={<HomePage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      )}
    </div>
  );
}

export default App;