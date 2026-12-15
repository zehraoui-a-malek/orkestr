/**
 * ============================================================================
 *  Orkestr — planning engine
 * ============================================================================
 *
 *  This file is the product. Everything else is CRUD around it.
 *
 *  It is deliberately written as a set of pure functions with no database,
 *  no HTTP and no clock access, so it can be unit-tested in isolation and
 *  explained line by line in a presentation:
 *
 *      generatePlan(drivers, orders, periodStart, periodEnd, weights)
 *
 *  ---------------------------------------------------------------------------
 *  THE PROBLEM
 *  ---------------------------------------------------------------------------
 *  We have a set of orders, each with a destination, a size, a priority and a
 *  deadline inside the planning period. We have a set of drivers, each with a
 *  vehicle of limited capacity, a legal daily driving limit, and a day-by-day
 *  availability calendar.
 *
 *  We must produce, for every day of the period, which driver delivers which
 *  orders and in which order — without ever overloading a vehicle, exceeding
 *  a legal limit, or using a driver who is unavailable that day.
 *
 *  ---------------------------------------------------------------------------
 *  THE METHOD (and why it is not a VRP solver)
 *  ---------------------------------------------------------------------------
 *  A full vehicle-routing solver needs real road distances, time windows and
 *  a lot of compute. We have none of that in this phase, so we use a scoped
 *  greedy heuristic with four rules, applied in this order:
 *
 *   1. URGENCY FIRST.   Orders are ranked by a weighted score of
 *                       (deadline urgency × wDeadline) + (priority × wPriority).
 *                       The two weights are configurable by the admin, so the
 *                       company can say "we care more about deadlines than
 *                       about priority" and the plan changes accordingly.
 *
 *   2. JUST-IN-TIME PLACEMENT.
 *                       Each order is placed on the LATEST day it can still
 *                       meet its deadline (spilling to earlier days only when
 *                       that day is full). Front-loading everything onto day 1
 *                       would technically satisfy every deadline, but it
 *                       produces a useless plan: day 1 is impossible, days 4-7
 *                       are empty. Scheduling just-in-time keeps slack, spreads
 *                       the load across the horizon, and leaves early capacity
 *                       free for the orders that really are urgent.
 *
 *   3. BEST-FIT DRIVER.
 *                       Among the drivers who can legally take the order that
 *                       day, we pick the one with the most remaining capacity
 *                       and hours, with a bonus for a driver already going to
 *                       that wilaya (route consolidation) and a small bonus for
 *                       a better compliance score.
 *
 *   4. NEVER FORCE IT.
 *                       If no driver can take an order within the period, the
 *                       order is returned as `unassigned` with a human reason.
 *                       Silently producing an illegal plan would be worse than
 *                       admitting the fleet is too small — and the unassigned
 *                       list is exactly what a dispatcher needs to see.
 *
 *  ---------------------------------------------------------------------------
 *  THE TIME MODEL (stated in the UI, because prospects always ask)
 *  ---------------------------------------------------------------------------
 *  There is no GPS, no routing engine and no road-distance data in this phase.
 *  We therefore estimate the cost of a stop as:
 *
 *      travel  = 45 min  every time the destination wilaya changes
 *      service = 25 min  handling, plus 30 min per 1000 units of load
 *
 *  It is a crude model on purpose: it is explainable, it makes heavy loads
 *  cost more than light ones, and it makes route consolidation (several stops
 *  in the same wilaya) genuinely cheaper — which is the behaviour we want the
 *  algorithm to have. When real distance data arrives, only this block and
 *  `travelMinutes` / `serviceMinutes` need to change.
 */

import { daysBetween, eachDay } from "../lib/dates.js";
import { coordOf, haversineKm, DEPOT } from "../lib/geo.js";

/* ========================================================================== */
/*  Constants                                                                  */
/* ========================================================================== */

/** Numeric contribution of each priority level to the ranking score. */
export const PRIORITY_SCORE = { High: 1, Medium: 0.5, Low: 0 };

/**
 * The time model. Exported so the UI can display exactly the same numbers it
 * is being planned with, instead of a hardcoded copy that can drift.
 */
