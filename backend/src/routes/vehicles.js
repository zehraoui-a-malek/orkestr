/** Vehicle CRUD. Dispatchers can read; only admins can write. */
import { Router } from "express";
import { read, update, touch } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { VEHICLE_TYPES } from "../lib/data.js";
import { latestInspection, summarizeInspection } from "../services/inspectionService.js";

const router = Router();
router.use(authenticate);

router.get("/", requireRole("admin", "dispatcher"), async (req, res) => {
  const data = await read();
  // Attach the latest inspection summary so the vehicles screen can show the
  // dispatch gate without a second round-trip per card.
  res.json(
    data.vehicles.map((vehicle) => ({
      ...vehicle,
      inspection: summarizeInspection(latestInspection(data.inspections, vehicle.id)),
    }))
  );
});

router.post("/", requireRole("admin"), async (req, res) => {
  const { type, label, plate } = req.body || {};
  if (!VEHICLE_TYPES[type]) {
    return res.status(400).json({ error: "type must be small, medium or large" });
  }

  const vehicle = await update((data) => {
    const record = {
      id: `veh-${Date.now().toString(36)}`,
      type,
      capacity: VEHICLE_TYPES[type].capacity,
      label: (label || VEHICLE_TYPES[type].label).trim(),
      plate: (plate || "").trim(),
    };
    data.vehicles.push(record);
    touch(data);
    return record;
  });

  res.status(201).json(vehicle);
});

router.put("/:id", requireRole("admin"), async (req, res) => {
  const { type, label, plate } = req.body || {};
  const result = await update((data) => {
    const vehicle = data.vehicles.find((v) => v.id === req.params.id);
    if (!vehicle) return { error: "Vehicle not found", status: 404 };

    if (type && !VEHICLE_TYPES[type]) {
      return { error: "type must be small, medium or large", status: 400 };
    }
    if (type) {
      vehicle.type = type;
      vehicle.capacity = VEHICLE_TYPES[type].capacity;
    }
    if (label !== undefined) vehicle.label = String(label).trim();
    if (plate !== undefined) vehicle.plate = String(plate).trim();

    touch(data);
    return { vehicle };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json(result.vehicle);
});

router.delete("/:id", requireRole("admin"), async (req, res) => {
  const result = await update((data) => {
    const index = data.vehicles.findIndex((v) => v.id === req.params.id);
    if (index === -1) return { error: "Vehicle not found", status: 404 };

    // Refuse to orphan a driver's vehicle — the dispatcher must reassign first.
    const inUse = data.drivers.find((d) => d.vehicleId === req.params.id);
    if (inUse) {
      return {
        error: `Vehicle is assigned to driver ${inUse.name}. Reassign the driver first.`,
        status: 409,
      };
    }

    data.vehicles.splice(index, 1);
    touch(data);
    return { ok: true };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json({ ok: true });
});

export default router;
