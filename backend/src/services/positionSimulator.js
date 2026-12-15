/**
 * ============================================================================
 *  Orkestr — position simulator
 * ============================================================================
 *
 *  HONESTY, FIRST: there is no GPS hardware and no telematics device in this
 *  project. Nothing here reads a real truck. This module takes the plan the
 *  engine already produced — stop order, ETAs, travel and service minutes —
 *  and plays it forward on a clock, so the map shows where a driver *would* be
 *  if the day went exactly as planned. The UI labels it "Simulated positions —
 *  demo mode" and the README says the same thing.
 *
 *  That distinction is what makes it defensible: we are not faking a GPS
 *  signal, we are visualising a plan we can already explain.
 *
 *  ---------------------------------------------------------------------------
 *  HOW A DAY IS REPRESENTED
 *  ---------------------------------------------------------------------------
 *  One driver-day becomes a timeline of legs:
 *
 *      depot --travel--> stop 1 --service--> stop 2 --service--> ... --travel--> depot
 *
 *  Every leg has a travel window and a service window, both taken from the
 *  assignment's own `stops[]` (which the planning engine computed from the
 *  same time model the UI displays). Given a simulated clock, `locate()`
 *  answers: which leg, how far along it, and therefore which point on the
 *  polyline the marker sits on.
 *
 *  The polyline itself comes from OSRM when the public demo server answers,
 *  and from straight lines between wilaya centres when it does not. The
 *  response carries `source: "osrm" | "straight"` so the UI never pretends a
 *  straight line is a road.
 */

import { coordOf, haversineKm, DEPOT } from "../lib/geo.js";
import { TIME_MODEL } from "./planningEngine.js";

/** Minutes after midnight at which every route leaves the depot. */
export const ROUTE_START_MINUTES = TIME_MODEL.dayStartMinutes;

/* ========================================================================== */
/*  Timeline                                                                   */
/* ========================================================================== */

/**
 * Turn one plan assignment into a time-indexed route.
 *
 * Pure: no network, no clock. The coordinates come from the assignment's
 * `stops[]` (the engine already attached them), so this is just arithmetic.
 */
export function buildTimeline(assignment, date, startMinutes = ROUTE_START_MINUTES) {
  const stops = assignment?.stops || [];
  const points = [{ lat: DEPOT.lat, lng: DEPOT.lng, kind: "depot", label: DEPOT.name }];
  const legs = [];

  let clock = startMinutes;

  for (const stop of stops) {
    const from = points[points.length - 1];
    const to = {
      lat: stop.lat,
      lng: stop.lng,
      kind: "stop",
      orderId: stop.orderId,
      sequence: stop.sequence,
      label: stop.wilaya,
    };

    const travelStart = clock;
    const travelEnd = clock + (stop.travelMinutes ?? 0);
    const serviceStart = travelEnd;
    const serviceEnd = serviceStart + (stop.serviceMinutes ?? 0);
    clock = serviceEnd;

    legs.push({
      index: legs.length,
      sequence: stop.sequence,
      orderId: stop.orderId,
      wilaya: stop.wilaya,
      from,
      to,
      travelStart,
      travelEnd,
      serviceStart,
      serviceEnd,
      eta: stop.eta,
    });

    points.push(to);
  }

  return {
    driverId: assignment.driverId,
    driverName: assignment.driverName,
    date,
    startMinutes,
    endMinutes: clock,
    totalMinutes: clock - startMinutes,
    points,
    legs,
  };
}

/* ========================================================================== */
/*  Geometry                                                                   */
/* ========================================================================== */

/** Cumulative arc length of a [[lat,lng], ...] polyline, in km. */
export function prepareGeometry(geometry) {
  const points = (geometry || []).map(([lat, lng]) => ({ lat, lng }));
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1] + haversineKm(points[i - 1], points[i]));
  }
  return { points, cumulative, total: cumulative[cumulative.length - 1] || 0 };
}