export const TIME_MODEL = {
  /** Minutes spent handling one stop (parking, unloading, signature). */
  serviceMinutes: 25,
  /** Additional handling minutes per 1000 units of load. */
  minutesPer1000Units: 30,
  /** Travel time whenever the destination wilaya changes. */
  travelMinutesPerWilayaChange: 45,
  /** Every route starts at 08:00. */
  dayStartMinutes: 8 * 60,
};

/* ========================================================================== */
/*  Time estimation                                                            */
/* ========================================================================== */

/** Travel cost of moving to a new wilaya. Same wilaya → 0. */
export function travelMinutes(isNewWilaya) {
  return isNewWilaya ? TIME_MODEL.travelMinutesPerWilayaChange : 0;
}

/** Handling cost of a single order. */
export function serviceMinutes(order) {
  return TIME_MODEL.serviceMinutes + (order.size / 1000) * TIME_MODEL.minutesPer1000Units;
}

/* ========================================================================== */
/*  Helpers                                                                    */
/* ========================================================================== */

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

function toMinutesLabel(minutesFromMidnight) {
  const h = Math.floor(minutesFromMidnight / 60);
  const m = Math.round(minutesFromMidnight % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Turn the two admin sliders into weights that sum to 1.
 * If both are zero we fall back to an even split rather than dividing by zero.
 */
export function normalizeWeights(weights) {
  const deadline = Math.max(0, Number(weights?.deadline ?? 0.6));
  const priority = Math.max(0, Number(weights?.priority ?? 0.4));
  const total = deadline + priority;
  if (total <= 0) return { deadline: 0.5, priority: 0.5 };
  return { deadline: deadline / total, priority: priority / total };
}

/**
 * Ranking score for one order. Higher = planned earlier.
 *
 *   deadlineUrgency : 1 for "due on the first day of the period",
 *                     0 for "due on the last day".
 *   priorityScore   : High 1 · Medium 0.5 · Low 0.
 *
 * The admin's weights decide how those two are traded off. With the default
 * 0.6 / 0.4, a Low-priority order due today (0.6) still beats a High-priority
 * order due on the last day (0.4) — which is the sane default for a fleet.
 */
export function scoreOrder(order, periodStart, periodEnd, weights) {
  const w = normalizeWeights(weights);
  const span = Math.max(1, daysBetween(periodStart, periodEnd));
  const daysToDeadline = daysBetween(periodStart, order.deadlineDate);
  const deadlineUrgency = 1 - clamp(daysToDeadline / span, 0, 1);
  const priorityScore = PRIORITY_SCORE[order.priority] ?? 0;
  return w.deadline * deadlineUrgency + w.priority * priorityScore;
}

/**
 * Sort orders by the ranking score, with deterministic tie-breakers so that
 * two runs over the same data always produce the same plan.
 *
 * The tie-breakers are deliberately PRIORITY-NEUTRAL. If a same-score tie were
 * broken by priority, then an admin who sets the priority weight to zero would
 * still get priority-ordered plans — the slider would be decorative. With a
 * neutral tie-break, "deadline weight = 100%" really does mean "I do not care
 * about priority", and the resulting plan shows it.
 */
export function rankOrders(orders, periodStart, periodEnd, weights) {
  return [...orders].sort((a, b) => {
    const diff = scoreOrder(b, periodStart, periodEnd, weights) - scoreOrder(a, periodStart, periodEnd, weights);
    if (Math.abs(diff) > 1e-9) return diff;
    // Same score → the tighter deadline first (harmless: same-day orders tie here).
    if (a.deadlineDate !== b.deadlineDate) return a.deadlineDate < b.deadlineDate ? -1 : 1;
    // Then the heavier order, then the id — pure determinism, no hidden priority.
    if (a.size !== b.size) return b.size - a.size;
    return String(a.id).localeCompare(String(b.id));
  });
}

/* ========================================================================== */
/*  Working state                                                              */
/* ========================================================================== */

/**
 * Mutable state for one (driver, day) pair while the plan is being built.
 * This is internal to the engine — it never leaves this file.
 */
function createLoad() {
  return {
    size: 0,                                   // units loaded so far
    minutes: 0,                                // driving + handling minutes used
    clock: TIME_MODEL.dayStartMinutes,         // current time on the route
    lastWilaya: null,                          // for the travel heuristic
    wilayas: new Set(),                        // for the consolidation bonus
    stops: [],                                 // { order, eta }
  };
}

/** Can this driver legally take this order on top of what they already carry? */
function canTake(load, driver, order) {
  if (load.size + order.size > driver.capacity) return false;
  const isNewWilaya = order.destination !== load.lastWilaya;
  const needed = load.minutes + travelMinutes(isNewWilaya) + serviceMinutes(order);
  if (needed > driver.maxDailyHours * 60) return false;
  return true;
}

/** Commit an order to a load and return the stop that was created. */
function commit(load, driver, order) {
  const isNewWilaya = order.destination !== load.lastWilaya;
  const travel = travelMinutes(isNewWilaya);
  const service = serviceMinutes(order);

  load.clock += travel;
  const eta = load.clock;      // arrival time at the customer
  load.clock += service;

  load.minutes = load.clock - TIME_MODEL.dayStartMinutes;
  load.size += order.size;
  load.wilayas.add(order.destination);
  load.lastWilaya = order.destination;

  const stop = {
    order,
    eta,
    departure: eta + service,
    travelMinutes: travel,
    serviceMinutes: service,
    newWilaya: isNewWilaya,
  };
  load.stops.push(stop);
  return stop;
}

/**
 * How attractive is this driver for this order, on this day?
 * Returns a number in roughly [0, 1.5]; higher is better.
 */
function driverScore(load, driver, order) {
  const capacitySlack = (driver.capacity - load.size - order.size) / driver.capacity;
  const isNewWilaya = order.destination !== load.lastWilaya;
  const needed = travelMinutes(isNewWilaya) + serviceMinutes(order);
  const timeSlack = (driver.maxDailyHours * 60 - load.minutes - needed) / (driver.maxDailyHours * 60);
  const sameWilaya = load.wilayas.has(order.destination) ? 1 : 0;
  const compliance = clamp(Number(driver.complianceScore ?? 100) / 100, 0, 1);

  // Capacity and hours dominate; consolidation and compliance break ties.
  return 0.40 * capacitySlack + 0.30 * timeSlack + 0.20 * sameWilaya + 0.10 * compliance;
}

/** Is the driver marked available on this date? (missing key = available) */
function isAvailable(driver, date) {
  const calendar = driver.availability || {};
  return calendar[date] !== false;
}

/**
 * Dispatch eligibility. The vehicle must have a passing safety inspection; a
 * failed or expired one removes the driver from every candidate list, exactly
 * like an unavailable day. Missing inspection data is treated as eligible by
 * the engine, but the caller (`driverViews`) only does that when the vehicle
 * predates the inspection feature — new vehicles are blocked by the API.
 */
function isEligible(driver) {
  return driver.eligible !== false;
}

/* ========================================================================== */
/*  Stop sequencing                                                            */
/* ========================================================================== */

/**
 * Reorder one driver-day's stops by proximity, starting from the depot.
 *
 * Why this exists: the engine places orders one at a time in urgency order, so
 * a driver can end up with a route that zig-zags across the country — Alger,
 * then Oran, then back to Blida. The set of stops is fine; only their order is
 * silly. We do it in two cheap passes:
 *
 *   1. greedy nearest-neighbour — group stops that are near each other, and
 *      never drive past a stop to reach a farther one;
 *   2. 2-opt — repeatedly reverse a segment when that shortens the round trip,
 *      which removes the "out and back" tails greedy can leave behind.
 *
 * This is deliberately NOT a TSP solver. It is O(n²) on a handful of stops,
 * explainable in one sentence, and it can only ever be an improvement in the
 * metric we actually care about — see the guard in `optimiseLoad`.
 */
export function resequenceStops(stops) {
  if (stops.length < 2) return null;

  const greedy = nearestNeighbour(stops);
  const refined = twoOpt(greedy);

  // Re-chain the clock over each candidate. Travel is 0 inside the same
  // wilaya, so grouping stops by wilaya is what makes a route cheaper.
  const greedyResult = chain(greedy);
  const refinedResult = chain(refined);

  // Prefer fewer minutes; break ties on the shorter geometric tour. If 2-opt
  // somehow costs a minute (it should not, but flat per-wilaya travel can make
  // ties odd), the nearest-neighbour route wins and nothing regresses.
  if (
    refinedResult.minutes < greedyResult.minutes ||
    (refinedResult.minutes === greedyResult.minutes &&
      tourDistance(refined) <= tourDistance(greedy))
  ) {
    return refinedResult;
  }
  return greedyResult;
}

/** Greedy nearest-neighbour ordering from the depot. */
function nearestNeighbour(stops) {
  const remaining = [...stops];
  const ordered = [];
  let cursor = DEPOT;

  while (remaining.length > 0) {
    let bestIndex = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const distance = haversineKm(cursor, coordOf(remaining[i].order.destination));
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = i;
      }
    }
    const [stop] = remaining.splice(bestIndex, 1);
    ordered.push(stop);
    cursor = coordOf(stop.order.destination);
  }

  return ordered;
}

