/**
 * Geography for the live map.
 *
 * We do not have street addresses, so a stop is a wilaya, and a wilaya is a
 * point. The coordinates below are the approximate centre of each wilaya's
 * capital — good enough to draw a believable route on a map and to order
 * stops by proximity. They are NOT geocoded addresses, and the README says so.
 *
 * Routing is delegated to the free public OSRM demo server (no key, no
 * billing). It is a demo endpoint with no uptime guarantee, so every call has
 * a timeout and a straight-line fallback: the feature degrades, it never fails.
 */

/** The company depot. All routes start and end here. */
export const DEPOT = { name: "Alger depot", lat: 36.7538, lng: 3.0588 };

/** Approximate wilaya centres. Keys match `WILAYAS` in lib/data.js exactly. */
export const WILAYA_COORDS = {
  Adrar: { lat: 27.8743, lng: -0.2939 },
  Chlef: { lat: 36.1647, lng: 1.3317 },
  Laghouat: { lat: 33.8, lng: 2.865 },
  "Oum El Bouaghi": { lat: 35.8754, lng: 7.1135 },
  Batna: { lat: 35.5559, lng: 6.1741 },
  Béjaïa: { lat: 36.7509, lng: 5.0567 },
  Biskra: { lat: 34.8504, lng: 5.7281 },
  Béchar: { lat: 31.6167, lng: -2.2167 },
  Blida: { lat: 36.4703, lng: 2.8277 },
  Bouira: { lat: 36.374, lng: 3.902 },
  Tamanrasset: { lat: 22.785, lng: 5.5228 },
  Tébessa: { lat: 35.4042, lng: 8.1244 },
  Tlemcen: { lat: 34.8783, lng: -1.315 },
  Tiaret: { lat: 35.3711, lng: 1.317 },
  "Tizi Ouzou": { lat: 36.7118, lng: 4.0435 },
  Alger: { lat: 36.7538, lng: 3.0588 },
  Djelfa: { lat: 34.6703, lng: 3.263 },
  Jijel: { lat: 36.8206, lng: 5.7667 },
  Sétif: { lat: 36.1898, lng: 5.4108 },
  Saïda: { lat: 34.8303, lng: 0.1517 },
  Skikda: { lat: 36.8761, lng: 6.9094 },
  "Sidi Bel Abbès": { lat: 35.1899, lng: -0.6308 },
  Annaba: { lat: 36.9, lng: 7.7667 },
  Guelma: { lat: 36.4621, lng: 7.4262 },
  Constantine: { lat: 36.365, lng: 6.6147 },
  Médéa: { lat: 36.2642, lng: 2.7539 },
  Mostaganem: { lat: 35.9315, lng: 0.0892 },
  "M'Sila": { lat: 35.7058, lng: 4.5419 },
  Mascara: { lat: 35.3975, lng: 0.1401 },
  Ouargla: { lat: 31.9494, lng: 5.3255 },
  Oran: { lat: 35.6971, lng: -0.6308 },
  "El Bayadh": { lat: 33.6803, lng: 1.0192 },
  Illizi: { lat: 26.4833, lng: 8.4667 },
  "Bordj Bou Arréridj": { lat: 36.0731, lng: 4.7608 },
  Boumerdès: { lat: 36.7664, lng: 3.4772 },
  "El Tarf": { lat: 36.7672, lng: 8.3138 },
  Tindouf: { lat: 27.6711, lng: -8.1474 },
  Tissemsilt: { lat: 35.6072, lng: 1.8108 },
  "El Oued": { lat: 33.3683, lng: 6.8674 },
  Khenchela: { lat: 35.4358, lng: 7.1433 },
  "Souk Ahras": { lat: 36.2864, lng: 7.9511 },
  Tipaza: { lat: 36.5894, lng: 2.4478 },
  Mila: { lat: 36.4503, lng: 6.2644 },
  "Aïn Defla": { lat: 36.2639, lng: 1.9678 },
  Naâma: { lat: 33.2667, lng: -0.3167 },
  "Aïn Témouchent": { lat: 35.2975, lng: -1.1405 },
  Ghardaïa: { lat: 32.4909, lng: 3.6735 },
  Relizane: { lat: 35.7373, lng: 0.5556 },
  Timimoun: { lat: 29.2639, lng: 0.2306 },
  "Bordj Badji Mokhtar": { lat: 21.3287, lng: 0.9545 },
  "Ouled Djellal": { lat: 34.4167, lng: 5.0667 },
  "Béni Abbès": { lat: 30.1333, lng: -2.1667 },
  "In Salah": { lat: 27.1953, lng: 2.4728 },
  "In Guezzam": { lat: 19.5686, lng: 5.7722 },
  Touggourt: { lat: 33.1, lng: 6.0667 },
  Djanet: { lat: 24.5542, lng: 9.4844 },
  "El M'Ghair": { lat: 33.9506, lng: 5.9242 },
  "El Meniaa": { lat: 30.5833, lng: 2.8833 },
};

/** Centre of the country, used when a destination is not in the table. */
const ALGERIA_CENTRE = { lat: 28.0339, lng: 1.6596 };

/** Coordinates for a wilaya name. Unknown names fall back to the country centre. */
export function coordOf(wilaya) {
  return WILAYA_COORDS[wilaya] || ALGERIA_CENTRE;
}

/** Great-circle distance in km. Used to order stops by proximity. */
export function haversineKm(a, b) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/* ------------------------------------------------------------------ routing */

const OSRM_BASE = process.env.OSRM_BASE || "https://router.project-osrm.org";
const ROUTE_TIMEOUT_MS = Number(process.env.OSRM_TIMEOUT_MS) || 2500;

/**
 * Route geometry between an ordered list of points, following roads.
 *
 * Returns `{ geometry: [[lat, lng], ...], legDistancesKm: [...], source }`.
 * `source` is "osrm" when the public server answered, "straight" when we fell
 * back — the UI shows which one so nobody mistakes a straight line for a road.
 *
 * The result is cached by the caller (liveHub), not here, so this stays a thin
 * adapter with no hidden global state.
 */
export async function fetchRouteGeometry(points) {
  const fallback = {
    geometry: points.map((p) => [p.lat, p.lng]),
    legDistancesKm: points.slice(1).map((p, i) => haversineKm(points[i], p)),
    source: "straight",
  };
  if (points.length < 2) return fallback;

  const coords = points.map((p) => `${p.lng},${p.lat}`).join(";");
  const url = `${OSRM_BASE}/route/v1/driving/${coords}?overview=simplified&geometries=geojson`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ROUTE_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return fallback;
    const body = await response.json();
    const route = body?.routes?.[0];
    if (!route?.geometry?.coordinates?.length) return fallback;

    return {
      // OSRM returns [lng, lat]; Leaflet wants [lat, lng].
      geometry: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      legDistancesKm: (route.legs || []).map((leg) => leg.distance / 1000),
      source: "osrm",
    };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
