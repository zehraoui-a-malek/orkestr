import test from "node:test";
import assert from "node:assert/strict";

import {
  evaluateDriver,
  evaluateScriptedAlerts,
  checkPreShiftRest,
  scriptedStatusEntries,
  atTime,
} from "../src/services/complianceMonitor.js";

const DRIVER = { id: "drv-1", name: "Karim Zeroual" };
const DATE = "2026-12-04";

function at(hours, minutes = 0) {
  return new Date(2026, 11, 4, hours, minutes, 0, 0);
}

test("the soft end-of-day reminder fires at 19:45 while driving", () => {
  const entries = [{ status: "driving", timestamp: at(18, 50).toISOString() }];
  const evaluation = evaluateDriver(DRIVER, entries, at(19, 50));
  const reminder = evaluation.alerts.find((a) => a.rule === "end_of_day_reminder");
  assert.ok(reminder, "expected the soft reminder");
  assert.equal(reminder.severity, "medium");
  assert.equal(reminder.minutesLeft, 10);
});

test("the soft reminder does not fire before 19:45", () => {
  const entries = [{ status: "driving", timestamp: at(18, 50).toISOString() }];
  const evaluation = evaluateDriver(DRIVER, entries, at(19, 30));
  assert.equal(evaluation.alerts.some((a) => a.rule === "end_of_day_reminder"), false);
});

test("scripted evening status produces the hard night-driving alert", () => {
  const events = [
    {
      id: "evt",
      type: "status",
      driverId: DRIVER.id,
      status: "driving",
      atMinutes: 19 * 60 + 40,
      untilMinutes: 21 * 60 + 30,
    },
  ];
  const minutes = 20 * 60 + 5;
  const entries = scriptedStatusEntries(events, DRIVER.id, DATE, minutes);
  const evaluation = evaluateDriver(DRIVER, entries, atTime(DATE, minutes));
  assert.equal(evaluation.alerts.some((a) => a.rule === "night_driving"), true);
  assert.equal(evaluation.status, "alert");
});

test("scripted status entries are chronological and timestamped on the demo day", () => {
  const events = [
    { type: "status", driverId: DRIVER.id, status: "stopped", atMinutes: 19 * 60 + 59 },
    { type: "status", driverId: DRIVER.id, status: "driving", atMinutes: 19 * 60 + 40 },
  ];
  const entries = scriptedStatusEntries(events, DRIVER.id, DATE, 20 * 60);
  assert.deepEqual(entries.map((e) => e.status), ["driving", "stopped"]);
  assert.equal(entries[0].timestamp.slice(0, 10), DATE);
});

test("off-route and speeding alerts only fire inside their scripted window", () => {
  const events = [
    {
      id: "off",
      type: "off_route",
      driverId: DRIVER.id,
      atMinutes: 10 * 60 + 10,
      untilMinutes: 10 * 60 + 35,
      approvedRouteId: "apr-1",
      deviationKm: 3.4,
    },
    {
      id: "speed",
      type: "speeding",
      driverId: DRIVER.id,
      atMinutes: 11 * 60 + 20,
      untilMinutes: 11 * 60 + 35,
      speedKmh: 92,
      limitKmh: 80,
    },
  ];

  const duringDeviation = evaluateScriptedAlerts({
    events, drivers: [DRIVER], date: DATE, minutes: 10 * 60 + 20,
  });
  assert.equal(duringDeviation.length, 1);
  assert.equal(duringDeviation[0].rule, "off_route");
  assert.equal(duringDeviation[0].scripted, true);
  assert.match(duringDeviation[0].message, /Rocade Sud/);

  const duringSpeeding = evaluateScriptedAlerts({
    events, drivers: [DRIVER], date: DATE, minutes: 11 * 60 + 25,
  });
  assert.equal(duringSpeeding.length, 1);
  assert.equal(duringSpeeding[0].rule, "speeding");
  assert.match(duringSpeeding[0].message, /92/);

  const outside = evaluateScriptedAlerts({
    events, drivers: [DRIVER], date: DATE, minutes: 14 * 60,
  });
  assert.equal(outside.length, 0);
});

test("a long-distance day escalates the pre-shift-rest severity", () => {
  const plan = {
    days: [
      {
        date: "2026-12-03",
        assignments: [
          {
            driverId: DRIVER.id,
            routeStartMinutes: 480,
            totalMinutes: 960, // ends at midnight
            stops: [{ lat: 36.47, lng: 2.83 }],
          },
        ],
      },
      {
        date: "2026-12-04",
        assignments: [
          {
            driverId: DRIVER.id,
            routeStartMinutes: 480,
            totalMinutes: 120,
            // Tamanrasset: more than 1 500 km from the depot.
            stops: [{ lat: 22.785, lng: 5.5228 }],
          },
        ],
      },
    ],
  };

  const alerts = checkPreShiftRest(plan, [DRIVER]);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].rule, "pre_shift_rest");
  assert.equal(alerts[0].severity, "critical");
  assert.equal(alerts[0].longDistance, true);
  assert.ok(alerts[0].distanceKm > 400);
});

test("a short day keeps the normal high severity", () => {
  const plan = {
    days: [
      {
        date: "2026-12-03",
        assignments: [
          { driverId: DRIVER.id, routeStartMinutes: 480, totalMinutes: 960, stops: [{ lat: 36.47, lng: 2.83 }] },
        ],
      },
      {
        date: "2026-12-04",
        assignments: [
          { driverId: DRIVER.id, routeStartMinutes: 480, totalMinutes: 120, stops: [{ lat: 36.47, lng: 2.83 }] },
        ],
      },
    ],
  };
  const alerts = checkPreShiftRest(plan, [DRIVER]);
  assert.equal(alerts[0].severity, "high");
  assert.equal(alerts[0].longDistance, false);
});