/** Total round-trip distance (depot → stops → depot) for an ordering. */
function tourDistance(stops) {
  let total = 0;
  let cursor = DEPOT;
  for (const stop of stops) {
    const next = coordOf(stop.order.destination);
    total += haversineKm(cursor, next);
    cursor = next;
  }
  return total + haversineKm(cursor, DEPOT);
}

/**
 * Classic 2-opt: reverse a segment whenever that shortens the tour.
 * Converges in a few passes for a handful of stops.
 */
function twoOpt(stops) {
  let best = [...stops];
  let bestDistance = tourDistance(best);
  let improved = true;

  while (improved) {
    improved = false;
    for (let i = 0; i < best.length - 1; i++) {
      for (let j = i + 1; j < best.length; j++) {
        const candidate = [
          ...best.slice(0, i),
          ...best.slice(i, j + 1).reverse(),
          ...best.slice(j + 1),
        ];
        const distance = tourDistance(candidate);
        if (distance + 1e-9 < bestDistance) {
          best = candidate;
          bestDistance = distance;
          improved = true;
        }
      }
    }
  }

  return best;
}

/** Turn an ordering into timed stops and a total duration. */
function chain(ordered) {
  let clock = TIME_MODEL.dayStartMinutes;
  let lastWilaya = null;
  const resequenced = ordered.map((stop) => {
    const travel = travelMinutes(stop.order.destination !== lastWilaya);
    clock += travel;
    const eta = clock;
    clock += stop.serviceMinutes;
    lastWilaya = stop.order.destination;
    return {
      ...stop,
      eta,
      departure: eta + stop.serviceMinutes,
      travelMinutes: travel,
      newWilaya: travel > 0,
    };
  });

  return { stops: resequenced, minutes: clock - TIME_MODEL.dayStartMinutes };
}