/** The point at `distance` km along a prepared polyline. */
export function pointAtDistance(prepared, distance) {
  const { points, cumulative, total } = prepared;
  if (!points.length) return { lat: DEPOT.lat, lng: DEPOT.lng };
  if (total === 0 || points.length === 1) return points[0];

  const target = Math.max(0, Math.min(distance, total));
  // Linear scan: a route has a few hundred points at most, and this runs a
  // handful of times per second. A binary search would be premature.
  let i = 1;
  while (i < cumulative.length - 1 && cumulative[i] < target) i++;

  const span = cumulative[i] - cumulative[i - 1] || 1;
  const t = (target - cumulative[i - 1]) / span;
  return {
    lat: points[i - 1].lat + (points[i].lat - points[i - 1].lat) * t,
    lng: points[i - 1].lng + (points[i].lng - points[i - 1].lng) * t,
  };
}

/**
 * Leg boundaries in km along the full geometry.
 *
 * OSRM reports a distance per leg, which is exactly the split we need. When we
 * are on the straight-line fallback there are no legs, so we divide the total
 * length proportionally to each leg's planned travel minutes — a defensible
 * approximation, and it is only ever used on the fallback path.
 */
function legBoundaries(timeline, prepared, legDistancesKm) {
  const usable = Array.isArray(legDistancesKm) && legDistancesKm.length === timeline.legs.length;
  const boundaries = [0];
  if (usable) {
    let acc = 0;
    for (const km of legDistancesKm) {
      acc += km;
      boundaries.push(acc);
    }
  } else {
    const planned = timeline.legs.reduce((sum, leg) => sum + Math.max(0, leg.travelEnd - leg.travelStart), 0) || 1;
    let acc = 0;
    for (const leg of timeline.legs) {
      acc += prepared.total * (Math.max(0, leg.travelEnd - leg.travelStart) / planned);
      boundaries.push(acc);
    }
  }
  // Normalise to the geometry's real length, in case OSRM and our haversine
  // walk disagree slightly.
  const last = boundaries[boundaries.length - 1] || 1;
  return boundaries.map((value) => (value / last) * prepared.total);
}

/* ========================================================================== */
/*  Locate                                                                     */
/* ========================================================================== */

/**
 * Where is this driver at `minutes` after midnight?
 *
 * Returns a position on the polyline plus enough context for the detail panel:
 * the leg they are on, the next stop and its ETA, and whether they are moving
 * or standing at a customer.
 */
export function locate(timeline, prepared, minutes, legDistancesKm) {
  const { startMinutes, endMinutes } = timeline;
  const clamped = Math.max(startMinutes, Math.min(minutes, endMinutes));

  if (!timeline.legs.length) {
    return {
      position: { lat: DEPOT.lat, lng: DEPOT.lng },
      moving: false,
      atDepot: true,
      leg: null,
      nextLeg: null,
      progress: 0,
    };
  }

  // Before departure the driver is parked at the depot, not already rolling.
  if (minutes <= startMinutes) {
    return {
      position: { lat: DEPOT.lat, lng: DEPOT.lng },
      moving: false,
      atDepot: true,
      leg: null,
      nextLeg: timeline.legs[0],
      nextStop: timeline.legs[0],
      progress: 0,
    };
  }

  const boundaries = legBoundaries(timeline, prepared, legDistancesKm);
  const progress = timeline.totalMinutes > 0
    ? (clamped - startMinutes) / timeline.totalMinutes
    : 0;

  if (clamped >= endMinutes) {
    return {
      position: { lat: DEPOT.lat, lng: DEPOT.lng },
      moving: false,
      atDepot: true,
      finished: true,
      leg: timeline.legs[timeline.legs.length - 1],
      nextLeg: null,
      progress: 1,
    };
  }

  for (const leg of timeline.legs) {
    if (clamped > leg.serviceEnd) continue;

    // Moving between two stops.
    if (clamped < leg.travelEnd) {
      const duration = Math.max(1, leg.travelEnd - leg.travelStart);
      const f = (clamped - leg.travelStart) / duration;
      const from = boundaries[leg.index];
      const to = boundaries[leg.index + 1] ?? boundaries[leg.index];
      const position = pointAtDistance(prepared, from + (to - from) * Math.max(0, Math.min(1, f)));
      return {
        position,
        moving: true,
        atDepot: false,
        leg,
        nextLeg: leg,
        nextStop: leg,
        progress,
        legProgress: f,
      };
    }

    // Standing at the customer.
    const next = timeline.legs[leg.index + 1] || null;
    return {
      position: { lat: leg.to.lat, lng: leg.to.lng },
      moving: false,
      atDepot: false,
      atStop: leg,
      leg,
      nextLeg: next,
      nextStop: next,
      progress,
    };
  }

  return {
    position: { lat: DEPOT.lat, lng: DEPOT.lng },
    moving: false,
    atDepot: true,
    leg: timeline.legs[timeline.legs.length - 1],
    nextLeg: null,
    progress,
  };
}

