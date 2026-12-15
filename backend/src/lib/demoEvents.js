/**
 * Scripted demo events for the extended monitoring rules.
 *
 * HONESTY: these are static, pre-scripted events, not computed from GPS speed
 * or real route matching. A real deployment would receive them from a driver's
 * mobile app; this MVP attaches them to seeded drivers so the alert feed shows
 * every event type during a pitch. The UI labels them "scripted demo".
 *
 * Times are minutes after midnight, so the events survive a database reseed on
 * any calendar day.
 */

export const APPROVED_ROUTES = [
  {
    id: "apr-1",
    name: "Rocade Sud — Alger → Blida",
    from: "Alger",
    to: "Blida",
    via: ["Birkhadem", "Chiffa"],
    note: "Approved heavy-vehicle corridor; avoids the city centre.",
  },
  {
    id: "apr-2",
    name: "RN11 — Alger → Tipaza",
    from: "Alger",
    to: "Tipaza",
    via: ["Bou Ismaïl", "Hadjout"],
    note: "Coastal route approved for vans and medium trucks.",
  },
  {
    id: "apr-3",
    name: "RN24 — Alger → Boumerdès",
    from: "Alger",
    to: "Boumerdès",
    via: ["Réghaïa", "Boudouaou"],
    note: "Approved northern corridor.",
  },
];

/**
 * Build the demo event list for whatever drivers the seed/generator created.
 *
 *   first driver  → scripted speeding event
 *   second driver → scripted off-route deviation + soft 19:45 stop reminder
 *   third driver  → hard night-driving violation (still driving after 20:00)
 *
 * With fewer drivers, events are attached to whoever exists. With none, the
 * list is empty and the feature simply does not fabricate a driver.
 */
export function buildScriptedEvents(drivers = []) {
  const [first, second, third] = drivers;
  const events = [];

  if (first) {
    events.push({
      id: "evt-speed-1",
      type: "speeding",
      driverId: first.id,
      atMinutes: 11 * 60 + 20,
      untilMinutes: 11 * 60 + 35,
      speedKmh: 92,
      limitKmh: 80,
      road: "RN5",
      note: "Scripted speeding event — a real deployment would read this from the driver app.",
    });
  }

  if (second) {
    events.push({
      id: "evt-offroute-1",
      type: "off_route",
      driverId: second.id,
      atMinutes: 10 * 60 + 10,
      untilMinutes: 10 * 60 + 35,
      approvedRouteId: "apr-1",
      deviationKm: 3.4,
      note: "Scripted off-route event — not computed from a GPS trace.",
    });
    // Soft reminder: still driving at 19:45, stops just before the hard cutoff.
    events.push({
      id: "evt-status-soft-drive",
      type: "status",
      driverId: second.id,
      status: "driving",
      atMinutes: 19 * 60 + 40,
      untilMinutes: 19 * 60 + 59,
    });
    events.push({
      id: "evt-status-soft-stop",
      type: "status",
      driverId: second.id,
      status: "stopped",
      atMinutes: 19 * 60 + 59,
      untilMinutes: 22 * 60,
    });
  }

  if (third) {
    // Hard violation: still driving after the 20:00 cutoff.
    events.push({
      id: "evt-status-hard-drive",
      type: "status",
      driverId: third.id,
      status: "driving",
      atMinutes: 19 * 60 + 40,
      untilMinutes: 21 * 60 + 30,
    });
  }

  return events;
}

/** Approved route for a scripted event, with a safe fallback. */
export function approvedRouteFor(events, eventId) {
  const event = (events || []).find((e) => e.id === eventId);
  return APPROVED_ROUTES.find((r) => r.id === event?.approvedRouteId) || null;
}
