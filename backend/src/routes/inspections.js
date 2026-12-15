/**
 * Vehicle inspection endpoints.
 *
 * The checklist is admin-entered, not telemetry. `score` is computed on the
 * server from the submitted items, so the client can never post a score of 100
 * with a failed tyre. A new inspection bumps `dataVersion` because it can
 * change which drivers are eligible for dispatch.
 */
import { Router } from "express";
import { read, update, touch } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { todayISO } from "../lib/dates.js";
import {
  DEFAULT_PASS_THRESHOLD,
  INSPECTION_ITEMS,
  computeInspectionScore,
  latestInspection,
  normalizeItems,
  summarizeInspection,
  vehicleInspectionState,
} from "../services/inspectionService.js";

const router = Router();
router.use(authenticate);

function vehicleLabel(data, vehicleId) {
  const vehicle = data.vehicles.find((v) => v.id === vehicleId);
  if (!vehicle) return null;
  const driver = data.drivers.find((d) => d.vehicleId === vehicleId);
  return {
    vehicle,
    driverName: driver?.name ?? null,
    driverId: driver?.id ?? null,
    label: `${vehicle.label}${vehicle.plate ? ` · ${vehicle.plate}` : ""}`,
  };
}

/** GET /api/inspections?vehicleId=… — full history, newest first. */
router.get("/", requireRole("admin", "dispatcher"), async (req, res) => {
  const data = await read();
  const filter = req.query.vehicleId;
  const inspections = (data.inspections || [])
    .filter((inspection) => !filter || inspection.vehicleId === filter)
    .sort((a, b) => String(b.inspectedAt).localeCompare(String(a.inspectedAt)));

  res.json(
    inspections.map((inspection) => {
      const meta = vehicleLabel(data, inspection.vehicleId);
      return {
        ...inspection,
        summary: summarizeInspection(inspection),
        vehicleLabel: meta?.label ?? "Unknown vehicle",
        driverName: meta?.driverName ?? null,
      };
    })
  );
});

/** GET /api/inspections/summary — latest state for every vehicle. */
router.get("/summary", requireRole("admin", "dispatcher"), async (req, res) => {
  const data = await read();
  res.json(
    data.vehicles.map((vehicle) => {
      const meta = vehicleLabel(data, vehicle.id);
      const inspection = latestInspection(data.inspections, vehicle.id);
      return {
        vehicleId: vehicle.id,
        vehicleLabel: vehicle.label,
        plate: vehicle.plate,
        driverName: meta?.driverName ?? null,
        driverId: meta?.driverId ?? null,
        latest: summarizeInspection(inspection),
      };
    })
  );
});

/** GET /api/inspections/vehicles/:vehicleId — one vehicle's history. */
router.get("/vehicles/:vehicleId", requireRole("admin", "dispatcher"), async (req, res) => {
  const data = await read();
  const vehicle = data.vehicles.find((v) => v.id === req.params.vehicleId);
  if (!vehicle) return res.status(404).json({ error: "Vehicle not found" });

  const inspections = (data.inspections || [])
    .filter((inspection) => inspection.vehicleId === vehicle.id)
    .sort((a, b) => String(b.inspectedAt).localeCompare(String(a.inspectedAt)));

  res.json({
    vehicle,
    items: INSPECTION_ITEMS,
    current: vehicleInspectionState(data, vehicle.id),
    history: inspections.map((inspection) => ({
      ...inspection,
      summary: summarizeInspection(inspection),
    })),
  });
});

/** POST /api/inspections — record a new inspection. */
router.post("/", requireRole("admin"), async (req, res) => {
  const body = req.body || {};
  const vehicleId = String(body.vehicleId || "");
  const threshold = Number(body.passThreshold ?? DEFAULT_PASS_THRESHOLD);

  if (!Number.isFinite(threshold) || threshold < 50 || threshold > 100) {
    return res.status(400).json({ error: "passThreshold must be between 50 and 100" });
  }

  const result = await update((data) => {
    const vehicle = data.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) return { error: "Vehicle not found", status: 404 };

    const items = normalizeItems(body.items);
    const score = computeInspectionScore(items);

    const inspection = {
      id: `insp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      vehicleId,
      inspectedAt: new Date().toISOString(),
      inspectedBy: req.user.name || "Admin",
      inspectedById: req.user.sub || null,
      items,
      score,
      passThreshold: threshold,
      note: String(body.note || "").slice(0, 500),
    };

    data.inspections = data.inspections || [];
    data.inspections.push(inspection);
    // Eligibility may have changed: the current plan is now potentially stale.
    touch(data);

    return { inspection, summary: summarizeInspection(inspection), date: todayISO() };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.status(201).json(result);
});

export default router;