/* ========================================================================== */
/*  Whole-day simulation                                                       */
/* ========================================================================== */

/**
 * Simulate every driver with a route on `date`.
 *
 * @param {object} params
 * @param {object} params.plan          The stored plan.
 * @param {string} params.date          ISO date to simulate (usually today).
 * @param {number} params.minutes       Simulated clock, minutes after midnight.
 * @param {Map<string,{prepared:object, legDistancesKm:number[], source:string}>} params.geometries
 * @param {Object<string,object>} [params.statusByDriver]  Live status per driver.
 */
export function simulateDay({
  plan,
  date,
  minutes,
  geometries = new Map(),
  statusByDriver = {},
  scriptedByDriver = {},
}) {
  const day = plan?.days?.find((d) => d.date === date);
  if (!day) return [];

  return day.assignments.map((assignment) => {
    const timeline = buildTimeline(assignment, date);
    const geometry = geometries.get(assignment.driverId);
    const prepared = geometry?.prepared ?? prepareGeometry(
      timeline.points.map((p) => [p.lat, p.lng])
    );
    const location = locate(timeline, prepared, minutes, geometry?.legDistancesKm);

    // Scripted demo events can override the derived status and nudge the
    // marker off the approved corridor. Both are labelled `scripted: true` so
    // the UI never presents them as telemetry.
    const scripted = scriptedByDriver[assignment.driverId] || null;
    let position = location.position;
    let moving = location.moving;

    if (scripted?.status === "driving") {
      moving = true;
      if (prepared.total > 0) {
        position = pointAtDistance(prepared, prepared.total * 0.55);
      }
    }

    if (scripted?.offRoute) {
      position = { lat: position.lat + 0.022, lng: position.lng + 0.031 };
    }

    const nextStop = location.nextStop || null;
    const completedStops = timeline.legs.filter((leg) => leg.serviceEnd <= minutes).length;

    return {
      driverId: assignment.driverId,
      driverName: assignment.driverName,
      date,
      position,
      moving,
      atDepot: Boolean(location.atDepot),
      atStop: location.atStop || null,
      nextStop: nextStop
        ? {
            sequence: nextStop.sequence,
            orderId: nextStop.orderId,
            wilaya: nextStop.wilaya,
            eta: nextStop.eta,
          }
        : null,
      completedStops,
      totalStops: timeline.legs.length,
      progress: location.progress,
      routeStart: formatMinutes(timeline.startMinutes),
      routeEnd: formatMinutes(timeline.endMinutes),
      geometrySource: geometry?.source ?? "straight",
      stops: timeline.legs.map((leg) => ({
        sequence: leg.sequence,
        orderId: leg.orderId,
        wilaya: leg.wilaya,
        eta: leg.eta,
        lat: leg.to.lat,
        lng: leg.to.lng,
      })),
      status:
        scripted?.status ??
        statusByDriver[assignment.driverId]?.status ??
        (moving ? "driving" : "idle"),
      compliance: statusByDriver[assignment.driverId] ?? null,
      scripted: scripted
        ? {
            active: Boolean(scripted.status || scripted.offRoute || scripted.speeding),
            status: scripted.status || null,
            offRoute: scripted.offRoute || null,
            speeding: scripted.speeding || null,
          }
        : null,
    };
  });
}

/** "HH:MM" from minutes after midnight. */
export function formatMinutes(minutes) {
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.round(minutes % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
