// How well does OpenStreetMap actually cover each category?
// Counts, for a few reference areas, how many objects every rule in src/categories.js
// matches, and how many of them carry opening hours or a ground-survey date.
// Run with `npm run coverage` (Node 22+, network). One Overpass request per area.

import { CATEGORIES, ruleToQL } from "../src/categories.js";

const OVERPASS = process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter";

// Area selectors: a whole country and a few Italian municipalities, plus Germany as a
// heavily mapped comparison.
const AREAS = [
  { name: "Cesena", ql: 'area["name"="Cesena"]["admin_level"="8"]["boundary"="administrative"]' },
  { name: "Bologna", ql: 'area["name"="Bologna"]["admin_level"="8"]["boundary"="administrative"]' },
  { name: "Milano", ql: 'area["name"="Milano"]["admin_level"="8"]["boundary"="administrative"]' },
  { name: "Italy", ql: 'area["ISO3166-1"="IT"]["admin_level"="2"]' },
  { name: "Germany", ql: 'area["ISO3166-1"="DE"]["admin_level"="2"]' },
];

const RULES = CATEGORIES.flatMap((c) => c.rules.map((r) => ({ category: c, rule: r })));

function areaQuery(area) {
  const parts = RULES.map(({ rule }, i) => `nwr${ruleToQL(rule)}(area.a)->.r${i};.r${i} out count;`
    + `nwr.r${i}["opening_hours"];out count;`
    + `(nwr.r${i}["check_date"];nwr.r${i}["survey:date"];);out count;`);
  return `[out:json][timeout:300];${area.ql}->.a;${parts.join("")}`;
}

async function countArea(area) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(OVERPASS, {
      method: "POST",
      body: new URLSearchParams({ data: areaQuery(area) }),
      headers: { "User-Agent": "pitstop-coverage-script" },
    });
    if (res.ok) {
      const counts = (await res.json()).elements.map((e) => Number(e.tags.total));
      return RULES.map((_, i) => counts.slice(i * 3, i * 3 + 3));
    }
    const body = (await res.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 400);
    if (attempt === 3) throw new Error(`${area.name}: HTTP ${res.status} ${body}`);
    console.error(`${area.name}: HTTP ${res.status}, retrying. ${body}`);
    await new Promise((r) => setTimeout(r, 30_000 * attempt));
  }
}

const pct = (part, total) => (total ? `${Math.round((100 * part) / total)}%` : "–");

const results = [];
for (const area of AREAS) {
  console.error(`Counting ${area.name}…`);
  try {
    results.push(await countArea(area));
  } catch (err) {
    // Keep going: one overloaded area should not hide the others.
    console.log(`::warning title=OSM coverage::${err.message}`);
    results.push(RULES.map(() => null));
  }
}

const lines = [
  `Coverage on ${new Date().toISOString().slice(0, 10)} (${OVERPASS}). Cells: objects (with opening_hours / with check_date).`,
  "",
  `| Category | Rule | Match | ${AREAS.map((a) => a.name).join(" | ")} |`,
  `|---|---|---|${AREAS.map(() => "---:").join("|")}|`,
  ...RULES.map(({ category, rule }, i) => {
    const cells = results.map((r) => {
      if (!r[i]) return "n/a";
      const [n, hours, checked] = r[i];
      return n ? `${n} (${pct(hours, n)} / ${pct(checked, n)})` : "0";
    });
    return `| ${category.emoji} ${category.label} | ${rule.label} | ${rule.match} | ${cells.join(" | ")} |`;
  }),
];
const table = lines.join("\n");
console.log(table);

if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import("node:fs");
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${table}\n`);
  // Also expose it as an annotation, which the REST API can read without log access.
  console.log(`::notice title=OSM coverage::${table.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")}`);
}
