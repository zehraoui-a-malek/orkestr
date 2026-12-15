/**
 * ============================================================================
 *  Orkestr — driver ratings and rewards
 * ============================================================================
 *
 *  Delivered orders earn stars. The rule is intentionally simple and shown in
 *  the UI, because a reward a driver cannot understand is not a reward:
 *
 *      start at 5 stars
 *      −2  if the delivery missed its deadline
 *      −1  per distinct compliance rule violated that day
 *      −2  if the vehicle failed its inspection at dispatch
 *      floor at 0
 *
 *  Stars aggregate per driver per calendar month. Reward tiers are configured
 *  by the admin and are INFORMATIONAL ONLY: the app records that a tier was
 *  reached; it processes no payment. That boundary is stated in the UI and the
 *  README.
 *
 *  Pure functions; the caller owns persistence.
 */

import { DEFAULT_REWARD_RULES } from "../lib/rewards.js";

export { DEFAULT_REWARD_RULES };

export function monthOf(iso) {
  const value = String(iso || "");
  return /^\d{4}-\d{2}/.test(value) ? value.slice(0, 7) : null;
}

export function currentMonth(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Build/refresh one order's rating.
 *
 * @param {object} order  A delivered order (uses assignedDriverId, assignedDate,
 *                        deadlineDate, deliveredAt).
 * @param {object} context
 * @param {Array}  context.alerts          Compliance alerts in the store.
 * @param {boolean} context.inspectionPassed  Vehicle inspection at dispatch.
 * @param {string} [context.now]           ISO timestamp for the rating.
 * @returns {object|null} rating record, or null when the order has no driver.
 */
export function draftRating(order, { alerts = [], inspectionPassed = true, now = new Date().toISOString() } = {}) {
  if (!order?.assignedDriverId) return null;

  const deliveredDate = String(order.deliveredAt || now).slice(0, 10);
  const assignedDate = order.assignedDate || deliveredDate;
  const late = Boolean(order.deadlineDate && deliveredDate > order.deadlineDate);

  // A violation counts if it happened on the delivery day or on the day the
  // order was planned. We compare rule ids, so one bad day cannot deduct five
  // times for the same rule.
  const violations = [];
  const seenRules = new Set();
  for (const alert of alerts) {
    if (alert.driverId !== order.assignedDriverId) continue;
    const day = alert.date || String(alert.createdAt || "").slice(0, 10);
    if (day !== assignedDate && day !== deliveredDate) continue;
    if (seenRules.has(alert.rule)) continue;
    seenRules.add(alert.rule);
    violations.push({ rule: alert.rule, title: alert.title, date: day });
  }

  let stars = 5;
  const reasons = [];

  if (late) {
    stars -= 2;
    reasons.push({ delta: -2, label: "Delivery missed its deadline" });
  } else {
    reasons.push({ delta: 0, label: "Delivered on time" });
  }

  for (const violation of violations) {
    stars -= 1;
    reasons.push({
      delta: -1,
      label: `${violation.title || violation.rule.replaceAll("_", " ")} during the delivery`,
      rule: violation.rule,
    });
  }
  if (!violations.length) reasons.push({ delta: 0, label: "No compliance rule violated" });

  if (!inspectionPassed) {
    stars -= 2;
    reasons.push({ delta: -2, label: "Vehicle failed its safety inspection at dispatch" });
  }

  stars = Math.max(0, Math.min(5, stars));

  return {
    id: `rat-${order.id}`,
    orderId: order.id,
    orderReference: order.reference || order.id,
    driverId: order.assignedDriverId,
    assignedDate,
    deliveredAt: order.deliveredAt || null,
    month: monthOf(deliveredDate),
    starsEarned: stars,
    maxStars: 5,
    late,
    violations: violations.map((v) => v.rule),
    inspectionPassed: Boolean(inspectionPassed),
    reasons,
    source: "delivery",
    createdAt: now,
  };
}

/**
 * Insert or replace the rating for one order. Mutates `data.deliveryRatings`.
 * Idempotent, so it is safe to call from the order-status route and from the
 * admin "rebuild" action.
 */
export function recordDeliveryRating(data, order, context = {}) {
  data.deliveryRatings = data.deliveryRatings || [];
  const rating = draftRating(order, context);
  if (!rating) return null;

  const index = data.deliveryRatings.findIndex((r) => r.orderId === order.id);
  if (index === -1) data.deliveryRatings.push(rating);
  else data.deliveryRatings[index] = rating;
  return rating;
}

/** Remove a rating when an order is moved back out of "delivered". */
export function clearDeliveryRating(data, orderId) {
  if (!data.deliveryRatings) return;
  data.deliveryRatings = data.deliveryRatings.filter((r) => r.orderId !== orderId);
}

/** Tiers sorted by requirement, with the reached tier and the next one. */
export function rewardProgress(totalStars, rules = []) {
  const sorted = [...rules].sort((a, b) => a.starsRequired - b.starsRequired);
  const reached = [...sorted].reverse().find((r) => totalStars >= r.starsRequired) || null;
  const next = sorted.find((r) => totalStars < r.starsRequired) || null;
  const previous = reached?.starsRequired ?? 0;
  const progress = next
    ? Math.max(0, Math.min(1, (totalStars - previous) / Math.max(1, next.starsRequired - previous)))
    : 1;

  return {
    rules: sorted,
    reached,
    next,
    progress,
    starsToNext: next ? Math.max(0, next.starsRequired - totalStars) : 0,
  };
}

/** One driver's month, from the stored ratings. */
export function summarizeDriverMonth(data, driverId, month = currentMonth()) {
  const ratings = (data.deliveryRatings || []).filter(
    (r) => r.driverId === driverId && (r.month || monthOf(r.deliveredAt)) === month
  );
  const totalStars = ratings.reduce((sum, r) => sum + (r.starsEarned || 0), 0);
  const deliveries = ratings.length;
  const avg = deliveries ? totalStars / deliveries : 0;
  const rules = data.rewardRules?.length ? data.rewardRules : DEFAULT_REWARD_RULES;
  const progress = rewardProgress(totalStars, rules);

  return {
    driverId,
    month,
    totalStars,
    maxPossible: deliveries * 5,
    deliveries,
    averageStars: Math.round(avg * 10) / 10,
    violations: ratings.reduce((sum, r) => sum + (r.violations?.length || 0), 0),
    reached: progress.reached,
    next: progress.next,
    progress: progress.progress,
    starsToNext: progress.starsToNext,
    recent: [...ratings]
      .sort((a, b) => String(b.deliveredAt || "").localeCompare(String(a.deliveredAt || "")))
      .slice(0, 8),
  };
}

/** Everyone, for the admin leaderboard. */
export function leaderboard(data, month = currentMonth()) {
  return (data.drivers || [])
    .map((driver) => {
      const summary = summarizeDriverMonth(data, driver.id, month);
      return {
        driverId: driver.id,
        driverName: driver.name,
        providerId: driver.providerId ?? null,
        providerName:
          data.providers?.find((p) => p.id === driver.providerId)?.name ?? "No provider",
        ...summary,
      };
    })
    .sort(
      (a, b) =>
        b.totalStars - a.totalStars ||
        b.averageStars - a.averageStars ||
        String(a.driverName).localeCompare(String(b.driverName))
    );
}
