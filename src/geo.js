// Pure functions: geometry, Overpass query building, parsing and filtering.
// No DOM or network here, so everything can be unit-tested with `node --test`.

const EARTH_RADIUS_M = 6_371_000;

/** Great-circle distance in metres between two {lat, lon} points (haversine). */
export function haversine(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** "850 m" or "1.4 km". */
export function formatDistance(metres) {
  return metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`;
}

/** Overpass QL query for cafés (nodes and buildings) within `radius` metres. */
export function buildOverpassQuery({ lat, lon }, radius) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("Invalid coordinates");
  if (!(radius > 0 && radius <= 10_000)) throw new Error("Radius must be between 1 and 10000 m");
  const around = `around:${Math.round(radius)},${lat.toFixed(6)},${lon.toFixed(6)}`;
  return `[out:json][timeout:25];(node["amenity"="cafe"](${around});way["amenity"="cafe"](${around}););out center tags;`;
}

/** Convert an Overpass element into a flat café object (null if unusable). */
export function parseCafe(el, origin) {
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  if (lat === undefined || lon === undefined) return null;
  const t = el.tags ?? {};
  const street = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ");
  return {
    id: `${el.type}/${el.id}`,
    name: t.name ?? "Unnamed café",
    lat,
    lon,
    address: [street, t["addr:city"]].filter(Boolean).join(", "),
    openingHours: t.opening_hours ?? "",
    website: t.website ?? t["contact:website"] ?? "",
    wifi: ["wlan", "yes", "free"].includes(t.internet_access),
    outdoor: t.outdoor_seating === "yes",
    wheelchair: t.wheelchair === "yes",
    distance: origin ? haversine(origin, { lat, lon }) : 0,
  };
}

/** Parse an Overpass response: drop unusable elements and duplicates, sort by distance. */
export function parseOverpass(json, origin) {
  const seen = new Set();
  const cafes = [];
  for (const el of json.elements ?? []) {
    const cafe = parseCafe(el, origin);
    if (cafe && !seen.has(cafe.id)) {
      seen.add(cafe.id);
      cafes.push(cafe);
    }
  }
  return cafes.sort((a, b) => a.distance - b.distance);
}

/** Keep cafés matching every enabled filter ({wifi, outdoor, wheelchair}). */
export function applyFilters(cafes, filters) {
  return cafes.filter((c) => Object.entries(filters).every(([key, on]) => !on || c[key]));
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
