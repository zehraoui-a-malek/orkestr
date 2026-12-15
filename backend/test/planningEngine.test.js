/**
 * Unit tests for the planning engine.
 *
 * The engine is pure, so every rule can be tested without HTTP or a database.
 * Run with `npm test` from the repo root (or `npm test -w backend`).
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  generatePlan,
  generatePlanFIFO,
  countMissedDeadlines,
  comparePlans,
  normalizeWeights,
  scoreOrder,
  resequenceStops,
  TIME_MODEL,
} from "../src/services/planningEngine.js";

/* --------------------------------------------------------------- fixtures */

const START = "2026-12-01";
const END = "2026-12-03";

function driver(overrides = {}) {
  return {
    id: "drv-1",
    name: "Karim Zeroual",
    capacity: 1000,
    maxDailyHours: 8,
    complianceScore: 90,
    availability: {},
    ...overrides,
  };
}

function order(overrides = {}) {
  return {
    id: "ord-1",
    reference: "CMD-001",
    destination: "Alger",
    size: 300,
    priority: "Medium",
    deadlineDate: START,
    status: "pending",
    ...overrides,
  };
}

const allStops = (plan) =>
  plan.days.flatMap((day) =>
    day.assignments.flatMap((a) => a.orders.map((orderId) => ({ date: day.date, driverId: a.driverId, orderId })))
  );

/* ------------------------------------------------------------------ tests */

test("places an order on its deadline day (just-in-time)", () => {
  const plan = generatePlan([driver()], [order({ deadlineDate: "2026-12-03" })], START, END, { deadline: 0.6, priority: 0.4 });
  assert.equal(plan.metrics.assigned, 1);
  assert.equal(plan.unassigned.length, 0);
  assert.equal(allStops(plan)[0].date, "2026-12-03");
});

test("respects vehicle capacity and explains the overflow", () => {
  const heavy = order({ id: "ord-heavy", size: 1500 });
  const plan = generatePlan([driver({ capacity: 1000 })], [heavy], START, END, { deadline: 0.6, priority: 0.4 });

  assert.equal(plan.metrics.assigned, 0);
  assert.equal(plan.unassigned.length, 1);
  assert.match(plan.unassigned[0].reason, /exceeds the largest vehicle/);
});

test("never exceeds capacity across several orders", () => {
  const orders = [
    order({ id: "o1", size: 400 }),
    order({ id: "o2", size: 400 }),
    order({ id: "o3", size: 400 }),
  ];
  const plan = generatePlan([driver({ capacity: 1000 })], orders, START, END, { deadline: 0.6, priority: 0.4 });

  for (const day of plan.days) {
    for (const a of day.assignments) {
      assert.ok(a.totalSize <= a.capacity, `load ${a.totalSize} exceeds ${a.capacity}`);
    }
  }
  // All three are due on day 1, and just-in-time never schedules after the
  // deadline: two fit in the 1,000 kg vehicle, the third is honestly reported.
  assert.equal(plan.metrics.assigned, 2);
  assert.equal(plan.unassigned.length, 1);
});

test("spills an order to an earlier day when the deadline day is full", () => {
  // Two 900 kg orders both due on day 2, in a 1,000 kg vehicle: only one can
  // stay on the deadline day, the other is pulled forward (never late).
  const high = order({ id: "o-high", size: 900, priority: "High", deadlineDate: "2026-12-02" });
  const low = order({ id: "o-low", size: 900, priority: "Low", deadlineDate: "2026-12-02" });

  const plan = generatePlan([driver({ capacity: 1000 })], [low, high], START, END, {
    deadline: 0.6,
    priority: 0.4,
  });

  const stops = allStops(plan);
  const highStop = stops.find((s) => s.orderId === "o-high");
  const lowStop = stops.find((s) => s.orderId === "o-low");

  assert.ok(highStop && lowStop, "both orders should be assigned");
  assert.equal(highStop.date, "2026-12-02", "the High-priority order keeps its deadline day");
  assert.equal(lowStop.date, START, "the Low-priority order is pulled forward, not delayed");
});

test("skips a driver who is unavailable that day", () => {
  const unavailableOnDeadline = driver({ availability: { [START]: false } });
  const plan = generatePlan(
    [unavailableOnDeadline],
    [order({ deadlineDate: START })],
    START,
    END,
    { deadline: 0.6, priority: 0.4 }
  );

  // Deadline day is blocked and JIT only walks backwards, so nothing fits.
  assert.equal(plan.metrics.assigned, 0);
  assert.match(plan.unassigned[0].reason, /available on any day/);
});

