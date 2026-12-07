import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import { clearSession, getSession, LOGGED_OUT_EVENT, saveSession, SESSION_STORAGE_KEY } from "../api/session";

/**
 * Who is logged in. The session itself lives in api/session.js (localStorage) so the API client can read the token
 * without React; this context mirrors it for the UI and returns to the login page when it ends — on Logout, on a 401,
 * when the token's time is up, or when another browser tab logs out.
 */
const Ctx = createContext(null);

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside <AuthProvider>");
  return v;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(getSession);
  const [notice, setNotice] = useState(null);   // why the last session ended, shown on the login page

  useEffect(() => {
    const onLoggedOut = (e) => {
      setSession(null);
      if (e.detail?.reason === "expired") setNotice("Your session has expired. Please sign in again.");
    };
    const onStorage = (e) => { if (e.key === SESSION_STORAGE_KEY) setSession(getSession()); };
    window.addEventListener(LOGGED_OUT_EVENT, onLoggedOut);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(LOGGED_OUT_EVENT, onLoggedOut);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // Log out when the token expires, even if no request happens to notice.
  useEffect(() => {
    if (!session?.expiresAt) return undefined;
    const ms = Date.parse(session.expiresAt) - Date.now();
    const t = setTimeout(() => clearSession("expired"), Math.max(0, Math.min(ms, 2 ** 31 - 1)));
    return () => clearTimeout(t);
  }, [session]);

  const login = useCallback(async (username, password) => {
    const s = await api.login(username, password);
    saveSession(s);
    setNotice(null);
    setSession(s);
  }, []);

  const logout = useCallback(() => { setNotice(null); clearSession("logout"); }, []);

  const value = useMemo(() => ({
    session,
    user: session ? { username: session.username, role: session.role } : null,
    isAdmin: session?.role === "ADMIN",
    notice,
    login,
    logout,
  }), [session, notice, login, logout]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
