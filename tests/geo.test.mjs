import assert from "node:assert/strict";
import { test } from "node:test";

import { getCategory } from "../src/categories.js";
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

test("buildOverpassQuery: one nwr selector per rule, validated input", () => {
  const q = buildOverpassQuery(CESENA, 1000, getCategory("cafe"));
  assert.match(q, /nwr\["amenity"="cafe"\]\(around:1000,44\.139100,12\.243100\);/);
  assert.match(q, /out center tags;$/);
  assert.throws(() => buildOverpassQuery({ lat: NaN, lon: 1 }, 100, getCategory("cafe")));
  assert.throws(() => buildOverpassQuery(CESENA, 50_000, getCategory("cafe")));

  const condoms = buildOverpassQuery(CESENA, 500, getCategory("condoms"));
  assert.match(condoms, /nwr\["amenity"="vending_machine"\]\["vending"~"\(\^\|;\) \*condoms \*\(;\|\$\)"\]/);
  assert.match(condoms, /nwr\["amenity"="pharmacy"\]/);

  const water = buildOverpassQuery(CESENA, 500, getCategory("water"));
  assert.match(water, /\["access"!~"\^\(private\|no\|customers\|permit\)\$"\]/);
  assert.equal(water.match(/nwr/g).length, 3);
});

test("unknown category id falls back to the first category", () => {
  assert.equal(getCategory("nope").id, "water");
});

const CAFES = {
  elements: [
    { type: "node", id: 1, lat: 44.14, lon: 12.25, tags: { amenity: "cafe", name: "Far", internet_access: "wlan" } },
    { type: "node", id: 2, lat: 44.1392, lon: 12.2432, tags: { amenity: "cafe", name: "Near", outdoor_seating: "yes", "addr:street": "Via Roma", "addr:housenumber": "1", "addr:city": "Cesena" } },
    { type: "way", id: 3, center: { lat: 44.139, lon: 12.244 }, tags: { amenity: "cafe", wheelchair: "yes" } },
    { type: "node", id: 2, lat: 44.1392, lon: 12.2432, tags: { amenity: "cafe", name: "Near" } }, // duplicate
    { type: "relation", id: 4, tags: { amenity: "cafe", name: "No coordinates" } },
  ],
};

test("parseOverpass: dedupes, drops elements without coordinates, sorts by distance", () => {
  const places = parseOverpass(CAFES, CESENA, getCategory("cafe"));
  assert.deepEqual(places.map((p) => p.name), ["Near", "Café", "Far"]);
  assert.equal(places[0].address, "Via Roma 1, Cesena");
  assert.equal(places[1].id, "way/3");
});

test("applyFilters requires every enabled filter of the category", () => {
  const cafe = getCategory("cafe");
  const places = parseOverpass(CAFES, CESENA, cafe);
  assert.deepEqual(applyFilters(places, cafe, new Set(["wifi"])).map((p) => p.name), ["Far"]);
  assert.equal(applyFilters(places, cafe, new Set()).length, 3);
  assert.equal(applyFilters(places, cafe, new Set(["wifi", "outdoor"])).length, 0);
});

const NEAR = { lat: 44.1392, lon: 12.2432 };
const node = (id, tags, at = NEAR) => ({ type: "node", id, ...at, tags });

test("vending lists: one item of a semicolon list matches, substrings do not", () => {
  const cat = getCategory("condoms");
  const places = parseOverpass({
    elements: [
      node(1, { amenity: "vending_machine", vending: "drinks; condoms" }),
      node(2, { amenity: "vending_machine", vending: "condoms_xl" }),
      node(3, { amenity: "vending_machine", vending: "sweets" }),
      node(4, { amenity: "pharmacy", name: "Farmacia" }),
    ],
  }, CESENA, cat);
  assert.deepEqual(places.map((p) => p.id), ["node/1", "node/4"]);
  assert.equal(places[0].match, "direct");
  assert.equal(places[1].match, "likely");
  assert.deepEqual(applyFilters(places, cat, new Set(), { directOnly: true }).map((p) => p.id), ["node/1"]);
});

