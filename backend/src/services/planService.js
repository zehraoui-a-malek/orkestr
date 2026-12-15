/**
 * Plan orchestration.
 *
 * The planning engine is pure; this module is the only place that joins it to
 * the database. Both `POST /api/plan/generate` and the issue-reassignment flow
 * go through here, so "regenerate the plan" means exactly one thing in the
 * codebase — including the compliance check that runs right after it.
 */
import { touch } from "../store.js";
import {
  generatePlan,
  generatePlanFIFO,
  comparePlans,
  TIME_MODEL,
} from "./planningEngine.js";
import { checkPreShiftRest, normalizeLog } from "./complianceMonitor.js";
import { vehicleInspectionState } from "./inspectionService.js";

/** Join the vehicle record into each driver so the engine gets `capacity`. */
export function driverViews(data) {
  return data.drivers
    .map((driver) => {
      const vehicle = data.vehicles.find((v) => v.id === driver.vehicleId);
      if (!vehicle) return null;

      // A vehicle with no inspection on file is NOT eligible: the whole point
      // of the checklist is that dispatch waits for a human to sign it off.
      // The admin UI links straight to the inspection form from the warning.
      const inspection = vehicleInspectionState(data, vehicle.id);

      return {
        ...driver,
        capacity: vehicle.capacity,
        vehicleType: vehicle.type,
        vehicleLabel: vehicle.label,
        inspectionScore: inspection.score,
        inspectionPassed: inspection.passed,
        inspectionStatus: inspection.status,
        inspectionReason: inspection.reason,
        eligible: inspection.eligible,
      };
    })
    .filter(Boolean);
}

/** Orders the plan must cover: not delivered, and due on or before periodEnd. */
export function ordersInScope(data, periodEnd) {
  return data.orders.filter((o) => o.status !== "delivered" && o.deadlineDate <= periodEnd);
}

/** Write the plan's assignments back onto the order records. */
function applyPlanToOrders(data, plan) {
  const byId = new Map(data.orders.map((o) => [o.id, o]));

  for (const order of plan.days.flatMap((d) => d.assignments.flatMap((a) => a.orders))) {
    const target = byId.get(order);
    if (!target) continue;
    target.status = "assigned";
  }

  // Anything that was assigned but is no longer in the plan becomes pending
  // again, so the order list never keeps a stale driver id.
  const assignedIds = new Set(plan.days.flatMap((d) => d.assignments.flatMap((a) => a.orders)));
  for (const order of data.orders) {
    if (order.status === "assigned" && !assignedIds.has(order.id)) {
      order.status = "pending";
      order.assignedDriverId = null;
      order.assignedDate = null;
    }
  }

  for (const day of plan.days) {
    for (const assignment of day.assignments) {
      for (const orderId of assignment.orders) {
        const target = byId.get(orderId);
        if (!target) continue;
        target.status = "assigned";
        target.assignedDriverId = assignment.driverId;
        target.assignedDate = day.date;
      }
    }
  }
}

/**
 * Replace the derived "9-hour rest" alerts with the ones the current plan
 * implies. These are pure schedule facts, so they are recomputed — never
 * accumulated — every time the plan changes.
 */
function syncPreShiftAlerts(data, now = new Date()) {
  data.alerts = data.alerts || [];

  const lastActivityByDriver = {};
  for (const driver of data.drivers) {
    const log = normalizeLog(data.statusLogs?.[driver.id]);
    if (log.length) {
      lastActivityByDriver[driver.id] = new Date(log[log.length - 1].at).toISOString();
    }
  }

  const drafts = checkPreShiftRest(data.plan, data.drivers, { lastActivityByDriver });

  // Keep resolved ones (they are history), drop the stale unresolved ones.
  const kept = data.alerts.filter((a) => a.resolved || a.rule !== "pre_shift_rest");

  for (const draft of drafts) {
    const exists = kept.some(
      (a) => !a.resolved && a.driverId === draft.driverId && a.rule === draft.rule && a.date === draft.date
    );
    if (exists) continue;
    kept.push({
      id: `alr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      ...draft,
      source: "plan",
      createdAt: now.toISOString(),
      resolved: false,
      resolvedAt: null,
    });
  }

  data.alerts = kept;
}

/**
 * Generate, persist and explain a plan.
 *
 * Mutates `data` (orders, alerts, plan, activePeriod, dataVersion) and returns
 * the stored plan. Call inside `update()`.
 *
 * @param {object} data
 * @param {object} params
 * @param {string} params.periodStart
 * @param {string} params.periodEnd
 * @param {Array}  [params.pinned]  [{ orderId, driverId, date }]
 */
export function generateAndStore(data, { periodStart, periodEnd, pinned = [] }) {
  const drivers = driverViews(data);
  if (drivers.length === 0) {
    return { error: "No drivers with a valid vehicle — nothing to plan with", status: 400 };
  }

  const inScope = ordersInScope(data, periodEnd);
  const outOfScope = data.orders.filter(
    (o) => o.status !== "delivered" && o.deadlineDate > periodEnd
  ).length;

  if (inScope.length === 0) {
    return { error: "No orders to plan in this period", status: 400 };
  }

  const weights = data.settings?.weights ?? { deadline: 0.6, priority: 0.4 };

  const plan = generatePlan(drivers, inScope, periodStart, periodEnd, weights, { pinned });
  const naive = generatePlanFIFO(drivers, inScope, periodStart, periodEnd);
  const comparison = comparePlans(plan, naive, inScope);

  // Reset the orders covered by this plan before re-applying assignments.
  const byId = new Map(data.orders.map((o) => [o.id, o]));
  for (const order of inScope) {
    const target = byId.get(order.id);
    if (!target) continue;
    target.status = "pending";
    target.assignedDriverId = null;
    target.assignedDate = null;
  }

  // Bump the data version FIRST, then snapshot it into the plan. Snapshotting
  // before the bump would make every freshly generated plan look stale.
  touch(data);

  data.plan = {
    ...plan,
    naive,
    comparison,
    periodStart,
    periodEnd,
    generatedAt: new Date().toISOString(),
    dataVersion: data.meta.dataVersion,
    outOfScope,
  };
  data.activePeriod = { start: periodStart, end: periodEnd };

  applyPlanToOrders(data, plan);
  syncPreShiftAlerts(data);

  return { plan: data.plan };
}

export { TIME_MODEL };
