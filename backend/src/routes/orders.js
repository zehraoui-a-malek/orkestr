/**
 * Orders ("commandes").
 *
 * Admin and dispatcher share the same CRUD. Drivers get a separate, strictly
 * scoped view: `GET /api/orders/mine` filters by the driverId in their token,
 * so even a forged request cannot read another driver's deliveries.
 */
import { Router } from "express";
import { read, update, touch } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { PRIORITIES } from "../lib/data.js";
import { todayISO } from "../lib/dates.js";
import { latestInspection, summarizeInspection } from "../services/inspectionService.js";
import { recordDeliveryRating, clearDeliveryRating } from "../services/rewardsService.js";

const router = Router();
router.use(authenticate);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function validateOrder(body, { partial = false } = {}) {
  const errors = [];
  if (!partial || body.destination !== undefined) {
    if (!body.destination || !String(body.destination).trim()) errors.push("destination is required");
  }
  if (!partial || body.size !== undefined) {
    const size = Number(body.size);
    if (!Number.isFinite(size) || size <= 0) errors.push("size must be a positive number");
    if (size > 5000) errors.push("size cannot exceed 5000");
  }
  if (!partial || body.priority !== undefined) {
    if (!PRIORITIES.includes(body.priority)) errors.push("priority must be High, Medium or Low");
  }
  if (!partial || body.deadlineDate !== undefined) {
    if (!ISO_DATE.test(String(body.deadlineDate))) errors.push("deadlineDate must be YYYY-MM-DD");
  }
  return errors;
}

/** GET /api/orders — all orders, optionally filtered by status/date. */
router.get("/", requireRole("admin", "dispatcher"), async (req, res) => {
  const data = await read();
  let orders = data.orders;

  if (req.query.status) orders = orders.filter((o) => o.status === req.query.status);
  if (req.query.driverId) orders = orders.filter((o) => o.assignedDriverId === req.query.driverId);

  // Newest deadline first is the most useful default for a dispatcher.
  orders = [...orders].sort((a, b) =>
    a.deadlineDate === b.deadlineDate
      ? a.reference.localeCompare(b.reference)
      : a.deadlineDate.localeCompare(b.deadlineDate)
  );

  res.json(orders);
});

/** GET /api/orders/mine — the signed-in driver's own deliveries only. */
router.get("/mine", requireRole("driver"), async (req, res) => {
  if (!req.user.driverId) return res.status(403).json({ error: "No driver profile linked to this account" });

  const data = await read();
  const orders = data.orders
    .filter((o) => o.assignedDriverId === req.user.driverId)
    .sort((a, b) => (a.assignedDate || "").localeCompare(b.assignedDate || ""));

  res.json(orders);
});

router.post("/", requireRole("admin", "dispatcher"), async (req, res) => {
  const body = req.body || {};
  const errors = validateOrder(body);
  if (errors.length) return res.status(400).json({ error: errors.join("; ") });

  const order = await update((data) => {
    const nextNumber = data.orders.length + 1;
    const record = {
      id: `ord-${Date.now().toString(36)}`,
      reference: body.reference || `CMD-${String(nextNumber).padStart(3, "0")}`,
      destination: String(body.destination).trim(),
      size: Number(body.size),
      priority: body.priority,
      deadlineDate: body.deadlineDate,
      status: "pending",
      assignedDriverId: null,
      assignedDate: null,
      createdAt: new Date().toISOString(),
    };
    data.orders.push(record);
    touch(data);
    return record;
  });

  res.status(201).json(order);
});

router.put("/:id", requireRole("admin", "dispatcher"), async (req, res) => {
  const body = req.body || {};
  const errors = validateOrder(body, { partial: true });
  if (errors.length) return res.status(400).json({ error: errors.join("; ") });

  const result = await update((data) => {
    const order = data.orders.find((o) => o.id === req.params.id);
    if (!order) return { error: "Order not found", status: 404 };
    if (order.status === "delivered" && body.status !== "delivered") {
      return { error: "A delivered order cannot be edited", status: 409 };
    }

    if (body.destination !== undefined) order.destination = String(body.destination).trim();
    if (body.size !== undefined) order.size = Number(body.size);
    if (body.priority !== undefined) order.priority = body.priority;
    if (body.deadlineDate !== undefined) order.deadlineDate = body.deadlineDate;
    if (body.reference !== undefined) order.reference = String(body.reference).trim();

    touch(data);
    return { order };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json(result.order);
});

router.delete("/:id", requireRole("admin", "dispatcher"), async (req, res) => {
  const result = await update((data) => {
    const index = data.orders.findIndex((o) => o.id === req.params.id);
    if (index === -1) return { error: "Order not found", status: 404 };

    data.orders.splice(index, 1);
    touch(data);
    return { ok: true };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json({ ok: true });
});

/**
 * PUT /api/orders/:id/status
 * A driver may only mark their OWN assigned order as delivered. Admin and
 * dispatcher may move an order between pending / assigned / delivered.
 */
router.put("/:id/status", async (req, res) => {
  const { status } = req.body || {};
  const allowed = ["pending", "assigned", "delivered"];
  if (!allowed.includes(status)) {
    return res.status(400).json({ error: `status must be one of ${allowed.join(", ")}` });
  }

  const result = await update((data) => {
    const order = data.orders.find((o) => o.id === req.params.id);
    if (!order) return { error: "Order not found", status: 404 };

    if (req.user.role === "driver") {
      // Server-side ownership check — not a UI concern.
      if (order.assignedDriverId !== req.user.driverId) {
        return { error: "You can only update your own deliveries", status: 403 };
      }
      if (status !== "delivered") {
        return { error: "Drivers can only mark a delivery as delivered", status: 403 };
      }
    } else if (req.user.role !== "admin" && req.user.role !== "dispatcher") {
      return { error: "Forbidden", status: 403 };
    }

    order.status = status;
    if (status === "delivered") {
      order.deliveredAt = new Date().toISOString();

      // Rate the delivery from the same facts the admin can inspect: the
      // deadline, the driver's alerts for that day, and the vehicle's
      // inspection at dispatch.
      const driver = data.drivers.find((d) => d.id === order.assignedDriverId);
      const vehicle = driver
        ? data.vehicles.find((v) => v.id === driver.vehicleId)
        : null;
      const inspection = vehicle
        ? summarizeInspection(latestInspection(data.inspections, vehicle.id))
        : null;
      recordDeliveryRating(data, order, {
        alerts: data.alerts || [],
        inspectionPassed: inspection ? inspection.passed : false,
      });
    }
    if (status === "pending") {
      order.assignedDriverId = null;
      order.assignedDate = null;
      clearDeliveryRating(data, order.id);
    }
    touch(data);
    return { order };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json(result.order);
});

export default router;