/**
 * Apply the resequenced route to a load, but only if it is not longer.
 *
 * The guard matters: capacity and legal hours were checked against the
 * insertion-order route. Accepting a route that somehow costs more minutes
 * could push the day over the legal limit, so a tie or a regression keeps the
 * original order. Legal limits always win over prettiness.
 */
function optimiseLoad(load) {
  if (load.stops.length < 2) return;
  const better = resequenceStops(load.stops);
  if (!better || better.minutes > load.minutes) return;
  load.stops = better.stops;
  load.minutes = better.minutes;
  load.clock = TIME_MODEL.dayStartMinutes + better.minutes;
  load.lastWilaya = load.stops[load.stops.length - 1].order.destination;
}

/** Serialise a load's stops for the API (and for the live map). */
function serializeStops(load) {
  return load.stops.map((stop, index) => {
    const point = coordOf(stop.order.destination);
    return {
      sequence: index + 1,
      orderId: stop.order.id,
      wilaya: stop.order.destination,
      eta: toMinutesLabel(stop.eta),
      arrivalMinutes: stop.eta,
      departureMinutes: stop.departure,
      travelMinutes: stop.travelMinutes,
      serviceMinutes: stop.serviceMinutes,
      lat: point.lat,
      lng: point.lng,
    };
  });
}

