/**
 * Live operations stream.
 *
 * `GET /api/live/stream` is a Server-Sent Events endpoint: one direction,
 * server → browser, which is all the map needs. SSE was chosen over WebSockets
 * because it reconnects by itself, needs no handshake library, and the client
 * is three lines (`new EventSource(url)`).
 *
 * `GET /api/live/state` is the polling fallback: the same snapshot, once. If a
 * proxy buffers the stream (some do), the UI falls back to this every 4 s.
 */
import { Router } from "express";
import { read } from "../store.js";
import { authenticate, authenticateStream, requireRole } from "../middleware/auth.js";
import {
  subscribe,
  getLatest,
  setLiveConfig,
  DEFAULT_TIME_SCALE,
  clientCount,
} from "../services/liveHub.js";

const router = Router();

/** SSE. Auth accepts `?token=` because EventSource cannot send headers. */
router.get("/stream", authenticateStream, requireRole("admin", "dispatcher"), (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    // Disable nginx/proxy buffering so updates are not batched into bursts.
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 3000\n\n");

  const unsubscribe = subscribe(res);
  const heartbeat = setInterval(() => {
    try {
      res.write(": keep-alive\n\n");
    } catch {
      clearInterval(heartbeat);
    }
  }, 15000);

  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

/** Polling fallback — the same payload the stream pushes. */
router.get("/state", authenticate, requireRole("admin", "dispatcher"), (req, res) => {
  const snapshot = getLatest();
  if (!snapshot) return res.status(503).json({ error: "Simulation is still starting up" });
  res.json(snapshot);
});

/** Demo controls: speed multiplier and pause. */
router.get("/config", authenticate, requireRole("admin", "dispatcher"), async (req, res) => {
  const data = await read();
  res.json({
    timeScale: data.liveConfig?.timeScale ?? DEFAULT_TIME_SCALE,
    running: data.liveConfig?.running ?? true,
    clients: clientCount(),
  });
});

router.put("/config", authenticate, requireRole("admin"), async (req, res) => {
  const { timeScale, running } = req.body || {};
  const config = await setLiveConfig({ timeScale, running });
  res.json(config);
});

export default router;
