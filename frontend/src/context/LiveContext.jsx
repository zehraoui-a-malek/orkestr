/**
 * Live operations feed.
 *
 * One EventSource for the whole admin/dispatcher app, shared by the bell in the
 * header and the live map. SSE is one-directional and reconnects by itself; if
 * the browser or a proxy refuses the stream, we fall back to polling the same
 * snapshot every four seconds. The rest of the app does not care which path is
 * active — it reads `snapshot`.
 */
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from "react";
import { api, API_BASE, getSession } from "../lib/api.js";
import { useAuth } from "./AuthContext.jsx";

const LiveContext = createContext(null);

export function LiveProvider({ children }) {
  const { role, token, isAuthenticated } = useAuth();
  const enabled = isAuthenticated && (role === "admin" || role === "dispatcher");

  const [snapshot, setSnapshot] = useState(null);
  const [connected, setConnected] = useState(false);
  const [mode, setMode] = useState("idle"); // idle | sse | polling
  const [error, setError] = useState(null);

  const sourceRef = useRef(null);
  const pollRef = useRef(null);

  const stop = useCallback(() => {
    if (sourceRef.current) {
      sourceRef.current.close();
      sourceRef.current = null;
    }
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const startPolling = useCallback(() => {
    if (pollRef.current) return;
    setMode("polling");
    const pull = async () => {
      try {
        const next = await api.liveState();
        setSnapshot(next);
        setConnected(true);
        setError(null);
      } catch (err) {
        setConnected(false);
        setError(err.message);
      }
    };
    pull();
    pollRef.current = setInterval(pull, 4000);
  }, []);

  useEffect(() => {
    if (!enabled) {
      stop();
      setSnapshot(null);
      setConnected(false);
      setMode("idle");
      return undefined;
    }

    const session = getSession();
    const streamToken = session?.token || token;
    if (!streamToken) return undefined;

    let closed = false;
    const url = `${API_BASE}/live/stream?token=${encodeURIComponent(streamToken)}`;
    const source = new EventSource(url);
    sourceRef.current = source;

    source.onopen = () => {
      if (closed) return;
      setConnected(true);
      setMode("sse");
      setError(null);
    };

    source.onmessage = (event) => {
      if (closed) return;
      try {
        setSnapshot(JSON.parse(event.data));
        setConnected(true);
      } catch {
        /* ignore malformed frame */
      }
    };

    source.onerror = () => {
      if (closed) return;
      // The demo server may be restarting, or a proxy may buffer SSE.
      // Close and switch to the polling fallback rather than showing a dead map.
      source.close();
      sourceRef.current = null;
      setConnected(false);
      startPolling();
    };

    return () => {
      closed = true;
      stop();
    };
  }, [enabled, token, stop, startPolling]);

  const refresh = useCallback(async () => {
    try {
      const next = await api.liveState();
      setSnapshot(next);
      return next;
    } catch (err) {
      setError(err.message);
      return null;
    }
  }, []);

  const value = useMemo(
    () => ({
      snapshot,
      positions: snapshot?.positions ?? [],
      drivers: snapshot?.drivers ?? [],
      routes: snapshot?.routes ?? [],
      alerts: snapshot?.alerts ?? [],
      issues: snapshot?.issues ?? [],
      simulation: snapshot?.simulation ?? null,
      connected,
      mode,
      error,
      enabled,
      refresh,
    }),
    [snapshot, connected, mode, error, enabled, refresh]
  );

  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive() {
  const ctx = useContext(LiveContext);
  if (!ctx) throw new Error("useLive must be used inside <LiveProvider>");
  return ctx;
}
