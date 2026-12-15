/**
 * Driver self-service endpoints.
 *
 * Every handler derives the driver id from the JWT (`req.user.driverId`),
 * never from a request parameter. A driver therefore cannot read or modify
 * another driver's schedule by guessing an id.
 */
import { Router } from "express";
import { read, update, touch } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { eachDay, daysBetween, todayISO } from "../lib/dates.js";
import {
  DRIVING_STATUSES,
  evaluateDriver,
  normalizeLog,
  scriptedStatusEntries,
  atTime,
} from "../services/complianceMonitor.js";
import { getLatest, noteManualStatus } from "../services/liveHub.js";
import { latestInspection, summarizeInspection } from "../services/inspectionService.js";
import { currentMonth, summarizeDriverMonth } from "../services/rewardsService.js";

const router = Router();
router.use(authenticate, requireRole("driver"));

/** Load the signed-in driver + their vehicle, or null. */
function currentDriver(data, req) {
  const driver = data.drivers.find((d) => d.id === req.user.driverId);
  if (!driver) return null;
  const vehicle = data.vehicles.find((v) => v.id === driver.vehicleId) || null;
  return { driver, vehicle };
}

/**
 * GET /api/driver/summary
 * Everything the driver screen needs in one call: profile, compliance,
 * availability calendar, and their own deliveries grouped by day.
 */
router.get("/summary", async (req, res) => {
  const data = await read();
  const ctx = currentDriver(data, req);
  if (!ctx) return res.status(404).json({ error: "No driver profile linked to this account" });

  const { driver, vehicle } = ctx;
  const plan = data.plan;
  const period = plan
    ? { start: plan.periodStart, end: plan.periodEnd }
    : data.activePeriod;

  const dates = eachDay(period.start, period.end);
  const ordersById = new Map(data.orders.map((o) => [o.id, o]));

  const days = dates.map((date) => {
    const day = plan?.days?.find((d) => d.date === date);
    const assignment = day?.assignments?.find((a) => a.driverId === driver.id);

    const deliveries = (assignment?.orders ?? [])
      .map((orderId) => ordersById.get(orderId))
      .filter(Boolean)
      .map((order) => ({
        ...order,
        eta: assignment?.etas?.[order.id] ?? null,
        reasons: assignment?.reasons?.[order.id] ?? [],
      }));

    const plannedMinutes = assignment?.totalMinutes ?? 0;
    return {
      date,
      available: driver.availability?.[date] !== false,
      plannedMinutes,
      remainingHours: Math.max(0, driver.maxDailyHours - plannedMinutes / 60),
      totalSize: assignment?.totalSize ?? 0,
      deliveries,
    };
  });

  const allDeliveries = days.flatMap((d) => d.deliveries);

  // Follow the demo clock when it is running, so the driver sees the same
  // scripted evening events the admin feed sees. Filtering the real log to the
  // simulated instant avoids treating a future manual toggle as "now".
  const live = getLatest();
  const simDate = live?.simulation?.date ?? todayISO();
  const simMinutes =
    live?.simulation?.minutes ??
    new Date().getHours() * 60 + new Date().getMinutes();
  const simNow = atTime(simDate, simMinutes);
  const realLog = normalizeLog(data.statusLogs?.[driver.id]).filter(
    (entry) => entry.at <= simNow.getTime()
  );
  const statusLog = [
    ...realLog,
    ...scriptedStatusEntries(data.scriptedEvents, driver.id, simDate, simMinutes),
  ];
  const compliance = evaluateDriver(driver, statusLog, simNow);

  const inspection = vehicle
    ? summarizeInspection(latestInspection(data.inspections, vehicle.id))
    : null;
  const rewards = summarizeDriverMonth(data, driver.id, currentMonth());

  res.json({
    driver: {
      id: driver.id,
      name: driver.name,
      maxDailyHours: driver.maxDailyHours,
      complianceScore: driver.complianceScore,
      phone: driver.phone,
      availability: driver.availability,
      providerId: driver.providerId ?? null,
      providerName:
        data.providers?.find((p) => p.id === driver.providerId)?.name ?? "No provider",
    },
    vehicle: vehicle ? { ...vehicle, inspection } : null,
    inspection,
    rewards: {
      ...rewards,
      rules: data.rewardRules?.length ? data.rewardRules : [],
      note: "Stars are informational. Reaching a tier does not process a payment in this MVP.",
    },
    period,
    hasPlan: Boolean(plan),
    stale: plan ? plan.dataVersion !== data.meta.dataVersion : false,
    days,
    status: {
      current: compliance.currentStatus,
      state: compliance.status,
      since: compliance.statusSince,
      continuousMinutes: compliance.continuousMinutes,
      minutesUntilBreak: compliance.minutesUntilBreak,
      breakDueAt: compliance.breakDueAt,
      alerts: compliance.alerts,
    },
    openIssues: (data.issues || []).filter(
      (issue) => issue.driverId === driver.id && issue.status !== "resolved"
    ),
    totals: {
      deliveries: allDeliveries.length,
      delivered: allDeliveries.filter((o) => o.status === "delivered").length,
      pending: allDeliveries.filter((o) => o.status !== "delivered").length,
      plannedHours: days.reduce((sum, d) => sum + d.plannedMinutes, 0) / 60,
    },
  });
});

