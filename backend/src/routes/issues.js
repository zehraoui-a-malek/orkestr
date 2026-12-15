/**
 * Driver-reported issues, and the reassignment workflow that replaces the
 * dispatcher's phone call.
 *
 * The shape of the flow:
 *
 *   driver reports  →  issue appears in the feed (SSE)  →  admin acknowledges
 *                   →  admin picks a replacement (same provider first)
 *                   →  POST /:id/reassign regenerates the plan with the
 *                      affected orders pinned to that driver
 *
 * Reporting or acknowledging an issue does NOT bump `dataVersion`: neither
 * changes the plan. Only the reassignment does, because it actually moves
 * orders.
 */
import { Router } from "express";
import { read, update } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { daysBetween, todayISO } from "../lib/dates.js";
import { generateAndStore } from "../services/planService.js";
import {
  affectedOrdersFor,
  suggestionsFor,
  decorateIssue,
} from "../services/issueService.js";

const router = Router();
router.use(authenticate);

export const ISSUE_TYPES = [
  "unavailable",
  "sick",
  "vehicle_breakdown",
  "personal_emergency",
  "other",
];

/* ========================================================================== */
/*  Driver side                                                                */
/* ========================================================================== */

/**
 * POST /api/issues
 * body: { affectedDate?, affectedOrderIds?, type, note? }
 *
 * A driver can only report an issue about themselves: the id comes from the
 * token, never from the body.
 */
router.post("/", requireRole("driver"), async (req, res) => {
  const body = req.body || {};
  const driverId = req.user.driverId;
  if (!driverId) return res.status(404).json({ error: "No driver profile linked to this account" });

  const type = String(body.type || "");
  if (!ISSUE_TYPES.includes(type)) {
    return res.status(400).json({ error: `type must be one of: ${ISSUE_TYPES.join(", ")}` });
  }

  const affectedDate = body.affectedDate || todayISO();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(affectedDate))) {
    return res.status(400).json({ error: "affectedDate must be YYYY-MM-DD" });
  }
  const offset = daysBetween(todayISO(), affectedDate);
  if (offset < 0 || offset > 6) {
    return res.status(400).json({ error: "You can only report an issue for the next 7 days" });
  }

  const affectedOrderIds = Array.isArray(body.affectedOrderIds)
    ? [...new Set(body.affectedOrderIds.map(String))]
    : [];

  const result = await update((data) => {
    const driver = data.drivers.find((d) => d.id === driverId);
    if (!driver) return { error: "No driver profile linked to this account", status: 404 };

    // If specific orders are named, they must actually be the driver's.
    if (affectedOrderIds.length) {
      const notMine = affectedOrderIds.filter((id) => {
        const order = data.orders.find((o) => o.id === id);
        return !order || order.assignedDriverId !== driverId;
      });
      if (notMine.length) {
        return { error: "You can only report issues on your own assigned orders", status: 403 };
      }
    }

    data.issues = data.issues || [];
    const issue = {
      id: `iss-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      driverId,
      affectedDate,
      affectedOrderIds,
      type,
      note: String(body.note || "").slice(0, 500),
      status: "reported",
      reportedAt: new Date().toISOString(),
    };
    data.issues.push(issue);
    // No touch(): the plan itself has not changed.
    return { issue: decorateIssue(data, issue) };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.status(201).json(result.issue);
});

/* ========================================================================== */
/*  Admin / dispatcher side                                                    */
/* ========================================================================== */

/** GET /api/issues?status=open|reported|acknowledged|resolved */
router.get("/", requireRole("admin", "dispatcher"), async (req, res) => {
  const data = await read();
  const wanted = req.query.status;
  let issues = [...(data.issues || [])];

  if (wanted === "open") issues = issues.filter((i) => i.status !== "resolved");
  else if (wanted) issues = issues.filter((i) => i.status === wanted);

  issues.sort((a, b) => String(b.reportedAt).localeCompare(String(a.reportedAt)));
  res.json(issues.map((issue) => decorateIssue(data, issue)));
});

/** PUT /api/issues/:id/acknowledge */
router.put("/:id/acknowledge", requireRole("admin", "dispatcher"), async (req, res) => {
  const result = await update((data) => {
    const issue = (data.issues || []).find((i) => i.id === req.params.id);
    if (!issue) return { error: "Issue not found", status: 404 };
    if (issue.status === "reported") {
      issue.status = "acknowledged";
      issue.acknowledgedAt = new Date().toISOString();
      issue.acknowledgedBy = req.user.name || req.user.email;
    }
    return { issue: decorateIssue(data, issue) };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json(result.issue);
});

/**
 * POST /api/issues/:id/reassign
 * body: { newDriverId }
 *
 * Pins the affected orders to the replacement driver and regenerates the plan
 * for the same period. The engine is not bypassed: capacity, legal hours and
 * availability are still enforced, and anything that no longer fits comes back
 * as `warnings` instead of a silently illegal assignment.
 */
router.post("/:id/reassign", requireRole("admin", "dispatcher"), async (req, res) => {
  const newDriverId = req.body?.newDriverId;
  if (!newDriverId) return res.status(400).json({ error: "newDriverId is required" });

  const result = await update((data) => {
    const issue = (data.issues || []).find((i) => i.id === req.params.id);
    if (!issue) return { error: "Issue not found", status: 404 };
    if (issue.status === "resolved") return { error: "This issue is already resolved", status: 409 };

    const plan = data.plan;
    if (!plan) return { error: "Generate a plan before reassigning work", status: 400 };

    const replacement = data.drivers.find((d) => d.id === newDriverId);
    if (!replacement) return { error: "Replacement driver not found", status: 404 };
    if (replacement.id === issue.driverId) {
      return { error: "Pick a different driver from the one who reported the issue", status: 400 };
    }

    const affected = affectedOrdersFor(data, issue);
    if (!affected.length) {
      return { error: "This driver has no orders on that day to reassign", status: 400 };
    }

    // If the whole day is affected, take the reporter off the road entirely so
    // the engine does not hand them new work. A partial issue keeps them on
    // the remaining stops.
    if (!issue.affectedOrderIds?.length) {
      const reporter = data.drivers.find((d) => d.id === issue.driverId);
      if (reporter) {
        reporter.availability = reporter.availability || {};
        reporter.availability[issue.affectedDate] = false;
      }
    }

    const generated = generateAndStore(data, {
      periodStart: plan.periodStart,
      periodEnd: plan.periodEnd,
      pinned: affected.map((orderId) => ({
        orderId,
        driverId: newDriverId,
        date: issue.affectedDate,
      })),
    });

    if (generated.error) return generated;

    const warnings = generated.plan.unassigned
      .filter((u) => affected.includes(u.orderId))
      .map((u) => `${u.orderId}: ${u.reason}`);

    issue.status = "resolved";
    issue.resolvedAt = new Date().toISOString();
    issue.resolvedBy = req.user.name || req.user.email;
    issue.replacementDriverId = newDriverId;
    issue.reassignedOrderIds = affected;

    return {
      issue: decorateIssue(data, issue),
      plan: generated.plan,
      warnings,
    };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json(result);
});

export default router;
