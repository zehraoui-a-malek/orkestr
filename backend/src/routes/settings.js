/** Planning configuration (admin only): how deadline vs priority are weighted. */
import { Router } from "express";
import { read, update, touch } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { normalizeWeights, TIME_MODEL } from "../services/planningEngine.js";

const router = Router();
router.use(authenticate);

router.get("/", requireRole("admin"), async (req, res) => {
  const data = await read();
  res.json({
    weights: data.settings?.weights ?? { deadline: 0.6, priority: 0.4 },
    normalized: normalizeWeights(data.settings?.weights),
    timeModel: TIME_MODEL,
    maxPeriodDays: 7,
  });
});

/**
 * PUT /api/settings
 * body: { weights: { deadline: 0..1, priority: 0..1 } }
 */
router.put("/", requireRole("admin"), async (req, res) => {
  const input = req.body?.weights;
  if (!input) return res.status(400).json({ error: "weights object is required" });

  const deadline = Number(input.deadline);
  const priority = Number(input.priority);
  if (!Number.isFinite(deadline) || !Number.isFinite(priority)) {
    return res.status(400).json({ error: "weights must be numbers" });
  }
  if (deadline < 0 || priority < 0 || deadline > 1 || priority > 1) {
    return res.status(400).json({ error: "weights must be between 0 and 1" });
  }
  if (deadline + priority === 0) {
    return res.status(400).json({ error: "At least one weight must be greater than zero" });
  }

  const result = await update((data) => {
    data.settings = data.settings || {};
    data.settings.weights = { deadline, priority };
    touch(data);
    return data.settings.weights;
  });

  res.json({ weights: result, normalized: normalizeWeights(result) });
});

export default router;
