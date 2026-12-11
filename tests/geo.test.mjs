import assert from "node:assert/strict";
import { test } from "node:test";

import {
  applyFilters, buildOverpassQuery, escapeHtml, formatDistance, haversine, parseOverpass, safeUrl,
} from "../src/geo.js";

const CESENA = { lat: 44.1391, lon: 12.2431 };
const BOLOGNA = { lat: 44.4949, lon: 11.3426 };

test("haversine: Cesena-Bologna is about 82 km", () => {
  const d = haversine(CESENA, BOLOGNA);
  assert.ok(Math.abs(d - 82_000) < 2_000, `got ${d}`);
  assert.equal(haversine(CESENA, CESENA), 0);
});

test("formatDistance", () => {
  assert.equal(formatDistance(847), "850 m");
  assert.equal(formatDistance(1430), "1.4 km");
});

test("buildOverpassQuery validates input and includes nodes and ways", () => {
  const q = buildOverpassQuery(CESENA, 1000);
  assert.match(q, /node\["amenity"="cafe"\]\(around:1000,44\.139100,12\.243100\)/);
  assert.match(q, /way\["amenity"="cafe"\]/);
  assert.match(q, /out center tags/);
  assert.throws(() => buildOverpassQuery({ lat: NaN, lon: 1 }, 100));
  assert.throws(() => buildOverpassQuery(CESENA, 50_000));
});

const SAMPLE = {
  elements: [
    { type: "node", id: 1, lat: 44.14, lon: 12.25, tags: { name: "Far", internet_access: "wlan" } },
    { type: "node", id: 2, lat: 44.1392, lon: 12.2432, tags: { name: "Near", outdoor_seating: "yes", "addr:street": "Via Roma", "addr:housenumber": "1", "addr:city": "Cesena" } },
    { type: "way", id: 3, center: { lat: 44.139, lon: 12.244 }, tags: { wheelchair: "yes" } },
    { type: "node", id: 2, lat: 44.1392, lon: 12.2432, tags: { name: "Near" } }, // duplicate
    { type: "relation", id: 4, tags: { name: "No coordinates" } },
  ],
};

test("parseOverpass: dedupes, drops elements without coordinates, sorts by distance", () => {
  const cafes = parseOverpass(SAMPLE, CESENA);
  assert.deepEqual(cafes.map((c) => c.name), ["Near", "Unnamed café", "Far"]);
  assert.equal(cafes[0].address, "Via Roma 1, Cesena");
  assert.ok(cafes[0].outdoor && !cafes[0].wifi);
  assert.equal(cafes[1].id, "way/3");
});

test("applyFilters requires every enabled feature", () => {
  const cafes = parseOverpass(SAMPLE, CESENA);
  assert.deepEqual(applyFilters(cafes, { wifi: true }).map((c) => c.name), ["Far"]);
  assert.equal(applyFilters(cafes, { wifi: false, outdoor: false }).length, 3);
  assert.equal(applyFilters(cafes, { wifi: true, outdoor: true }).length, 0);
});

test("safeUrl and escapeHtml block injection from map data", () => {
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl("www.example.com"), "https://www.example.com/");
  assert.equal(safeUrl("http://bar.it/x"), "http://bar.it/x");
  assert.equal(escapeHtml('<b onclick="x">'), "&lt;b onclick=&quot;x&quot;&gt;");
});