/* ========================================================================== */
/*  Reasons shown in the UI                                                    */
/* ========================================================================== */

/**
 * Build the "why was this order given to this driver on this day" explanation.
 * These strings are rendered in the tooltip on every assignment, because a
 * plan nobody trusts is a plan nobody uses.
 */
function buildReasons(order, dayIndex, daysUntilDeadline, candidateCount, chosen, sameWilaya) {
  const reasons = [];

  reasons.push(
    daysUntilDeadline === 0
      ? `${order.priority} priority · deadline on this delivery day`
      : `${order.priority} priority · due in ${daysUntilDeadline} day${daysUntilDeadline > 1 ? "s" : ""}`
  );

  reasons.push(
    daysUntilDeadline === 0
      ? "Placed on its deadline day — no later slot allowed"
      : `Placed ${daysUntilDeadline} day${daysUntilDeadline > 1 ? "s" : ""} before its deadline — latest free slot, keeps early days free for urgent orders`
  );

  reasons.push(
    candidateCount === 1
      ? "Only legal driver available that day"
      : `Chosen over ${candidateCount - 1} other legal driver${candidateCount - 1 > 1 ? "s" : ""} — most remaining capacity and hours`
  );

  if (sameWilaya) reasons.push(`Route already serves ${order.destination} that day — travel time saved`);
  if (chosen.complianceScore < 70) reasons.push(`Compliance score is low (${chosen.complianceScore}) — flagged for review`);

  return reasons;
}

/* ========================================================================== */
/*  The engine                                                                 */
/* ========================================================================== */

/**
 * Build an optimized day-by-day, driver-by-driver plan.
 *
 * @param {Array}  drivers     Driver records. Each must carry `capacity` and
 *                             `maxDailyHours` (the caller joins Vehicle data in),
 *                             plus `availability: { "YYYY-MM-DD": boolean }`.
 * @param {Array}  orders      Orders with { id, destination, size, priority, deadlineDate }.
 * @param {string} periodStart ISO date, inclusive.
 * @param {string} periodEnd   ISO date, inclusive.
 * @param {object} weights     { deadline, priority } — admin-configurable.
 * @param {object} [options]   { pinned: [{ orderId, driverId, date }] } — orders
 *                             the dispatcher has forced onto a specific driver
 *                             and day (used when reassigning after an issue).
 * @returns {{periodStart, periodEnd, days, unassigned, metrics}}
 */
