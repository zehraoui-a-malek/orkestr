/** Dashboard KPIs. One call so the dashboard does not fan out five requests. */
import { Router } from "express";
import { read } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = Router();
router.use(authenticate);

router.get("/", requireRole("admin", "dispatcher"), async (req, res) => {
  const data = await read();
  const plan = data.plan;
  const period = plan ? { start: plan.periodStart, end: plan.periodEnd } : data.activePeriod;

  // "In period" means the order's deadline falls inside the active planning
  // window. Bounding both ends keeps this number identical to the dashboard
  // charts, which filter the same way.
  const inPeriod = data.orders.filter(
    (o) => o.deadlineDate >= period.start && o.deadlineDate <= period.end
  );
  const byStatus = { pending: 0, assigned: 0, delivered: 0 };
  for (const order of data.orders) {
    byStatus[order.status] = (byStatus[order.status] || 0) + 1;
  }

  res.json({
    period,
    hasPlan: Boolean(plan),
    stale: plan ? plan.dataVersion !== data.meta.dataVersion : false,
    generatedAt: plan?.generatedAt ?? null,
    orders: {
      total: data.orders.length,
      inPeriod: inPeriod.length,
      pending: byStatus.pending,
      assigned: byStatus.assigned,
      delivered: byStatus.delivered,
      unassigned: plan?.unassigned?.length ?? 0,
    },
    drivers: {
      total: data.drivers.length,
      availableToday: data.drivers.filter(
        (d) => d.availability?.[period.start] !== false
      ).length,
    },
    fleet: {
      vehicles: data.vehicles.length,
      capacity: data.vehicles.reduce((sum, v) => sum + v.capacity, 0),
    },
    utilization: plan?.metrics?.utilization ?? 0,
    weights: data.settings?.weights ?? { deadline: 0.6, priority: 0.4 },
    comparison: plan?.comparison ?? null,
  });
});

export default router;
