import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import splashImg from "../assets/jimmy.png";
import "./SplashScreen.css";

export default function SplashScreen() {
  const { loading } = useAuth();
  const [minDelayDone, setMinDelayDone] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [done, setDone] = useState(false);

  const isLight = localStorage.getItem("fe-theme") === "light";

  useEffect(() => {
    const t = setTimeout(() => setMinDelayDone(true), 1200);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!loading && minDelayDone && !leaving) {
      setLeaving(true);
    }
  }, [loading, minDelayDone, leaving]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setDone(true), 680);
    return () => clearTimeout(t);
  }, [leaving]);

  if (done) return null;

  return (
    <div
      className={`fe-splash ${isLight ? "is-light" : ""} ${
        leaving ? "is-leaving" : ""
      }`}
      aria-hidden="true"
    >
      <div className="fe-splash-stage">
        <img src={splashImg} alt="fairEye" className="fe-splash-img" />
      </div>
    </div>
  );
}