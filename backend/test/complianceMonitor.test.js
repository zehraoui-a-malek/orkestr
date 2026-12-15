/**
 * Unit tests for the compliance monitor.
 *
 * Every function takes `now` as a parameter, so these tests never depend on
 * the wall clock. Timestamps are built with local `new Date(y, m, d, h, min)`
 * to match how the app stores them.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  RULES,
  isNightTime,
  atTime,
  normalizeLog,
  analyzeDrivingLog,
  evaluateDriver,
  checkPreShiftRest,
  collectAlerts,
} from "../src/services/complianceMonitor.js";

/* --------------------------------------------------------------- fixtures */

const DATE = "2026-12-02";

/** Local timestamp for `DATE` at h:m. */
const at = (h, m = 0) => atTime(DATE, h * 60 + m);

const driver = (overrides = {}) => ({
  id: "drv-1",
  name: "Karim Zeroual",
  ...overrides,
});

const log = (...entries) =>
  entries.map(([status, date]) => ({ status, timestamp: date.toISOString() }));

/* ------------------------------------------------------------ night window */

test("night window is 20:00–05:00 and crosses midnight", () => {
  assert.equal(isNightTime(at(19, 59)), false);
  assert.equal(isNightTime(at(20, 0)), true);
  assert.equal(isNightTime(at(23, 30)), true);
  assert.equal(isNightTime(at(0, 0)), true);
  assert.equal(isNightTime(at(4, 59)), true);
  assert.equal(isNightTime(at(5, 0)), false);
  assert.equal(isNightTime(at(8, 0)), false);
});

/* ---------------------------------------------------------- normalize log */

test("normalizeLog drops malformed entries and sorts by time", () => {
  const normalised = normalizeLog([
    { status: "driving", timestamp: at(9).toISOString() },
    { status: "teleporting", timestamp: at(10).toISOString() }, // invalid status
    { status: "stopped" }, // no timestamp
    { status: "resting", timestamp: at(8).toISOString() },
  ]);

  assert.deepEqual(
    normalised.map((e) => e.status),
    ["resting", "driving"]
  );
});

/* --------------------------------------------------- continuous driving rule */

test("4h30 of unbroken driving is a violation", () => {
  const entries = log(["driving", at(6, 0)], ["stopped", at(10, 30)]);
  const analysis = analyzeDrivingLog(entries, at(10, 45));

  assert.equal(analysis.continuousMinutes, 270);
  assert.equal(analysis.overContinuousLimit, true);
  assert.equal(analysis.streakStartedAt.slice(0, 10), DATE);
});

test("a 30-minute rest resets the driving streak", () => {
  const entries = log(
    ["driving", at(6, 0)],
    ["resting", at(8, 0)],
    ["driving", at(8, 30)],
    ["stopped", at(10, 30)]
  );
  const analysis = analyzeDrivingLog(entries, at(10, 45));

  // 2h, rest, 2h — each streak is under the limit. The second streak is
  // still open (the final stop is only 15 minutes old), so it is "current",
  // but it has not exceeded four hours.
  assert.equal(analysis.continuousMinutes, 120);
  assert.equal(analysis.longestStreakMinutes, 120);
  assert.equal(analysis.overContinuousLimit, false);
});

test("a five-minute stop does NOT reset the streak", () => {
  const entries = log(
    ["driving", at(6, 0)],
    ["stopped", at(8, 0)],
    ["driving", at(8, 5)],
    ["stopped", at(10, 10)]
  );
  const analysis = analyzeDrivingLog(entries, at(10, 15));

  // 2h + 2h05 = 4h05 of driving, with only a 5-minute pause.
  assert.equal(analysis.continuousMinutes, 245);
  assert.equal(analysis.overContinuousLimit, true);
});

test("an overnight stop counts as rest (state-based log)", () => {
  const entries = log(
    ["driving", at(21, 0)],
    ["stopped", at(23, 30)]
  );
  const nextDay = atTime("2026-12-03", 8 * 60);
  const analysis = analyzeDrivingLog(entries, nextDay);

  // 2h30 yesterday, then a long overnight gap → no current streak.
  assert.equal(analysis.continuousMinutes, 0);
  assert.equal(analysis.longestStreakMinutes, 150);
  assert.equal(analysis.overContinuousLimit, false);
});

test("a running streak keeps counting while the driver is still driving", () => {
  const entries = log(["driving", at(6, 0)]);
  const analysis = analyzeDrivingLog(entries, at(9, 0));

  assert.equal(analysis.isCurrentlyDriving, true);
  assert.equal(analysis.continuousMinutes, 180);
  assert.equal(analysis.minutesUntilBreak, 60);
});

/* -------------------------------------------------------- night driving rule */

