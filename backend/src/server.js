/**
 * Orkestr API server.
 *
 * Express 5 is used deliberately: it forwards rejected promises from async
 * handlers to the error middleware, so no route needs try/catch boilerplate.
 */
import express from "express";
import cors from "cors";

import { getDB, DB_PATH } from "./store.js";

import authRoutes from "./routes/auth.js";
import userRoutes from "./routes/users.js";
import driverRoutes from "./routes/drivers.js";
import vehicleRoutes from "./routes/vehicles.js";
import orderRoutes from "./routes/orders.js";
import planRoutes from "./routes/plan.js";
import driverSelfRoutes from "./routes/driver.js";
import settingsRoutes from "./routes/settings.js";
import statsRoutes from "./routes/stats.js";
import demoRoutes from "./routes/demo.js";
import providerRoutes from "./routes/providers.js";
import alertRoutes from "./routes/alerts.js";
import issueRoutes from "./routes/issues.js";
import liveRoutes from "./routes/live.js";
import inspectionRoutes from "./routes/inspections.js";
import rewardRoutes from "./routes/rewards.js";
import publicRoutes from "./routes/public.js";
import { startLiveHub } from "./services/liveHub.js";

const app = express();
const PORT = Number(process.env.PORT) || 4000;

/**
 * CORS is allow-list based in production. `CORS_ORIGIN` takes a comma-separated
 * list of the deployed front-end origins (e.g. "https://orkestr.vercel.app").
 * When it is unset we fall back to the local Vite origins, and in development
 * we also accept any localhost/127.0.0.1 port so `vite --port` changes do not
 * break the API. Requests without an Origin header (curl, health checks,
 * server-to-server) are always allowed.
 */
const configuredOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const defaultOrigins = ["http://localhost:5173", "http://127.0.0.1:5173"];
const allowedOrigins = configuredOrigins.length ? configuredOrigins : defaultOrigins;
const allowAnyOrigin = allowedOrigins.includes("*");
const isProduction = process.env.NODE_ENV === "production";

app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (allowAnyOrigin || allowedOrigins.includes(origin)) return callback(null, true);
    if (!isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      return callback(null, true);
    }
    // Returning false omits the CORS headers; the browser then blocks the
    // response. We do not throw, so server-to-server calls still work.
    return callback(null, false);
  },
}));

if (configuredOrigins.length) {
  console.log(`[cors] allowed origins → ${allowedOrigins.join(", ")}`);
}

app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (req, res) => {
  res.json({ ok: true, service: "orkestr-api", time: new Date().toISOString() });
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/drivers", driverRoutes);
app.use("/api/vehicles", vehicleRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/plan", planRoutes);
app.use("/api/driver", driverSelfRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/demo", demoRoutes);
app.use("/api/providers", providerRoutes);
app.use("/api/alerts", alertRoutes);
app.use("/api/issues", issueRoutes);
app.use("/api/live", liveRoutes);
app.use("/api/inspections", inspectionRoutes);
app.use("/api/rewards", rewardRoutes);
app.use("/api", publicRoutes);

app.use((req, res) => {
  res.status(404).json({ error: `Not found: ${req.method} ${req.originalUrl}` });
});

// Central error handler. Anything a route throws lands here.
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.error("[api error]", err.message);
  const status = err.status || 500;
  res.status(status).json({ error: err.message || "Internal server error" });
});

await getDB();

app.listen(PORT, () => {
  console.log(`\n  Orkestr API  →  http://localhost:${PORT}`);
  console.log(`  Store        →  ${DB_PATH}`);
  console.log(`  Live stream  →  http://localhost:${PORT}/api/live/stream`);
  console.log(`  Health       →  http://localhost:${PORT}/api/health\n`);
  startLiveHub();
});
