/**
 * Random demo-data generator.
 *
 * Used by the admin "Generate random demo data" action so the app never feels
 * locked to its initial seed. Produces 3-8 drivers, 4-6 vehicles and 15-60
 * orders whose total load is roughly 60-75% of the fleet's period capacity —
 * busy enough that priorities compete for slots, but not so busy that half the
 * board turns red with unassigned orders.
 */
import { todayISO, addDays } from "../lib/dates.js";
import {
  WILAYAS, FIRST_NAMES, LAST_NAMES, VEHICLE_TYPES, PRIORITIES,
} from "../lib/data.js";
import { buildScriptedEvents } from "../lib/demoEvents.js";
import { computeInspectionScore } from "./inspectionService.js";

const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/**
 * @param {number} horizon number of days in the planning period (1-7)
 */
export function generateDemoData(horizon = 3) {
  const today = todayISO();
  const day = (n) => addDays(today, n);
  const h = Math.min(7, Math.max(1, horizon));

  /* ---- vehicles: always at least one large truck ---- */
  const driverCount = randInt(3, 8);
  const vehicleTypes = [];
  for (let i = 0; i < driverCount; i++) {
    vehicleTypes.push(pick(["small", "medium", "medium", "medium", "large"]));
  }
  if (!vehicleTypes.includes("large")) vehicleTypes[driverCount - 1] = "large";

  const vehicles = vehicleTypes.map((type, i) => ({
    id: `veh-${i + 1}`,
    type,
    capacity: VEHICLE_TYPES[type].capacity,
    label: {
      small: pick(["Renault Kangoo", "Peugeot Partner", "Fiat Doblo"]),
      medium: pick(["Isuzu NKR", "JAC 1040", "Hyundai HD72"]),
      large: pick(["Mercedes Atego", "Iveco Eurocargo"]),
    }[type],
    plate: `${String(randInt(1, 58)).padStart(2, "0")}-${randInt(1000, 9999)}-1${randInt(10, 24)}`,
  }));

  /* ---- transport providers ---- */
  // The company contracts carriers; drivers are spread across them round-robin
  // so the "same provider first" replacement rule has something to work with.
  const providers = [
    {
      id: "prv-1", name: "Bejaia Logistics", contactName: "Nadir Ould Ali",
      contactPhone: "+213 34 21 55 10", contactEmail: "ops@bejaialogistics.dz",
    },
    {
      id: "prv-2", name: "Trans-Sahara Express", contactName: "Samira Cherifi",
      contactPhone: "+213 29 77 40 12", contactEmail: "dispatch@transsahara.dz",
    },
    {
      id: "prv-3", name: "Mitidja Cargo", contactName: "Réda Bouzid",
      contactPhone: "+213 25 31 08 44", contactEmail: "contact@mitidjacargo.dz",
    },
  ];

  /* ---- drivers ---- */
  const usedNames = new Set();
  const drivers = [];
  for (let i = 0; i < driverCount; i++) {
    let name;
    do {
      name = `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
    } while (usedNames.has(name));
    usedNames.add(name);

    const calendar = {};
    for (let d = 0; d < 7; d++) calendar[day(d)] = Math.random() < 0.88;
    // never generate a driver with zero availability inside the period
    if (!Array.from({ length: h }, (_, d) => calendar[day(d)]).some(Boolean)) {
      calendar[day(randInt(0, h - 1))] = true;
    }

    drivers.push({
      id: `drv-${i + 1}`,
      name,
      vehicleId: vehicles[i].id,
      providerId: providers[i % providers.length].id,
      maxDailyHours: pick([7, 8, 8, 8, 9]),
      complianceScore: randInt(62, 99),
      phone: `+213 ${pick(["5", "6", "7"])}${randInt(10, 99)} ${randInt(10, 99)} ${randInt(10, 99)} ${randInt(10, 99)}`,
      availability: calendar,
    });
  }

  /* ---- orders: sized against the fleet's period capacity ---- */
  const totalCapacity = drivers.reduce((sum, d) => sum + VEHICLE_TYPES[vehicles.find((v) => v.id === d.vehicleId).type].capacity, 0) * h;
  const targetLoad = totalCapacity * (0.60 + Math.random() * 0.15);
  const count = Math.min(60, Math.max(15, Math.round(targetLoad / 330)));

  const maxCapacity = Math.max(...vehicles.map((v) => v.capacity));
  const heavyMax = Math.min(1400, maxCapacity);

  const orders = [];
  for (let i = 0; i < count; i++) {
    const r = Math.random();
    const size = r < 0.55 ? randInt(40, 200)
      : r < 0.88 || heavyMax < 650 ? randInt(200, 600)
        : randInt(600, heavyMax);

    const deadlineOffset = Math.floor(Math.pow(Math.random(), 1.25) * h);

    orders.push({
      id: `ord-${i + 1}`,
      reference: `CMD-${String(i + 1).padStart(3, "0")}`,
      destination: pick(WILAYAS),
      size,
      priority: Math.random() < 0.25 ? "High" : Math.random() < 0.6 ? "Medium" : "Low",
      deadlineDate: day(Math.min(h - 1, deadlineOffset)),
      status: "pending",
      assignedDriverId: null,
      assignedDate: null,
      createdAt: new Date().toISOString(),
    });
  }

  /* ---- inspections: every generated vehicle starts roadworthy ---- */
  // The curated seed keeps one failed inspection to demonstrate the dispatch
  // gate. Random demo data does not, so a freshly generated fleet can always
  // be planned immediately.
  const inspections = vehicles.map((vehicle, i) => {
    const items = {
      controleTechnique: { valid: true, expiryDate: day(randInt(120, 300)) },
      documents: { valid: true, expiryDate: day(randInt(90, 240)) },
      tires: { ok: true, note: "" },
      firstAidKit: { present: true },
      fireExtinguisher: { present: true },
      bodywork: { ok: true, note: "" },
    };
    return {
      id: `insp-${i + 1}`,
      vehicleId: vehicle.id,
      inspectedAt: new Date(Date.now() - randInt(2, 20) * 86400000).toISOString(),
      inspectedBy: "Admin",
      inspectedById: "usr-1",
      items,
      score: computeInspectionScore(items),
      passThreshold: 80,
      note: "Generated demo inspection",
    };
  });

  return {
    vehicles,
    drivers,
    orders,
    providers,
    inspections,
    scriptedEvents: buildScriptedEvents(drivers),
  };
}

export { PRIORITIES, shuffle };
