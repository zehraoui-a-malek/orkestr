/**
 * Compliance alerts.
 *
 * Alerts are created by the compliance monitor (at plan generation for the
 * 9-hour rest rule, and by the live hub for driving-time and night rules).
 * This route only reads and resolves them — the admin acknowledges a violation,
 * they do not edit it.
 */
import { Router } from "express";
import { read, update } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { RULES } from "../services/complianceMonitor.js";

const router = Router();
router.use(authenticate, requireRole("admin", "dispatcher"));

/** GET /api/alerts?resolved=true|false */
router.get("/", async (req, res) => {
  const data = await read();
  const wanted = req.query.resolved;
  let alerts = [...(data.alerts || [])];

  if (wanted === "true") alerts = alerts.filter((a) => a.resolved);
  else if (wanted === "false") alerts = alerts.filter((a) => !a.resolved);

  alerts.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.json(alerts);
});

/** PUT /api/alerts/:id/resolve — { resolved?: boolean } (default true) */
router.put("/:id/resolve", async (req, res) => {
  const resolved = req.body?.resolved === undefined ? true : Boolean(req.body.resolved);

  const result = await update((data) => {
    const alert = (data.alerts || []).find((a) => a.id === req.params.id);
    if (!alert) return { error: "Alert not found", status: 404 };
    alert.resolved = resolved;
    alert.resolvedAt = resolved ? new Date().toISOString() : null;
    return { alert };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json(result.alert);
});

/** GET /api/alerts/rules — the rule catalogue, so the UI never hardcodes it. */
router.get("/rules", (req, res) => {
  res.json(Object.values(RULES));
});

export default router;