test("a tobacconist is a likely match for top-ups; a top-up machine is direct", () => {
  const cat = getCategory("topup");
  const [machine, shop] = parseOverpass({
    elements: [
      node(1, { amenity: "vending_machine", vending: "telephone_vouchers" }),
      node(2, { shop: "tobacco", name: "Tabacchi 12" }, { lat: 44.15, lon: 12.25 }),
    ],
  }, CESENA, cat);
  assert.equal(machine.match, "direct");
  assert.equal(machine.name, "Top-up vending machine");
  assert.equal(shop.match, "likely");
  assert.equal(shop.name, "Tabacchi 12");
});

test("private toilets and private fountains are excluded", () => {
  const toilets = parseOverpass({
    elements: [
      node(1, { amenity: "toilets", fee: "no", wheelchair: "yes" }),
      node(2, { amenity: "toilets", access: "customers" }),
      node(3, { amenity: "toilets", access: "private" }),
    ],
  }, CESENA, getCategory("toilets"));
  assert.deepEqual(toilets.map((p) => p.id), ["node/1"]);
  assert.ok(toilets[0].details.includes("Free"));

  const water = parseOverpass({
    elements: [
      node(1, { man_made: "water_tap", drinking_water: "yes", bottle: "yes" }),
      node(2, { man_made: "water_tap" }), // potability unknown: not shown
      node(3, { amenity: "fountain" }), // decorative
      node(4, { amenity: "drinking_water", access: "private" }),
    ],
  }, CESENA, getCategory("water"));
  assert.deepEqual(water.map((p) => p.id), ["node/1"]);
  assert.equal(applyFilters(water, getCategory("water"), new Set(["bottle"])).length, 1);
});

test("describe: readable vending items, payments and survey date", () => {
  const [p] = parseOverpass({
    elements: [node(1, {
      amenity: "vending_machine", vending: "telephone_vouchers;SIM_cards", "payment:coins": "yes",
      "payment:credit_cards": "yes", check_date: "2025-06-01",
    })],
  }, CESENA, getCategory("vending"));
  assert.deepEqual(p.details, [
    "Sells: phone top-ups, SIM cards",
    "Pay with: coins, credit cards",
    "Last checked on the ground: 2025-06-01",
  ]);
});

test("safeUrl and escapeHtml block injection from map data", () => {
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl("www.example.com"), "https://www.example.com/");
  assert.equal(safeUrl("http://bar.it/x"), "http://bar.it/x");
  assert.equal(escapeHtml('<b onclick="x">'), "&lt;b onclick=&quot;x&quot;&gt;");
});

test("compass gives the 8-point direction", async () => {
  const { compass } = await import("../src/geo.js");
  assert.equal(compass(CESENA, BOLOGNA), "NW");
  assert.equal(compass(CESENA, { lat: 44.2, lon: 12.2431 }), "N");
  assert.equal(compass(CESENA, { lat: 44.1391, lon: 12.3 }), "E");
});

test("every category has a noun and at least one direct rule", async () => {
  const { CATEGORIES } = await import("../src/categories.js");
  for (const c of CATEGORIES) {
    assert.equal(c.noun.length, 2, c.id);
    assert.ok(c.rules.some((r) => r.match === "direct"), c.id);
  }
});

test("parking meters are not listed as vending machines; bars are likely cafés", () => {
  const vending = parseOverpass({
    elements: [
      node(1, { amenity: "vending_machine", vending: "parking_tickets" }),
      node(2, { amenity: "vending_machine", vending: "drinks;sweets" }),
      node(3, { amenity: "vending_machine" }),
    ],
  }, CESENA, getCategory("vending"));
  assert.deepEqual(vending.map((p) => p.id), ["node/2", "node/3"]);

  const [bar] = parseOverpass({ elements: [node(1, { amenity: "bar", name: "Bar Roma" })] }, CESENA, getCategory("cafe"));
  assert.equal(bar.match, "likely");
});