/**
 * POST /api/driver/availability
 * body: { date: "YYYY-MM-DD", available: boolean }
 * Drivers confirm their own availability, which feeds the next plan.
 */
router.post("/availability", async (req, res) => {
  const { date, available } = req.body || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
    return res.status(400).json({ error: "date must be YYYY-MM-DD" });
  }

  const data = await read();
  const offset = daysBetween(todayISO(), date);
  if (offset < 0 || offset > 6) {
    return res.status(400).json({ error: "You can only update availability for the next 7 days" });
  }

  const result = await update((db) => {
    const driver = db.drivers.find((d) => d.id === req.user.driverId);
    if (!driver) return { error: "No driver profile linked to this account", status: 404 };

    driver.availability = driver.availability || {};
    driver.availability[date] = Boolean(available);
    touch(db);
    return { availability: driver.availability };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json(result);
});

/**
 * POST /api/driver/status
 * body: { status: "driving" | "resting" | "stopped" }
 *
 * The driver's own toggle. This is the honest source for the driving-time
 * rules: it is a self-reported log, not something inferred from a simulated
 * speed. The simulator writes the same log in demo mode, marked as such.
 */
router.post("/status", async (req, res) => {
  const status = String(req.body?.status || "");
  if (!DRIVING_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${DRIVING_STATUSES.join(", ")}` });
  }

  const driverId = req.user.driverId;
  const result = await update((data) => {
    const driver = data.drivers.find((d) => d.id === driverId);
    if (!driver) return { error: "No driver profile linked to this account", status: 404 };

    data.statusLogs = data.statusLogs || {};
    const log = data.statusLogs[driver.id] || (data.statusLogs[driver.id] = []);
    const entry = { status, timestamp: new Date().toISOString(), source: "driver" };
    log.push(entry);
    if (log.length > 200) log.splice(0, log.length - 200);

    // Deliberately no touch(): a status change does not change the plan.
    return { entry };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });

  // Tell the simulator to stop auto-writing this driver's status today.
  noteManualStatus(driverId);

  res.status(201).json(result.entry);
});

/** GET /api/driver/status-log — the signed-in driver's own history. */
router.get("/status-log", async (req, res) => {
  const data = await read();
  const driverId = req.user.driverId;
  if (!driverId) return res.status(404).json({ error: "No driver profile linked to this account" });

  const driver = data.drivers.find((d) => d.id === driverId);
  if (!driver) return res.status(404).json({ error: "Driver not found" });

  const log = normalizeLog(data.statusLogs?.[driverId]).map((entry) => ({
    status: entry.status,
    timestamp: new Date(entry.at).toISOString(),
  }));
  res.json({ driverId, entries: log.slice(-50), compliance: evaluateDriver(driver, log, new Date()) });
});

export default router;
