/**
 * Driver ratings & reward endpoints.
 *
 * Stars are earned by delivered orders (see services/rewardsService.js).
 * The admin configures tiers; reaching a tier is informational only — the app
 * records the achievement and processes no payment.
 */
import { Router } from "express";
import { read, update } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { latestInspection, summarizeInspection } from "../services/inspectionService.js";
import {
  currentMonth,
  leaderboard,
  summarizeDriverMonth,
  recordDeliveryRating,
} from "../services/rewardsService.js";

const router = Router();
router.use(authenticate);

const VALID_REWARD_TYPES = ["money", "other"];

function validateRule(body) {
  const errors = [];
  const starsRequired = Number(body.starsRequired);
  if (!Number.isInteger(starsRequired) || starsRequired <= 0) {
    errors.push("starsRequired must be a positive whole number");
  }
  if (!VALID_REWARD_TYPES.includes(body.rewardType)) {
    errors.push(`rewardType must be one of: ${VALID_REWARD_TYPES.join(", ")}`);
  }
  const rewardValue = Number(body.rewardValue || 0);
  if (!Number.isFinite(rewardValue) || rewardValue < 0) {
    errors.push("rewardValue must be zero or positive");
  }
  if (!String(body.label || "").trim()) errors.push("label is required");
  return errors;
}

/** GET /api/rewards/summary?month=YYYY-MM — leaderboard + tiers. */
router.get("/summary", requireRole("admin", "dispatcher"), async (req, res) => {
  const data = await read();
  const month = /^\d{4}-\d{2}$/.test(String(req.query.month || ""))
    ? String(req.query.month)
    : currentMonth();

  const board = leaderboard(data, month);
  res.json({
    month,
    rules: data.rewardRules?.length ? data.rewardRules : [],
    leaderboard: board,
    totals: {
      drivers: board.length,
      stars: board.reduce((sum, row) => sum + row.totalStars, 0),
      deliveries: board.reduce((sum, row) => sum + row.deliveries, 0),
    },
    note: "Stars are informational. Reaching a tier does not process a payment in this MVP.",
  });
});

/** GET /api/rewards/me — the signed-in driver's own month and recent ratings. */
router.get("/me", requireRole("driver"), async (req, res) => {
  const data = await read();
  const driverId = req.user.driverId;
  if (!driverId) return res.status(404).json({ error: "No driver profile linked to this account" });

  const driver = data.drivers.find((d) => d.id === driverId);
  if (!driver) return res.status(404).json({ error: "Driver not found" });

  const month = currentMonth();
  res.json({
    driver: { id: driver.id, name: driver.name },
    month,
    ...summarizeDriverMonth(data, driverId, month),
    rules: data.rewardRules?.length ? data.rewardRules : [],
    note: "Stars are informational. Reaching a tier does not process a payment in this MVP.",
  });
});

/* ------------------------------------------------------------------- rules */

router.get("/rules", requireRole("admin", "dispatcher"), async (req, res) => {
  const data = await read();
  res.json(data.rewardRules || []);
});

router.post("/rules", requireRole("admin"), async (req, res) => {
  const body = req.body || {};
  const errors = validateRule(body);
  if (errors.length) return res.status(400).json({ error: errors.join("; ") });

  const rule = await update((data) => {
    data.rewardRules = data.rewardRules || [];
    const record = {
      id: `rr-${Date.now().toString(36)}`,
      starsRequired: Number(body.starsRequired),
      rewardType: body.rewardType,
      rewardValue: Number(body.rewardValue || 0),
      label: String(body.label).trim(),
    };
    data.rewardRules.push(record);
    return record;
  });

  res.status(201).json(rule);
});

router.put("/rules/:id", requireRole("admin"), async (req, res) => {
  const body = req.body || {};
  const errors = validateRule(body);
  if (errors.length) return res.status(400).json({ error: errors.join("; ") });

  const result = await update((data) => {
    const rule = (data.rewardRules || []).find((r) => r.id === req.params.id);
    if (!rule) return { error: "Reward rule not found", status: 404 };
    rule.starsRequired = Number(body.starsRequired);
    rule.rewardType = body.rewardType;
    rule.rewardValue = Number(body.rewardValue || 0);
    rule.label = String(body.label).trim();
    return { rule };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json(result.rule);
});

router.delete("/rules/:id", requireRole("admin"), async (req, res) => {
  const result = await update((data) => {
    const before = data.rewardRules?.length ?? 0;
    data.rewardRules = (data.rewardRules || []).filter((r) => r.id !== req.params.id);
    if (data.rewardRules.length === before) {
      return { error: "Reward rule not found", status: 404 };
    }
    return { ok: true };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json({ ok: true });
});

/**
 * POST /api/rewards/rebuild — recompute ratings from the delivered orders.
 *
 * Idempotent, and useful after seeding historical orders or after a rule
 * change. It never creates stars for an order that is not delivered.
 */
router.post("/rebuild", requireRole("admin"), async (req, res) => {
  const result = await update((data) => {
    data.deliveryRatings = [];
    let rated = 0;

    for (const order of data.orders.filter((o) => o.status === "delivered")) {
      const vehicle = data.vehicles.find(
        (v) => v.id === data.drivers.find((d) => d.id === order.assignedDriverId)?.vehicleId
      );
      const inspection = vehicle
        ? summarizeInspection(latestInspection(data.inspections, vehicle.id))
        : null;
      const rating = recordDeliveryRating(data, order, {
        alerts: data.alerts || [],
        inspectionPassed: inspection ? inspection.passed : false,
      });
      if (rating) rated += 1;
    }

    // A delivered order that somehow lost its driver gets no rating; make sure
    // no stale row survives the rebuild.
    const deliveredIds = new Set(
      data.orders.filter((o) => o.status === "delivered").map((o) => o.id)
    );
    data.deliveryRatings = data.deliveryRatings.filter((r) => deliveredIds.has(r.orderId));
    return { rated };
  });

  res.json({ ok: true, ...result });
});

export default router;