export function generatePlan(drivers, orders, periodStart, periodEnd, weights, options = {}) {
  const ranked = rankOrders(orders, periodStart, periodEnd, weights);
  const dates = eachDay(periodStart, periodEnd);
  const pinnedByOrder = new Map(
    (options.pinned || []).map((pin) => [pin.orderId, pin])
  );

  // One load per (driver, date). Created lazily so unused days cost nothing.
  const loads = new Map();
  const key = (driverId, date) => `${driverId}|${date}`;
  const getLoad = (driverId, date) => {
    const k = key(driverId, date);
    if (!loads.has(k)) loads.set(k, createLoad());
    return loads.get(k);
  };

  const unassigned = [];
  const assignmentMeta = [];   // parallel info for reasons, keyed by order id

  for (const order of ranked) {
    let placed = null;

    /* ---- pinned orders (dispatcher reassignment after a reported issue) ---- */
    const pin = pinnedByOrder.get(order.id);
    if (pin) {
      const driver = drivers.find((d) => d.id === pin.driverId);
      const dayIdx = dates.indexOf(pin.date);

      if (!driver || dayIdx === -1) {
        unassigned.push({
          orderId: order.id,
          reason: "Pinned to a driver or day that is not part of this plan",
        });
        continue;
      }

      if (!isEligible(driver)) {
        unassigned.push({
          orderId: order.id,
          reason: `Pinned to ${driver.name}, but their vehicle failed the safety inspection`,
        });
        continue;
      }

      const load = getLoad(driver.id, pin.date);
      if (!isAvailable(driver, pin.date)) {
        unassigned.push({
          orderId: order.id,
          reason: `Pinned to ${driver.name}, who is unavailable on ${pin.date}`,
        });
        continue;
      }
      if (!canTake(load, driver, order)) {
        unassigned.push({
          orderId: order.id,
          reason: `Pinned to ${driver.name}, but that route has no room left on ${pin.date}`,
        });
        continue;
      }

      const stop = commit(load, driver, order);
      placed = {
        driver,
        date: pin.date,
        dayIdx,
        candidateCount: 1,
        sameWilaya: load.wilayas.size > 0 && load.wilayas.has(order.destination),
        stop,
        pinned: true,
      };
    }

    // Just-in-time: try the deadline day first, then walk backwards.
    const deadlineIdx = Math.min(
      Math.max(0, daysBetween(periodStart, order.deadlineDate)),
      dates.length - 1
    );

    for (let dayIdx = deadlineIdx; dayIdx >= 0 && !placed; dayIdx--) {
      const date = dates[dayIdx];
      const candidates = [];

      for (const driver of drivers) {
        if (!isEligible(driver)) continue;
        if (!isAvailable(driver, date)) continue;
        const load = getLoad(driver.id, date);
        if (!canTake(load, driver, order)) continue;
        candidates.push({ driver, load, score: driverScore(load, driver, order) });
      }

      if (candidates.length === 0) continue;

      candidates.sort((a, b) => b.score - a.score);
      const best = candidates[0];
      const sameWilaya = best.load.wilayas.has(order.destination);
      const stop = commit(best.load, best.driver, order);

      placed = {
        driver: best.driver,
        date,
        dayIdx,
        candidateCount: candidates.length,
        sameWilaya,
        stop,
      };
    }

    if (!placed) {
      unassigned.push({ orderId: order.id, reason: explainUnassigned(order, drivers, dates) });
      continue;
    }

    assignmentMeta.push({
      order,
      ...placed,
      reasons: placed.pinned
        ? [
            `Reassigned to ${placed.driver.name} to cover a reported driver issue`,
            ...buildReasons(
              order,
              placed.dayIdx,
              daysBetween(placed.date, order.deadlineDate),
              1,
              placed.driver,
              placed.sameWilaya
            ),
          ]
        : buildReasons(
            order,
            placed.dayIdx,
            daysBetween(placed.date, order.deadlineDate),
            placed.candidateCount,
            placed.driver,
            placed.sameWilaya
          ),
    });
  }

  /* ---- sequence each route by proximity, then assemble the output ---------- */

  for (const load of loads.values()) optimiseLoad(load);

  /* ---- assemble the output ------------------------------------------------ */

  const days = dates.map((date, dayIdx) => {
    const assignments = [];

    for (const driver of drivers) {
      const load = loads.get(key(driver.id, date));
      if (!load || load.stops.length === 0) continue;

      const reasons = {};
      const etas = {};
      for (const stop of load.stops) {
        const meta = assignmentMeta.find((m) => m.order.id === stop.order.id);
        reasons[stop.order.id] = meta ? meta.reasons : [];
        etas[stop.order.id] = toMinutesLabel(stop.eta);
      }

      assignments.push({
        driverId: driver.id,
        driverName: driver.name,
        orders: load.stops.map((s) => s.order.id),
        stops: serializeStops(load),
        reasons,
        etas,
        routeStartMinutes: TIME_MODEL.dayStartMinutes,
        routeEndMinutes: TIME_MODEL.dayStartMinutes + load.minutes,
        totalSize: load.size,
        totalMinutes: load.minutes,
        capacity: driver.capacity,
        maxDailyHours: driver.maxDailyHours,
        inspectionScore: driver.inspectionScore ?? null,
        inspectionPassed: driver.inspectionPassed ?? null,
        utilization: driver.capacity ? load.size / driver.capacity : 0,
        hoursUtilization: (driver.maxDailyHours * 60) ? load.minutes / (driver.maxDailyHours * 60) : 0,
      });
    }

    // Heaviest route first: it is the one a dispatcher checks first.
    assignments.sort((a, b) => b.totalSize - a.totalSize);

    return { date, dayIndex: dayIdx, assignments };
  });

  return {
    periodStart,
    periodEnd,
    weights: normalizeWeights(weights),
    days,
    unassigned,
    metrics: buildMetrics(days, drivers, dates, unassigned, orders.length),
  };
}