test("uses an earlier day when the deadline day is full", () => {
  const full = order({ id: "o-full", size: 900, destination: "Alger", deadlineDate: START });
  const spill = order({ id: "o-spill", size: 900, destination: "Oran", deadlineDate: "2026-12-02" });
  const plan = generatePlan([driver({ capacity: 1000 })], [full, spill], START, END, { deadline: 0.6, priority: 0.4 });

  const stops = allStops(plan);
  const spilled = stops.find((s) => s.orderId === "o-spill");
  assert.ok(spilled, "the second order should still be assigned");
  assert.equal(spilled.date, "2026-12-02", "its deadline day was free, so it stays there");
});

test("never schedules more minutes than the legal daily limit", () => {
  const orders = [
    order({ id: "o1", size: 200 }),
    order({ id: "o2", size: 200 }),
    order({ id: "o3", size: 200 }),
    order({ id: "o4", size: 200 }),
  ];
  const plan = generatePlan([driver({ capacity: 5000, maxDailyHours: 1 })], orders, START, END, {
    deadline: 0.6,
    priority: 0.4,
  });

  for (const day of plan.days) {
    for (const a of day.assignments) {
      assert.ok(a.totalMinutes <= a.maxDailyHours * 60 + 1e-9, `${a.totalMinutes} min > ${a.maxDailyHours}h`);
    }
  }
});

test("is deterministic for identical inputs", () => {
  const orders = [
    order({ id: "o1", size: 300, deadlineDate: START }),
    order({ id: "o2", size: 300, deadlineDate: "2026-12-02" }),
    order({ id: "o3", size: 300, deadlineDate: "2026-12-03", priority: "High" }),
  ];
  const a = generatePlan([driver({ capacity: 900 })], orders, START, END, { deadline: 0.6, priority: 0.4 });
  const b = generatePlan([driver({ capacity: 900 })], orders, START, END, { deadline: 0.6, priority: 0.4 });
  assert.deepEqual(a, b);
});

test("the priority weight changes who gets a contested slot", () => {
  // One driver, one day, room for exactly one order. Two orders compete:
  // a Low-priority one with the lower id and a High-priority one.
  const low = order({ id: "o1", size: 400, priority: "Low", deadlineDate: START });
  const high = order({ id: "o2", size: 400, priority: "High", deadlineDate: START });
  const singleDay = [driver({ capacity: 500 })];

  const deadlineOnly = generatePlan(singleDay, [low, high], START, START, { deadline: 1, priority: 0 });
  const priorityOnly = generatePlan(singleDay, [low, high], START, START, { deadline: 0, priority: 1 });

  assert.equal(allStops(deadlineOnly)[0].orderId, "o1", "priority ignored: the id decides");
  assert.equal(allStops(priorityOnly)[0].orderId, "o2", "priority respected: the High order wins");
});

test("weights are normalised and default to an even split when both are zero", () => {
  assert.deepEqual(normalizeWeights({ deadline: 3, priority: 1 }), { deadline: 0.75, priority: 0.25 });
  assert.deepEqual(normalizeWeights({ deadline: 0, priority: 0 }), { deadline: 0.5, priority: 0.5 });
  assert.deepEqual(normalizeWeights(undefined), { deadline: 0.6, priority: 0.4 });
});

test("scoreOrder rewards urgency and priority according to the weights", () => {
  const urgentLow = order({ priority: "Low", deadlineDate: START });
  const lateHigh = order({ priority: "High", deadlineDate: END });

  const deadlineHeavy = { deadline: 1, priority: 0 };
  const priorityHeavy = { deadline: 0, priority: 1 };

  assert.ok(
    scoreOrder(urgentLow, START, END, deadlineHeavy) > scoreOrder(lateHigh, START, END, deadlineHeavy),
    "deadline-only: the urgent order ranks higher"
  );
  assert.ok(
    scoreOrder(lateHigh, START, END, priorityHeavy) > scoreOrder(urgentLow, START, END, priorityHeavy),
    "priority-only: the High order ranks higher"
  );
});

test("the FIFO baseline ignores deadlines and can miss them", () => {
  // Day 1 can only take one order. The first arrival (due day 2) takes it,
  // so the second arrival, which is due day 1, is pushed to day 2 and late.
  const firstArrival = order({ id: "o1", size: 900, deadlineDate: "2026-12-02" });
  const urgentArrival = order({ id: "o2", size: 900, deadlineDate: START });

  const optimized = generatePlan([driver({ capacity: 1000 })], [firstArrival, urgentArrival], START, END, {
    deadline: 0.6,
    priority: 0.4,
  });
  const naive = generatePlanFIFO([driver({ capacity: 1000 })], [firstArrival, urgentArrival], START, END);

  const byId = new Map([
    ["o1", firstArrival],
    ["o2", urgentArrival],
  ]);

  assert.equal(countMissedDeadlines(optimized, byId).missed, 0);
  assert.equal(countMissedDeadlines(naive, byId).missed, 1);

  const comparison = comparePlans(optimized, naive, [firstArrival, urgentArrival]);
  assert.equal(comparison.deadlinesAvoided, 1);
});

