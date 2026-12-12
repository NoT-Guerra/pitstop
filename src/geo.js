// Pure functions: geometry, Overpass query building, parsing and filtering.
// No DOM or network here, so everything can be unit-tested with `node --test`.

import { describe, matchRule, ruleToQL } from "./categories.js";

const EARTH_RADIUS_M = 6_371_000;

/** Great-circle distance in metres between two {lat, lon} points (haversine). */
export function haversine(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Compass direction from a to b, 8 points ("N", "NE", ...). */
export function compass(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8];
}

/** "850 m" or "1.4 km". */
export function formatDistance(metres) {
  return metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`;
}

/** Overpass QL query for every rule of `category` within `radius` metres. */
export function buildOverpassQuery({ lat, lon }, radius, category) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("Invalid coordinates");
  if (!(radius > 0 && radius <= 10_000)) throw new Error("Radius must be between 1 and 10000 m");
  const around = `(around:${Math.round(radius)},${lat.toFixed(6)},${lon.toFixed(6)})`;
  const selectors = category.rules.map((r) => `nwr${ruleToQL(r)}${around};`).join("");
  return `[out:json][timeout:25];(${selectors});out center tags;`;
}

/** Convert an Overpass element into a flat place object (null if unusable or off-category). */
export function parsePlace(el, origin, category) {
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  if (lat === undefined || lon === undefined) return null;
  const tags = el.tags ?? {};
  const rule = matchRule(category, tags);
  if (!rule) return null;
  const street = [tags["addr:street"], tags["addr:housenumber"]].filter(Boolean).join(" ");
  return {
    id: `${el.type}/${el.id}`,
    name: tags.name ?? tags.brand ?? tags.operator ?? rule.label,
    named: Boolean(tags.name ?? tags.brand ?? tags.operator),
    lat,
    lon,
    match: rule.match,
    matchLabel: rule.label,
    address: [street, tags["addr:city"]].filter(Boolean).join(", "),
    openingHours: tags.opening_hours ?? "",
    website: tags.website ?? tags["contact:website"] ?? "",
    details: describe(tags),
    tags,
    distance: origin ? haversine(origin, { lat, lon }) : 0,
    direction: origin ? compass(origin, { lat, lon }) : "",
  };
}

/** Parse an Overpass response: drop unusable elements and duplicates, sort by distance. */
export function parseOverpass(json, origin, category) {
  const seen = new Set();
  const places = [];
  for (const el of json.elements ?? []) {
    const place = parsePlace(el, origin, category);
    if (place && !seen.has(place.id)) {
      seen.add(place.id);
      places.push(place);
    }
  }
  return places.sort((a, b) => a.distance - b.distance);
}

/**
 * Keep places that pass every enabled filter of the category.
 * `enabled` is a Set of filter ids; `directOnly` hides proxy ("likely") matches.
 */
export function applyFilters(places, category, enabled, { directOnly = false } = {}) {
  const active = category.filters.filter((f) => enabled.has(f.id));
  return places.filter((p) => (!directOnly || p.match === "direct") && active.every((f) => f.test(p.tags)));
}

/** Only allow http(s) links coming from map data (no javascript: URLs). */
export function safeUrl(url) {
  try {
    const u = new URL(url.startsWith("http") ? url : `https://${url}`);
    return ["http:", "https:"].includes(u.protocol) ? u.href : "";
  } catch {
    return "";
  }
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
