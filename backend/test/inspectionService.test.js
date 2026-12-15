import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_PASS_THRESHOLD,
  computeInspectionScore,
  daysUntil,
  latestInspection,
  normalizeItems,
  routeDistanceKm,
  summarizeInspection,
} from "../src/services/inspectionService.js";

const NOW = new Date(2026, 11, 4, 10, 0, 0);

function items(overrides = {}) {
  return {
    controleTechnique: { valid: true, expiryDate: "2027-06-01" },
    documents: { valid: true, expiryDate: "2027-01-01" },
    tires: { ok: true, note: "" },
    firstAidKit: { present: true },
    fireExtinguisher: { present: true },
    bodywork: { ok: true, note: "" },
    ...overrides,
  };
}

function inspection(overrides = {}) {
  const value = items(overrides.items);
  return {
    id: "insp-1",
    vehicleId: "veh-1",
    inspectedAt: "2026-12-01T09:00:00.000Z",
    inspectedBy: "Amina Benali",
    items: value,
    score: computeInspectionScore(value, NOW),
    passThreshold: DEFAULT_PASS_THRESHOLD,
    ...overrides,
  };
}

test("a complete checklist scores 100", () => {
  assert.equal(computeInspectionScore(items(), NOW), 100);
});

test("four of six checks score 67 and block dispatch", () => {
  const score = computeInspectionScore(
    items({ tires: { ok: false, note: "worn" }, bodywork: { ok: false, note: "crack" } }),
    NOW
  );
  assert.equal(score, 67);

  const summary = summarizeInspection(inspection({ score }), { now: NOW });
  assert.equal(summary.passed, false);
  assert.equal(summary.eligible, false);
  assert.match(summary.reason, /below the 80 threshold/);
});

test("an expired legal document blocks dispatch even when the score passes", () => {
  const value = items({ documents: { valid: true, expiryDate: "2026-11-01" } });
  const score = computeInspectionScore(value, NOW);
  assert.equal(score, 83); // five of six checks still pass arithmetically

  const summary = summarizeInspection(
    inspection({ items: value, score }),
    { now: NOW }
  );
  assert.equal(summary.passed, false);
  assert.equal(summary.eligible, false);
  assert.deepEqual(summary.expiredItems, ["documents"]);
  assert.match(summary.reason, /expired/);
});

test("expiring-soon documents pass but raise a reminder", () => {
  const value = items({ documents: { valid: true, expiryDate: "2026-12-20" } });
  const summary = summarizeInspection(
    inspection({ items: value, score: computeInspectionScore(value, NOW) }),
    { now: NOW }
  );
  assert.equal(summary.passed, true);
  assert.deepEqual(summary.expiringSoon, ["documents"]);
  assert.match(summary.reason, /expire/);
});

test("a missing inspection blocks dispatch", () => {
  const summary = summarizeInspection(null, { now: NOW });
  assert.equal(summary.status, "missing");
  assert.equal(summary.eligible, false);
});

test("latestInspection picks the newest record for the vehicle", () => {
  const list = [
    { id: "old", vehicleId: "veh-1", inspectedAt: "2026-10-01T00:00:00Z" },
    { id: "new", vehicleId: "veh-1", inspectedAt: "2026-12-01T00:00:00Z" },
    { id: "other", vehicleId: "veh-2", inspectedAt: "2026-12-02T00:00:00Z" },
  ];
  assert.equal(latestInspection(list, "veh-1").id, "new");
  assert.equal(latestInspection(list, "veh-3"), null);
});

test("normalizeItems never assumes a safety item is present", () => {
  const value = normalizeItems({});
  assert.equal(value.tires.ok, false);
  assert.equal(value.firstAidKit.present, false);
  assert.equal(value.controleTechnique.valid, false);
});

test("daysUntil is day-granular", () => {
  assert.equal(daysUntil("2026-12-04", NOW), 0);
  assert.equal(daysUntil("2026-12-05", NOW), 1);
  assert.equal(daysUntil("2026-12-03", NOW), -1);
  assert.equal(daysUntil(null, NOW), null);
});

test("routeDistanceKm measures depot → stops → depot", () => {
  const distance = routeDistanceKm({
    stops: [
      { lat: 36.47, lng: 2.83 }, // Blida, about 50 km from the depot
      { lat: 36.5894, lng: 2.4478 }, // Tipaza
    ],
  });
  assert.ok(distance > 100, `expected a non-trivial distance, got ${distance}`);
});