test("night driving is detected from a driving entry in the window", () => {
  const entries = log(["driving", at(20, 40)], ["stopped", at(21, 10)]);
  const analysis = analyzeDrivingLog(entries, at(21, 20));

  assert.equal(analysis.nightDriving, true);
  // `nightDrivingSince` is stored as an ISO (UTC) string; compare local hours.
  const since = new Date(analysis.nightDrivingSince);
  assert.equal(since.getHours(), 20);
  assert.equal(since.getMinutes(), 40);
});

/* ------------------------------------------------------------ evaluateDriver */

test("evaluateDriver reports an alert status when a rule is broken", () => {
  const entries = log(["driving", at(6, 0)], ["stopped", at(10, 30)]);
  const evaluation = evaluateDriver(driver(), entries, at(10, 45));

  assert.equal(evaluation.status, "alert");
  assert.equal(evaluation.alerts.length, 1);
  assert.equal(evaluation.alerts[0].rule, RULES.CONTINUOUS_DRIVING.id);
  assert.equal(evaluation.alerts[0].date, DATE);
});

test("evaluateDriver reports driving when moving legally", () => {
  const entries = log(["driving", at(8, 0)]);
  const evaluation = evaluateDriver(driver(), entries, at(9, 0));

  assert.equal(evaluation.status, "driving");
  assert.equal(evaluation.alerts.length, 0);
});

test("evaluateDriver reports resting after a long rest", () => {
  const entries = log(["driving", at(6, 0)], ["resting", at(8, 0)]);
  const evaluation = evaluateDriver(driver(), entries, at(8, 30));

  assert.equal(evaluation.status, "resting");
  assert.equal(evaluation.alerts.length, 0);
});

/* ----------------------------------------------------- pre-shift rest rule */

test("pre-shift rest alert fires when the previous duty ended late", () => {
  const plan = {
    days: [
      {
        date: "2026-12-02",
        assignments: [
          { driverId: "drv-1", routeStartMinutes: 480, totalMinutes: 930 }, // ends 23:30
        ],
      },
      {
        date: "2026-12-03",
        assignments: [{ driverId: "drv-1", routeStartMinutes: 480, totalMinutes: 300 }],
      },
    ],
  };

  const alerts = checkPreShiftRest(plan, [driver()]);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].rule, RULES.PRE_SHIFT_REST.id);
  assert.equal(alerts[0].date, "2026-12-03");
  assert.ok(alerts[0].gapHours < 9);
});

test("pre-shift rest is satisfied by a normal overnight gap", () => {
  const plan = {
    days: [
      {
        date: "2026-12-02",
        assignments: [{ driverId: "drv-1", routeStartMinutes: 480, totalMinutes: 480 }], // ends 16:00
      },
      {
        date: "2026-12-03",
        assignments: [{ driverId: "drv-1", routeStartMinutes: 480, totalMinutes: 300 }],
      },
    ],
  };

  assert.equal(checkPreShiftRest(plan, [driver()]).length, 0);
});

test("pre-shift rest uses the later of plan end and logged activity", () => {
  const plan = {
    days: [
      {
        date: "2026-12-02",
        assignments: [{ driverId: "drv-1", routeStartMinutes: 480, totalMinutes: 480 }], // ends 16:00
      },
      {
        date: "2026-12-03",
        assignments: [{ driverId: "drv-1", routeStartMinutes: 480, totalMinutes: 300 }],
      },
    ],
  };

  // The driver drove home and logged activity at 23:30 (the plan ended 16:00).
  const alerts = checkPreShiftRest(plan, [driver()], {
    lastActivityByDriver: { "drv-1": atTime("2026-12-02", 23 * 60 + 30).toISOString() },
  });

  assert.equal(alerts.length, 1);
  assert.ok(alerts[0].gapHours < 9);
});

test("collectAlerts combines schedule and live alerts without duplicates", () => {
  const plan = {
    days: [
      {
        date: "2026-12-02",
        assignments: [{ driverId: "drv-1", routeStartMinutes: 480, totalMinutes: 930 }],
      },
      {
        date: "2026-12-03",
        assignments: [{ driverId: "drv-1", routeStartMinutes: 480, totalMinutes: 300 }],
      },
    ],
  };
  const statusLogs = {
    "drv-1": log(["driving", at(6, 0)], ["stopped", at(10, 30)]),
  };

  const { scheduled, live } = collectAlerts({
    plan,
    drivers: [driver()],
    statusLogs,
    now: at(10, 45),
  });

  assert.equal(scheduled.length, 1, "pre-shift alert");
  assert.equal(live.length, 1, "continuous-driving alert");
  assert.equal(live[0].rule, RULES.CONTINUOUS_DRIVING.id);
});