/**
 * Why could this order not be planned? Give the dispatcher an actionable
 * sentence instead of "no solution found".
 */
function explainUnassigned(order, drivers, dates) {
  if (drivers.length === 0) return "No drivers in the fleet";

  const capable = drivers.filter((d) => d.capacity >= order.size);
  if (capable.length === 0) {
    const biggest = Math.max(...drivers.map((d) => d.capacity));
    return `Too heavy: ${order.size} units exceeds the largest vehicle (${biggest})`;
  }

  const eligibleCapable = capable.filter(isEligible);
  if (eligibleCapable.length === 0) {
    return "No eligible vehicle: every capable driver failed or lacks a safety inspection";
  }

  const inPeriod = dates.filter((d) => d <= order.deadlineDate);
  if (inPeriod.length === 0) {
    return "Deadline falls outside the planning period";
  }

  const anyAvailable = eligibleCapable.some((d) => inPeriod.some((date) => isAvailable(d, date)));
  if (!anyAvailable) {
    return "No suitable driver is available on any day before the deadline";
  }

  return "Capacity and legal driving hours are exhausted on every day before the deadline";
}

/** Aggregate numbers used by the dashboard KPIs. */
function buildMetrics(days, drivers, dates, unassigned, totalOrders) {
  let assignedSize = 0;
  let assignedCount = 0;
  let minutes = 0;
  const perDriver = new Map(drivers.map((d) => [d.id, { size: 0, orders: 0, minutes: 0 }]));

  for (const day of days) {
    for (const a of day.assignments) {
      assignedCount += a.orders.length;
      assignedSize += a.totalSize;
      minutes += a.totalMinutes;
      const row = perDriver.get(a.driverId);
      row.size += a.totalSize;
      row.orders += a.orders.length;
      row.minutes += a.totalMinutes;
    }
  }

  // Total capacity actually available during the period (driver-days).
  let availableCapacity = 0;
  for (const driver of drivers) {
    for (const date of dates) {
      if (isAvailable(driver, date)) availableCapacity += driver.capacity;
    }
  }

  const utils = drivers.map((d) => {
    const availDays = dates.filter((date) => isAvailable(d, date)).length || 1;
    return perDriver.get(d.id).size / (d.capacity * availDays);
  });

  return {
    assigned: assignedCount,
    unassigned: unassigned.length,
    total: totalOrders,
    minutes,
    utilization: availableCapacity ? assignedSize / availableCapacity : 0,
    utilizationGap: utils.length ? Math.max(...utils) - Math.min(...utils) : 0,
    driversUsed: [...perDriver.values()].filter((v) => v.orders > 0).length,
    perDriver: [...perDriver.entries()].map(([driverId, v]) => ({ driverId, ...v })),
  };
}

/* ========================================================================== */
/*  Baseline: naive FIFO                                                       */
/* ========================================================================== */

/**
 * The "what a spreadsheet would do" baseline: take orders in the order they
 * were entered and drop each one into the first (day, driver) slot that still
 * has room — day 1 until it is full, then day 2, and so on.
 *
 * It respects the same physical limits (capacity, hours, availability) because
 * those are legal constraints, not heuristics. Everything it gets wrong, it
 * gets wrong on priority and deadlines — which is exactly the point of showing
 * it side by side with the optimized plan.
 */
