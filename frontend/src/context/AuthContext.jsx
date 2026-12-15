/**
 * Authentication + role state for the SPA.
 *
 * The session (token + role + driverId) is persisted in localStorage so a
 * page refresh during a pitch does not log the presenter out. The token is
 * re-validated against /auth/me on boot.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, getSession, setSession } from "../lib/api.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSessionState] = useState(() => getSession());
  const [booting, setBooting] = useState(true);

  const logout = useCallback(() => {
    setSession(null);
    setSessionState(null);
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await api.login(email, password);
    setSession(data);
    setSessionState(data);
    return data;
  }, []);

  /* Re-validate a stored token once on boot. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!session?.token) {
        setBooting(false);
        return;
      }
      try {
        const me = await api.me();
        if (!cancelled) {
          setSessionState((prev) => {
            const next = { ...prev, ...me };
            setSession(next);
            return next;
          });
        }
      } catch {
        if (!cancelled) logout();
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* A 401 anywhere in the app logs the user out exactly once. */
  useEffect(() => {
    const handler = () => logout();
    window.addEventListener("orkestr:unauthorized", handler);
    return () => window.removeEventListener("orkestr:unauthorized", handler);
  }, [logout]);

  const value = useMemo(
    () => ({
      session,
      user: session,
      token: session?.token ?? null,
      role: session?.role ?? null,
      isAuthenticated: Boolean(session?.token),
      booting,
      login,
      logout,
    }),
    [session, booting, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