test("the FIFO baseline still respects physical limits", () => {
  const orders = [order({ id: "o1", size: 900 }), order({ id: "o2", size: 900 })];
  const naive = generatePlanFIFO([driver({ capacity: 1000 })], orders, START, START);

  const total = naive.metrics.assigned;
  assert.ok(total <= 1, "only one 900 kg order fits in a 1,000 kg vehicle on a single day");
});

test("the time model is exported for the UI and stays consistent", () => {
  assert.equal(TIME_MODEL.serviceMinutes, 25);
  assert.equal(TIME_MODEL.travelMinutesPerWilayaChange, 45);
  assert.equal(TIME_MODEL.dayStartMinutes, 8 * 60);
});

/* ------------------------------------------------------- stop sequencing */

const stop = (destination, serviceMinutes = 25) => ({
  order: { destination },
  serviceMinutes,
});

test("resequenceStops needs at least two stops", () => {
  assert.equal(resequenceStops([]), null);
  assert.equal(resequenceStops([stop("Alger")]), null);
});

test("resequenceStops visits the nearest stop first from the depot", () => {
  // Depot is Alger. From there: Alger (0 km) → Blida (~35 km) → Oran (~370 km).
  const result = resequenceStops([stop("Oran"), stop("Blida"), stop("Alger")]);
  assert.deepEqual(
    result.stops.map((s) => s.order.destination),
    ["Alger", "Blida", "Oran"]
  );
});

test("resequenceStops groups stops in the same wilaya", () => {
  // Two Alger stops must stay adjacent (zero travel between them).
  const result = resequenceStops([stop("Oran"), stop("Alger"), stop("Alger"), stop("Blida")]);
  const destinations = result.stops.map((s) => s.order.destination);
  const firstAlger = destinations.indexOf("Alger");
  assert.equal(destinations[firstAlger + 1], "Alger", "the two Alger stops are adjacent");
});

test("a generated assignment carries a numbered stop sequence", () => {
  const orders = [
    order({ id: "o1", destination: "Alger", size: 200 }),
    order({ id: "o2", destination: "Blida", size: 200 }),
  ];
  const plan = generatePlan([driver({ capacity: 1000 })], orders, START, START, {
    deadline: 0.6,
    priority: 0.4,
  });

  const assignment = plan.days[0].assignments[0];
  assert.equal(assignment.stops.length, 2);
  assert.deepEqual(assignment.stops.map((s) => s.sequence), [1, 2]);
  assert.ok(assignment.stops.every((s) => typeof s.lat === "number" && typeof s.lng === "number"));
  assert.ok(assignment.routeEndMinutes >= assignment.routeStartMinutes);
});

/* ---------------------------------------------------------- pinned orders */

test("a pinned order goes to the pinned driver and day", () => {
  const drivers = [
    driver({ id: "drv-1", name: "Karim Zeroual" }),
    driver({ id: "drv-2", name: "Sofiane Boukhalfa" }),
  ];
  const orders = [order({ id: "o1", deadlineDate: START })];

  const plan = generatePlan(drivers, orders, START, END, { deadline: 0.6, priority: 0.4 }, {
    pinned: [{ orderId: "o1", driverId: "drv-2", date: START }],
  });

  const assigned = plan.days[0].assignments.find((a) => a.driverId === "drv-2");
  assert.ok(assigned, "the pinned driver receives the order");
  assert.deepEqual(assigned.orders, ["o1"]);
  assert.match(assigned.reasons.o1[0], /Reassigned to Sofiane/);
});

test("a pin to an unavailable driver is reported, not silently moved", () => {
  const drivers = [
    driver({ id: "drv-1" }),
    driver({ id: "drv-2", name: "Sofiane", availability: { [START]: false } }),
  ];
  const orders = [order({ id: "o1", deadlineDate: START })];

  const plan = generatePlan(drivers, orders, START, END, { deadline: 0.6, priority: 0.4 }, {
    pinned: [{ orderId: "o1", driverId: "drv-2", date: START }],
  });

  assert.equal(plan.metrics.assigned, 0);
  assert.match(plan.unassigned[0].reason, /Pinned to Sofiane, who is unavailable/);
});
