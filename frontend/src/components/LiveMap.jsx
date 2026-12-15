/**
 * Leaflet map for the live operations screen.
 *
 * Free OpenStreetMap tiles, no API key. The route polylines are the geometry
 * the backend fetched from the public OSRM demo server (or a dashed straight
 * line when OSRM was unreachable — the class makes that visible).
 *
 * Leaflet owns its DOM, so this component keeps imperative references in refs
 * and only re-creates the layers that actually changed: routes are rebuilt when
 * the geometry changes (so the draw-in animation runs once), markers are moved
 * in place on every tick.
 */
import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const DEPOT = [36.7538, 3.0588];

const TRUCK_SVG = `
<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
     stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M2 6h10v9H2z" />
  <path d="M12 9h4l4 4v2h-8z" />
  <circle cx="6" cy="18" r="1.6" />
  <circle cx="17" cy="18" r="1.6" />
</svg>`;

const STATUS_COLOR = {
  alert: "#D64545",
  driving: "#0F6E5E",
  resting: "#E8A33D",
  stopped: "#64748b",
  idle: "#94a3b8",
};

/** The colour a marker should use, given the position and its compliance row. */
function displayStatus(position, evaluation) {
  if (evaluation?.status === "alert") return "alert";
  if (position.moving) return "driving";
  if (position.atDepot) return "idle";
  return "stopped";
}