export function generatePlanFIFO(drivers, orders, periodStart, periodEnd) {
  const dates = eachDay(periodStart, periodEnd);
  const loads = new Map();
  const key = (driverId, date) => `${driverId}|${date}`;
  const getLoad = (driverId, date) => {
    const k = key(driverId, date);
    if (!loads.has(k)) loads.set(k, createLoad());
    return loads.get(k);
  };

  // Sequential slots: day 1 driver 1..n, then day 2, ...
  const slots = [];
  for (const date of dates) {
    for (const driver of drivers) {
      if (isEligible(driver) && isAvailable(driver, date)) slots.push({ driver, date });
    }
  }

  const unassigned = [];

  for (const order of orders) {
    let placed = false;
    // Always scan from the first slot: this is first-fit, not a cursor that
    // walks forward and never comes back. A cursor version would "exhaust"
    // the horizon prematurely and produce a strawman baseline.
    for (let i = 0; i < slots.length; i++) {
      const { driver, date } = slots[i];
      const load = getLoad(driver.id, date);
      if (!canTake(load, driver, order)) continue;
      commit(load, driver, order);
      placed = true;
      break;
    }
    if (!placed) unassigned.push({ orderId: order.id, reason: "No slot left in the FIFO sequence" });
  }

  const days = dates.map((date, dayIdx) => {
    const assignments = [];
    for (const driver of drivers) {
      const load = loads.get(key(driver.id, date));
      if (!load || load.stops.length === 0) continue;
      const reasons = {};
      const etas = {};
      for (const stop of load.stops) {
        reasons[stop.order.id] = ["FIFO baseline — assigned in arrival order", "Priority and deadline ignored"];
        etas[stop.order.id] = toMinutesLabel(stop.eta);
      }
      assignments.push({
        driverId: driver.id,
        driverName: driver.name,
        orders: load.stops.map((s) => s.order.id),
        stops: serializeStops(load),
        reasons,
        etas,
        routeStartMinutes: TIME_MODEL.dayStartMinutes,
        routeEndMinutes: TIME_MODEL.dayStartMinutes + load.minutes,
        totalSize: load.size,
        totalMinutes: load.minutes,
        capacity: driver.capacity,
        maxDailyHours: driver.maxDailyHours,
        inspectionScore: driver.inspectionScore ?? null,
        inspectionPassed: driver.inspectionPassed ?? null,
        utilization: driver.capacity ? load.size / driver.capacity : 0,
        hoursUtilization: (driver.maxDailyHours * 60) ? load.minutes / (driver.maxDailyHours * 60) : 0,
      });
    }
    assignments.sort((a, b) => b.totalSize - a.totalSize);
    return { date, dayIndex: dayIdx, assignments };
  });

  return {
    periodStart,
    periodEnd,
    days,
    unassigned,
    metrics: buildMetrics(days, drivers, dates, unassigned, orders.length),
  };
}

/* ========================================================================== */
/*  Comparison                                                                 */
/* ========================================================================== */

/** Count assignments that land after their own deadline. */
export function countMissedDeadlines(plan, ordersById) {
  let missed = 0;
  let missedHigh = 0;
  for (const day of plan.days) {
    for (const a of day.assignments) {
      for (const orderId of a.orders) {
        const order = ordersById.get(orderId);
        if (!order) continue;
        if (day.date > order.deadlineDate) {
          missed++;
          if (order.priority === "High") missedHigh++;
        }
      }
    }
  }
  return { missed, missedHigh };
}

/**
 * Side-by-side numbers for the pitch screen.
 */
export function comparePlans(optimized, naive, orders) {
  const byId = new Map(orders.map((o) => [o.id, o]));
  const optMissed = countMissedDeadlines(optimized, byId);
  const navMissed = countMissedDeadlines(naive, byId);

  const row = (plan, missed) => ({
    assigned: plan.metrics.assigned,
    unassigned: plan.metrics.unassigned,
    deadlinesMissed: missed.missed,
    highPriorityMissed: missed.missedHigh,
    utilization: plan.metrics.utilization,
    utilizationGap: plan.metrics.utilizationGap,
    minutes: plan.metrics.minutes,
    driversUsed: plan.metrics.driversUsed,
  });

  return {
    optimized: row(optimized, optMissed),
    naive: row(naive, navMissed),
    deadlinesAvoided: Math.max(0, navMissed.missed - optMissed.missed),
    highPriorityAvoided: Math.max(0, navMissed.missedHigh - optMissed.missedHigh),
  };
}
