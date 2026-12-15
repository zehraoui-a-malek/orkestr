import test from "node:test";
import assert from "node:assert/strict";

import { generatePlan, generatePlanFIFO } from "../src/services/planningEngine.js";

const DATE = "2026-12-04";

function driver(overrides = {}) {
  return {
    id: "drv-1",
    name: "Karim",
    capacity: 1000,
    maxDailyHours: 8,
    complianceScore: 90,
    availability: { [DATE]: true },
    eligible: true,
    ...overrides,
  };
}

function order(overrides = {}) {
  return {
    id: "ord-1",
    destination: "Blida",
    size: 100,
    priority: "High",
    deadlineDate: DATE,
    ...overrides,
  };
}

test("a driver whose vehicle failed inspection is not a candidate", () => {
  const drivers = [
    driver({ id: "drv-bad", name: "Blocked", eligible: false }),
    driver({ id: "drv-ok", name: "Eligible" }),
  ];
  const plan = generatePlan(drivers, [order()], DATE, DATE, { deadline: 0.6, priority: 0.4 });
  const assigned = plan.days[0].assignments;
  assert.equal(assigned.length, 1);
  assert.equal(assigned[0].driverId, "drv-ok");
});

test("with only ineligible drivers the order is unassigned for an inspection reason", () => {
  const plan = generatePlan(
    [driver({ eligible: false })],
    [order()],
    DATE,
    DATE,
    { deadline: 0.6, priority: 0.4 }
  );
  assert.equal(plan.days[0].assignments.length, 0);
  assert.equal(plan.unassigned.length, 1);
  assert.match(plan.unassigned[0].reason, /inspection/i);
});

test("the FIFO baseline also respects the inspection gate", () => {
  const plan = generatePlanFIFO(
    [driver({ eligible: false })],
    [order()],
    DATE,
    DATE
  );
  assert.equal(plan.days[0].assignments.length, 0);
  assert.equal(plan.unassigned.length, 1);
});

test("inspection metadata is carried onto the assignment", () => {
  const plan = generatePlan(
    [driver({ inspectionScore: 100, inspectionPassed: true })],
    [order()],
    DATE,
    DATE,
    { deadline: 0.6, priority: 0.4 }
  );
  assert.equal(plan.days[0].assignments[0].inspectionScore, 100);
  assert.equal(plan.days[0].assignments[0].inspectionPassed, true);
});
