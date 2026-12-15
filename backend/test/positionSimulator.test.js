/**
 * Unit tests for the position simulator.
 *
 * The simulator is pure geometry plus the plan's own time model: no clock, no
 * network, no GPS. These tests pin down the timeline arithmetic and the
 * "where on the polyline" lookup, which is the part the live map depends on.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  ROUTE_START_MINUTES,
  buildTimeline,
  prepareGeometry,
  pointAtDistance,
  locate,
  simulateDay,
  formatMinutes,
} from "../src/services/positionSimulator.js";
import { DEPOT, haversineKm } from "../src/lib/geo.js";

/* --------------------------------------------------------------- fixtures */

/**
 * One assignment with two stops, already in the shape the planning engine
 * emits: travel 60 + service 20, then travel 30 + service 10.
 */
function assignment(overrides = {}) {
  return {
    driverId: "drv-1",
    driverName: "Karim Zeroual",
    orders: ["ord-1", "ord-2"],
    stops: [
      {
        sequence: 1,
        orderId: "ord-1",
        wilaya: "Blida",
        eta: "09:00",
        arrivalMinutes: 540,
        departureMinutes: 560,
        travelMinutes: 60,
        serviceMinutes: 20,
        lat: 36.4703,
        lng: 2.8277,
      },
      {
        sequence: 2,
        orderId: "ord-2",
        wilaya: "Oran",
        eta: "10:20",
        arrivalMinutes: 620,
        departureMinutes: 630,
        travelMinutes: 30,
        serviceMinutes: 10,
        lat: 35.6971,
        lng: -0.6308,
      },
    ],
    ...overrides,
  };
}

/* --------------------------------------------------------------- timeline */

test("buildTimeline chains travel and service from the depot", () => {
  const timeline = buildTimeline(assignment(), "2026-12-02");

  assert.equal(timeline.startMinutes, ROUTE_START_MINUTES);
  assert.equal(timeline.legs.length, 2);
  assert.equal(timeline.points.length, 3, "depot + two stops");

  const [first, second] = timeline.legs;
  assert.equal(first.travelStart, 480);
  assert.equal(first.travelEnd, 540);
  assert.equal(first.serviceEnd, 560);
  assert.equal(second.travelStart, 560);
  assert.equal(second.travelEnd, 590);
  assert.equal(second.serviceEnd, 600);
  assert.equal(timeline.endMinutes, 600);
  assert.equal(timeline.totalMinutes, 120);
});

test("buildTimeline handles an empty route without throwing", () => {
  const timeline = buildTimeline(assignment({ stops: [] }), "2026-12-02");
  assert.equal(timeline.legs.length, 0);
  assert.equal(timeline.endMinutes, ROUTE_START_MINUTES);
});

/* --------------------------------------------------------------- geometry */

test("prepareGeometry measures a straight two-point line", () => {
  const a = { lat: 36.0, lng: 3.0 };
  const b = { lat: 36.0, lng: 4.0 };
  const prepared = prepareGeometry([
    [a.lat, a.lng],
    [b.lat, b.lng],
  ]);

  assert.equal(prepared.points.length, 2);
  assert.ok(Math.abs(prepared.total - haversineKm(a, b)) < 1e-6);
});

test("pointAtDistance interpolates along the line", () => {
  const prepared = prepareGeometry([
    [36.0, 3.0],
    [36.0, 4.0],
  ]);

  const start = pointAtDistance(prepared, 0);
  const middle = pointAtDistance(prepared, prepared.total / 2);
  const end = pointAtDistance(prepared, prepared.total);

  assert.ok(Math.abs(start.lng - 3.0) < 1e-9);
  assert.ok(Math.abs(middle.lng - 3.5) < 1e-6);
  assert.ok(Math.abs(end.lng - 4.0) < 1e-9);
});

test("pointAtDistance clamps outside the line", () => {
  const prepared = prepareGeometry([
    [36.0, 3.0],
    [36.0, 4.0],
  ]);

  assert.ok(Math.abs(pointAtDistance(prepared, -10).lng - 3.0) < 1e-9);
  assert.ok(Math.abs(pointAtDistance(prepared, prepared.total + 10).lng - 4.0) < 1e-9);
});

/* ----------------------------------------------------------------- locate */

test("locate is at the depot before the route starts", () => {
  const timeline = buildTimeline(assignment(), "2026-12-02");
  const prepared = prepareGeometry(timeline.points.map((p) => [p.lat, p.lng]));
  const location = locate(timeline, prepared, 470, [50, 50]);

  assert.equal(location.moving, false);
  assert.equal(location.atDepot, true);
  assert.ok(Math.abs(location.position.lat - DEPOT.lat) < 1e-9);
});

test("locate is moving during the first travel leg", () => {
  const timeline = buildTimeline(assignment(), "2026-12-02");
  const prepared = prepareGeometry(timeline.points.map((p) => [p.lat, p.lng]));
  const location = locate(timeline, prepared, 510, [50, 50]);

  assert.equal(location.moving, true);
  assert.equal(location.atDepot, false);
  assert.equal(location.leg.orderId, "ord-1");
});

test("locate is at the customer during the service window", () => {
  const timeline = buildTimeline(assignment(), "2026-12-02");
  const prepared = prepareGeometry(timeline.points.map((p) => [p.lat, p.lng]));
  const location = locate(timeline, prepared, 550, [50, 50]);

  assert.equal(location.moving, false);
  assert.equal(location.atStop.orderId, "ord-1");
  assert.ok(Math.abs(location.position.lat - 36.4703) < 1e-9);
});

test("locate returns to the depot after the route ends", () => {
  const timeline = buildTimeline(assignment(), "2026-12-02");
  const prepared = prepareGeometry(timeline.points.map((p) => [p.lat, p.lng]));
  const location = locate(timeline, prepared, 700, [50, 50]);

  assert.equal(location.finished, true);
  assert.equal(location.atDepot, true);
});

/* ------------------------------------------------------------- simulateDay */

test("simulateDay returns one position per assignment", () => {
  const plan = {
    days: [
      {
        date: "2026-12-02",
        assignments: [assignment(), assignment({ driverId: "drv-2", driverName: "Sofiane" })],
      },
    ],
  };

  const positions = simulateDay({ plan, date: "2026-12-02", minutes: 510 });
  assert.equal(positions.length, 2);
  assert.equal(positions[0].driverId, "drv-1");
  assert.equal(positions[0].totalStops, 2);
  assert.equal(positions[0].moving, true);
  assert.equal(positions[0].nextStop.orderId, "ord-1");
});

test("simulateDay returns nothing for a date with no plan", () => {
  const plan = { days: [{ date: "2026-12-02", assignments: [assignment()] }] };
  assert.deepEqual(simulateDay({ plan, date: "2026-12-05", minutes: 510 }), []);
});

test("formatMinutes renders a 24-hour clock", () => {
  assert.equal(formatMinutes(0), "00:00");
  assert.equal(formatMinutes(480), "08:00");
  assert.equal(formatMinutes(1410), "23:30");
});