export default function LiveMap({
  positions = [],
  routes = [],
  evaluations = [],
  selectedDriverId = null,
  onSelect,
  showAllStops = false,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const routeLayerRef = useRef(null);
  const trailLayerRef = useRef(null);
  const stopLayerRef = useRef(null);
  const markerLayerRef = useRef(null);
  const markersRef = useRef(new Map());
  const trailsRef = useRef(new Map());
  const didFitRef = useRef(false);

  /* ------------------------------------------------------------- map setup */
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;

    const map = L.map(containerRef.current, {
      center: DEPOT,
      zoom: 6,
      zoomControl: true,
      scrollWheelZoom: true,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · routing: OSRM demo',
    }).addTo(map);

    L.circleMarker(DEPOT, {
      radius: 6,
      color: "#0F6E5E",
      fillColor: "#0F6E5E",
      fillOpacity: 1,
      weight: 2,
    })
      .bindTooltip("Alger depot", { direction: "top" })
      .addTo(map);

    routeLayerRef.current = L.layerGroup().addTo(map);
    trailLayerRef.current = L.layerGroup().addTo(map);
    stopLayerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    // Leaflet needs a nudge when it is created inside a flex/grid panel.
    const resize = setTimeout(() => map.invalidateSize(), 120);

    return () => {
      clearTimeout(resize);
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      trailLayerRef.current = null;
      stopLayerRef.current = null;
      markerLayerRef.current = null;
      markersRef.current.clear();
      trailsRef.current.clear();
      didFitRef.current = false;
    };
  }, []);

  /* --------------------------------------------------------------- routes */
  const routeSignature = routes
    .map((r) => `${r.driverId}:${r.source}:${r.geometry?.length ?? 0}`)
    .join("|");

  useEffect(() => {
    const map = mapRef.current;
    const layer = routeLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const bounds = [];
    for (const route of routes) {
      if (!route.geometry?.length) continue;
      const evaluation = evaluations.find((e) => e.driverId === route.driverId);
      const status = evaluation?.status === "alert" ? "alert" : "driving";
      // The base route is deliberately pale: the travelled trail (drawn below)
      // is what should stand out as the truck advances.
      const line = L.polyline(route.geometry, {
        color: status === "alert" ? STATUS_COLOR.alert : "#7fbfb2",
        weight: 3,
        opacity: 0.6,
        className: `route-line${route.source === "straight" ? " route-straight" : ""}`,
      });
      line.addTo(layer);
      line.bindTooltip(
        `${route.driverName} · ${route.source === "osrm" ? "OSRM road route" : "straight-line fallback"}`,
        { sticky: true }
      );

      // Draw the route in once. Leaflet owns the <path>; measure it and animate.
      const path = line.getElement();
      if (path && route.source === "osrm") {
        const length = path.getTotalLength();
        path.style.strokeDasharray = String(length);
        path.style.strokeDashoffset = String(length);
        requestAnimationFrame(() => {
          path.style.strokeDashoffset = "0";
        });
      }
      bounds.push(...route.geometry);
    }

    if (!didFitRef.current && bounds.length) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [34, 34], maxZoom: 8 });
      didFitRef.current = true;
    }
    // Rebuild only when the geometry/source changes, not on every position tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeSignature]);

  /* -------------------------------------------------------------- markers */
  useEffect(() => {
    const layer = markerLayerRef.current;
    if (!layer) return;

    const seen = new Set();
    for (const position of positions) {
      const evaluation = evaluations.find((e) => e.driverId === position.driverId);
      const status = displayStatus(position, evaluation);
      const selected = selectedDriverId === position.driverId;
      seen.add(position.driverId);

      const html = `<div class="driver-marker status-${status}${selected ? " is-selected" : ""}">${TRUCK_SVG}</div>`;
      const icon = L.divIcon({
        className: "",
        html,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        popupAnchor: [0, -18],
      });

      const point = [position.position.lat, position.position.lng];
      let marker = markersRef.current.get(position.driverId);
      if (!marker) {
        marker = L.marker(point, { icon, keyboard: true, title: position.driverName });
        marker.on("click", () => onSelect?.(position.driverId));
        marker.addTo(layer);
        markersRef.current.set(position.driverId, marker);
      } else {
        marker.setLatLng(point);
        marker.setIcon(icon);
      }

      const next = position.nextStop
        ? `Next: ${position.nextStop.sequence}. ${position.nextStop.wilaya} (${position.nextStop.eta})`
        : position.atDepot
          ? "At the Alger depot"
          : "At a customer";
      marker.bindTooltip(
        `<strong>${position.driverName}</strong><br/>${next}<br/><span style="opacity:.7">${position.completedStops}/${position.totalStops} stops done</span>`,
        { direction: "top", offset: [0, -14] }
      );
    }

    // Remove markers for drivers who left the plan.
    for (const [driverId, marker] of markersRef.current) {
      if (!seen.has(driverId)) {
        layer.removeLayer(marker);
        markersRef.current.delete(driverId);
      }
    }

    /* Fading progress trails: remember where each truck has been and redraw
     * short segments with rising opacity toward the current position. This is
     * client-side only; the backend snapshot stays a single point per driver. */
    const trailLayer = trailLayerRef.current;
    if (trailLayer) {
      trailLayer.clearLayers();
      const liveIds = new Set();

      for (const position of positions) {
        const driverId = position.driverId;
        liveIds.add(driverId);
        const evaluation = evaluations.find((e) => e.driverId === driverId);
        const color = STATUS_COLOR[displayStatus(position, evaluation)] || STATUS_COLOR.driving;
        const selected = selectedDriverId === driverId;
        const point = { lat: position.position.lat, lng: position.position.lng, color };
        let trail = trailsRef.current.get(driverId) || [];
        const last = trail[trail.length - 1];

        if (last) {
          const jump = Math.abs(last.lat - point.lat) + Math.abs(last.lng - point.lng);
          // A clock loop or a regenerated plan teleports the truck: start over
          // instead of drawing a streak across the whole map.
          if (jump > 1.5) trail = [];
        }

        const previous = trail[trail.length - 1];
        if (
          !previous ||
          Math.abs(previous.lat - point.lat) + Math.abs(previous.lng - point.lng) > 0.0004
        ) {
          trail.push(point);
          if (trail.length > 48) trail.shift();
        }
        trailsRef.current.set(driverId, trail);

        for (let i = 1; i < trail.length; i += 1) {
          const alpha = 0.06 + (i / trail.length) * (selected ? 0.8 : 0.55);
          L.polyline([[trail[i - 1].lat, trail[i - 1].lng], [trail[i].lat, trail[i].lng]], {
            color: trail[i].color,
            weight: selected ? 4.5 : 3.5,
            opacity: alpha,
            lineCap: "round",
            interactive: false,
          }).addTo(trailLayer);
        }
      }

      for (const driverId of [...trailsRef.current.keys()]) {
        if (!liveIds.has(driverId)) trailsRef.current.delete(driverId);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions, evaluations, selectedDriverId]);

  /* ----------------------------------------------------------- stop pins */
  const stopSignature = positions
    .map((p) => `${p.driverId}:${p.completedStops}:${p.stops?.length}`)
    .join("|");

  useEffect(() => {
    const layer = stopLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const position of positions) {
      if (selectedDriverId && position.driverId !== selectedDriverId && !showAllStops) continue;
      const evaluation = evaluations.find((e) => e.driverId === position.driverId);
      const selected = selectedDriverId === position.driverId;

      for (const stop of position.stops || []) {
        const done = stop.sequence <= position.completedStops;
        const pin = L.divIcon({
          className: "",
          html: `<div class="stop-pin" style="${done ? "opacity:.45" : ""}${
            selected ? ";border-color:#E8A33D;color:#a06820" : ""
          }">${stop.sequence}</div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });
        L.marker([stop.lat, stop.lng], { icon: pin, interactive: true })
          .bindTooltip(
            `${position.driverName} · stop ${stop.sequence}: ${stop.wilaya} · ETA ${stop.eta}${
              done ? " · done" : ""
            }`,
            { direction: "top", offset: [0, -10] }
          )
          .addTo(layer);
      }

      // Silence the unused-variable warning while keeping the intent explicit.
      void evaluation;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopSignature, selectedDriverId, showAllStops]);

  return <div ref={containerRef} className="orkestr-map" />;
}
