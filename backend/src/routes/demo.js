/**
 * Demo data endpoints (admin only).
 *
 *  - POST /api/demo/seed   regenerate a random fleet + order book (users are kept)
 *  - POST /api/demo/reset  restore the curated seed shipped with the app
 *
 * Users are never destroyed by /seed: the admin would otherwise lose their own
 * login mid-pitch. Driver-linked accounts are re-pointed at the new drivers.
 */
import { Router } from "express";
import { read, update, touch, replaceAll } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { generateDemoData } from "../services/demoData.js";
import { buildSeedData } from "../seed.js";
import { eachDay, todayISO, addDays, daysBetween } from "../lib/dates.js";
import { APPROVED_ROUTES } from "../lib/demoEvents.js";
import { DEFAULT_REWARD_RULES } from "../lib/rewards.js";

const router = Router();
router.use(authenticate, requireRole("admin"));

router.post("/seed", async (req, res) => {
  const horizon = Math.min(7, Math.max(1, Number(req.body?.horizon) || 3));
  const generated = generateDemoData(horizon);

  const result = await update((data) => {
    const periodEnd = addDays(todayISO(), horizon - 1);

    data.vehicles = generated.vehicles;
    data.drivers = generated.drivers;
    data.orders = generated.orders;
    data.providers = generated.providers;
    data.plan = null;
    data.activePeriod = { start: todayISO(), end: periodEnd };

    // Phase 2 operational state belongs to the previous dataset: drop it
    // rather than leaving alerts about drivers who no longer exist.
    data.statusLogs = {};
    data.alerts = [];
    data.issues = [];
    data.liveConfig = data.liveConfig || { timeScale: 6, running: true };

    // The new fleet needs its own safety records; ratings tied to the previous
    // order book are meaningless. Reward tier *rules* are a policy setting, so
    // they are kept if the admin already customised them.
    data.inspections = generated.inspections;
    data.approvedRoutes = APPROVED_ROUTES.map((route) => ({ ...route }));
    data.scriptedEvents = generated.scriptedEvents;
    data.deliveryRatings = [];
    data.rewardRules = data.rewardRules?.length
      ? data.rewardRules
      : DEFAULT_REWARD_RULES.map((rule) => ({ ...rule }));

    // Keep accounts, but re-link driver logins to the new drivers by position
    // so the driver demo still works after a reseed.
    let driverIndex = 0;
    for (const user of data.users) {
      if (user.role !== "driver") continue;
      const driver = data.drivers[driverIndex % data.drivers.length];
      driverIndex++;
      user.driverId = driver ? driver.id : null;
      if (driver) user.name = driver.name;
    }

    touch(data);
    return { drivers: data.drivers.length, orders: data.orders.length, periodEnd };
  });

  res.json({ ok: true, ...result });
});

router.post("/reset", async (req, res) => {
  const seed = await buildSeedData();
  await replaceAll(seed);
  res.json({ ok: true, drivers: seed.drivers.length, orders: seed.orders.length });
});

/**
 * GET /api/demo/preview?horizon=3
 * Lets the admin see the period that /seed would produce before pressing it.
 */
router.get("/preview", async (req, res) => {
  const horizon = Math.min(7, Math.max(1, Number(req.query.horizon) || 3));
  const start = todayISO();
  const end = addDays(start, horizon - 1);
  res.json({ start, end, days: eachDay(start, end).length, span: daysBetween(start, end) + 1 });
});

export default router;
