
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { invoke } from "@tauri-apps/api/core";

type User = {
  id: number;
  username: string;
};

type AuthContextType = {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  updateUsername: (username: string) => void;
  quickLogin: (userId: number) => Promise<void>;
  register: (
    username: string,
    email: string,
    password: string
  ) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function checkSession() {
      try {
        const result = await invoke<[number, string] | null>(
          "get_current_user"
        );

        if (result) {
          setUser({ id: result[0], username: result[1] });
        }
      } catch (error) {
        console.error("Session error:", error);
      } finally {
        setLoading(false);
      }
    }

    checkSession();
  }, []);

  async function login(username: string, password: string) {
    const id = await invoke<number>("login", { username, password });
    setUser({ id, username });
  }

  function updateUsername(username: string) {
    setUser((prev) => (prev ? { ...prev, username } : prev));
  }

  async function quickLogin(userId: number) {
    const [id, username] = await invoke<[number, string]>("quick_login", {
      userId,
    });
    setUser({ id, username });
  }

  async function register(
    username: string,
    email: string,
    password: string
  ) {
    await invoke<string>("register", { username, email, password });
  }

  async function logout() {
    try {
      await invoke("logout");
    } finally {
      setUser(null);
      // localStorage.setItem("fe-theme", "dark");
      // document.documentElement.setAttribute("data-theme", "dark");
    }
  }

  return (
    <AuthContext.Provider
      value={{ user, loading, login, quickLogin, updateUsername, register, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}
