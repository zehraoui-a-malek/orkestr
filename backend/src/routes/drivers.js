/** Driver CRUD. Dispatchers can read (they need the fleet); only admins write. */
import { Router } from "express";
import { read, update, touch } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { todayISO, addDays } from "../lib/dates.js";
import { evaluateDriver, normalizeLog } from "../services/complianceMonitor.js";

const router = Router();
router.use(authenticate);

/** Attach the vehicle record so the UI does not have to join by hand. */
function withVehicle(driver, vehicles) {
  const vehicle = vehicles.find((v) => v.id === driver.vehicleId) || null;
  return { ...driver, vehicle };
}

function validate(body, vehicles, { partial = false } = {}) {
  const errors = [];
  if (!partial || body.name !== undefined) {
    if (!body.name || !String(body.name).trim()) errors.push("name is required");
  }
  if (!partial || body.vehicleId !== undefined) {
    if (!vehicles.some((v) => v.id === body.vehicleId)) errors.push("vehicleId must reference an existing vehicle");
  }
  if (body.maxDailyHours !== undefined) {
    const h = Number(body.maxDailyHours);
    if (!Number.isFinite(h) || h < 1 || h > 12) errors.push("maxDailyHours must be between 1 and 12");
  }
  if (body.complianceScore !== undefined) {
    const s = Number(body.complianceScore);
    if (!Number.isFinite(s) || s < 0 || s > 100) errors.push("complianceScore must be between 0 and 100");
  }
  return errors;
}
/** Normalise an availability map to the next 7 days. */
function normalizeAvailability(input) {
  const calendar = {};
  const today = todayISO();
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i);
    calendar[date] = input?.[date] !== false;
  }
  return calendar;
}

router.get("/", requireRole("admin", "dispatcher"), async (req, res) => {
  const data = await read();
  res.json(data.drivers.map((d) => withVehicle(d, data.vehicles)));
});

/**
 * GET /api/drivers/:id/status-log
 * Admin and dispatcher can read anyone; a driver can only read their own.
 */
router.get("/:id/status-log", requireRole("admin", "dispatcher", "driver"), async (req, res) => {
  if (req.user.role === "driver" && req.user.driverId !== req.params.id) {
    return res.status(403).json({ error: "Drivers can only read their own status log" });
  }

  const data = await read();
  const driver = data.drivers.find((d) => d.id === req.params.id);
  if (!driver) return res.status(404).json({ error: "Driver not found" });

  const log = normalizeLog(data.statusLogs?.[driver.id]).map((entry) => ({
    status: entry.status,
    timestamp: new Date(entry.at).toISOString(),
  }));

  res.json({
    driverId: driver.id,
    driverName: driver.name,
    entries: log.slice(-100),
    compliance: evaluateDriver(driver, log, new Date()),
  });
});

router.post("/", requireRole("admin"), async (req, res) => {
  const body = req.body || {};
  const data = await read();
  const errors = validate(body, data.vehicles);
  if (body.providerId && !(data.providers || []).some((p) => p.id === body.providerId)) {
    errors.push("providerId must reference an existing transport provider");
  }
  if (errors.length) return res.status(400).json({ error: errors.join("; ") });

  const driver = await update((db) => {
    const record = {
      id: `drv-${Date.now().toString(36)}`,
      name: String(body.name).trim(),
      vehicleId: body.vehicleId,
      providerId: body.providerId || null,
      maxDailyHours: Number(body.maxDailyHours ?? 8),
      complianceScore: Number(body.complianceScore ?? 90),
      phone: body.phone || "",
      availability: normalizeAvailability(body.availability),
    };
    db.drivers.push(record);
    touch(db);
    return record;
  });

  res.status(201).json(withVehicle(driver, data.vehicles));
});

router.put("/:id", requireRole("admin"), async (req, res) => {
  const body = req.body || {};
  const data = await read();
  const errors = validate(body, data.vehicles, { partial: true });
  if (body.providerId && !(data.providers || []).some((p) => p.id === body.providerId)) {
    errors.push("providerId must reference an existing transport provider");
  }
  if (errors.length) return res.status(400).json({ error: errors.join("; ") });

  const result = await update((db) => {
    const driver = db.drivers.find((d) => d.id === req.params.id);
    if (!driver) return { error: "Driver not found", status: 404 };

    if (body.name !== undefined) driver.name = String(body.name).trim();
    if (body.vehicleId !== undefined) driver.vehicleId = body.vehicleId;
    if (body.providerId !== undefined) driver.providerId = body.providerId || null;
    if (body.maxDailyHours !== undefined) driver.maxDailyHours = Number(body.maxDailyHours);
    if (body.complianceScore !== undefined) driver.complianceScore = Number(body.complianceScore);
    if (body.phone !== undefined) driver.phone = String(body.phone);
    if (body.availability !== undefined) driver.availability = normalizeAvailability(body.availability);

    touch(db);
    return { driver };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json(withVehicle(result.driver, data.vehicles));
});

router.delete("/:id", requireRole("admin"), async (req, res) => {
  const result = await update((db) => {
    const index = db.drivers.findIndex((d) => d.id === req.params.id);
    if (index === -1) return { error: "Driver not found", status: 404 };

    db.drivers.splice(index, 1);
    // Deactivate any login attached to this driver rather than leaving it
    // pointing at a record that no longer exists.
    for (const user of db.users) {
      if (user.driverId === req.params.id) {
        user.active = false;
        user.driverId = null;
      }
    }
    touch(db);
    return { ok: true };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json({ ok: true });
});

export default router;
