/**
 * Plan generation and retrieval.
 *
 * The work happens in `services/planService.js`; this file is validation and
 * HTTP. Keeping the split means the issue-reassignment flow can regenerate a
 * plan with the exact same rules instead of growing a second implementation.
 */
import { Router } from "express";
import { read, update } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { daysBetween } from "../lib/dates.js";
import { TIME_MODEL } from "../services/planningEngine.js";
import { generateAndStore } from "../services/planService.js";

const router = Router();
router.use(authenticate);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_PERIOD_DAYS = 7;

export function validatePeriod(periodStart, periodEnd) {
  if (!ISO_DATE.test(String(periodStart)) || !ISO_DATE.test(String(periodEnd))) {
    return "periodStart and periodEnd must be YYYY-MM-DD";
  }
  const span = daysBetween(periodStart, periodEnd);
  if (span < 0) return "periodStart must be before periodEnd";
  if (span + 1 > MAX_PERIOD_DAYS) {
    return `A planning period cannot exceed ${MAX_PERIOD_DAYS} days`;
  }
  return null;
}

/**
 * POST /api/plan/generate
 * body: { periodStart, periodEnd }
 */
router.post("/generate", requireRole("admin", "dispatcher"), async (req, res) => {
  const { periodStart, periodEnd } = req.body || {};
  const error = validatePeriod(periodStart, periodEnd);
  if (error) return res.status(400).json({ error });

  const result = await update((data) =>
    generateAndStore(data, { periodStart, periodEnd })
  );

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json(result.plan);
});

/** GET /api/plan/current */
router.get("/current", async (req, res) => {
  const data = await read();
  if (!data.plan) return res.json({ plan: null, stale: false });
  res.json({
    plan: data.plan,
    stale: data.plan.dataVersion !== data.meta.dataVersion,
    timeModel: TIME_MODEL,
  });
});

/** GET /api/plan/time-model — the UI displays these exact numbers. */
router.get("/time-model", (req, res) => {
  res.json(TIME_MODEL);
});

export default router;
