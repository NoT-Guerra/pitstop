// Network access: Nominatim (geocoding) and Overpass (OpenStreetMap data).
// Both are free community services: keep requests few and cache results.

import { buildOverpassQuery, parseOverpass } from "./geo.js";

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const OVERPASS = "https://overpass-api.de/api/interpreter";
const cache = new Map();

async function cached(key, loader) {
  if (!cache.has(key)) cache.set(key, loader().catch((err) => { cache.delete(key); throw err; }));
  return cache.get(key);
}

/**
 * Geocode free text to {lat, lon, label}.
 * `viewbox` (two opposite corners [lon1, lat1, lon2, lat2], usually the visible map) makes Nominatim prefer
 * results in that area without excluding others: a bare postcode like "47822" otherwise
 * resolves to whichever country Nominatim ranks first (Ukraine, in that case).
 */
export function geocode(text, viewbox) {
  const bias = viewbox ? `&viewbox=${viewbox.map((v) => v.toFixed(4)).join(",")}` : "";
  const url = `${NOMINATIM}?format=jsonv2&limit=1${bias}&q=${encodeURIComponent(text)}`;
  return cached(url, async () => {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`Geocoding failed (HTTP ${res.status})`);
    const [hit] = await res.json();
    if (!hit) throw new Error(`No place found for "${text}"`);
    return { lat: Number(hit.lat), lon: Number(hit.lon), label: hit.display_name };
  });
}

/** Places of one category around a point, sorted by distance. */
export function findPlaces(origin, radius, category) {
  const query = buildOverpassQuery(origin, radius, category);
  return cached(query, async () => {
    const res = await fetch(OVERPASS, { method: "POST", body: new URLSearchParams({ data: query }) });
    if (!res.ok) throw new Error(`Overpass error (HTTP ${res.status}), try again in a minute`);
    return parseOverpass(await res.json(), origin, category);
  });
}
