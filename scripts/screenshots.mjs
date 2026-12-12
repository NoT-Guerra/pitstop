// Takes README screenshots of the running app with live OSM data.
// Usage: npx playwright install chromium && node scripts/screenshots.mjs [baseUrl] [outDir]
// The page must be served (e.g. `python -m http.server 8000`). Geolocation is faked to
// central Cesena, so the 📍 button triggers a real Overpass search there.

import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "http://localhost:8000/";
const OUT = process.argv[3] ?? "screenshots";
const WHERE = { latitude: 44.1376, longitude: 12.2425 }; // Piazza del Popolo, Cesena

const SHOTS = [
  { file: "water.png", cat: "water", viewport: { width: 1280, height: 800 } },
  { file: "toilets.png", cat: "toilets", viewport: { width: 1280, height: 800 } },
  { file: "condoms.png", cat: "condoms", viewport: { width: 1280, height: 800 }, radius: "1000" },
  { file: "vending.png", cat: "vending", viewport: { width: 1280, height: 800 }, radius: "1000" },
  { file: "topup-mobile.png", cat: "topup", viewport: { width: 390, height: 844 }, isMobile: true },
];

mkdirSync(OUT, { recursive: true });
const cspViolations = [];
const browser = await chromium.launch();
for (const shot of SHOTS) {
  const context = await browser.newContext({
    viewport: shot.viewport, isMobile: shot.isMobile ?? false, deviceScaleFactor: 2,
    geolocation: WHERE, permissions: ["geolocation"],
  });
  const page = await context.newPage();
  // The page must work within its own Content-Security-Policy: collect any violation.
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (e) =>
      window.__cspViolations.push(`${e.violatedDirective} blocked ${e.blockedURI || "inline"}`));
  });
  await page.goto(`${BASE}#cat=${shot.cat}`);
  if (shot.radius) await page.selectOption("#radius", shot.radius);
  for (let attempt = 1; attempt <= 3; attempt++) {
    await page.click("#locate");
    await page.waitForFunction(() => /mapped nearby|error|failed|denied/i.test(document.getElementById("status").textContent), null, { timeout: 60_000 });
    if (!(await page.locator("#status.error").count())) break;
    await page.waitForTimeout(20_000 * attempt);
  }
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500); // let tiles fade in
  const first = page.locator("#results li button").first();
  if (await first.count()) {
    await first.click();
    await page.waitForTimeout(1500);
  }
  await page.screenshot({ path: `${OUT}/${shot.file}` });
  console.log(`${shot.file}: ${await page.locator("#status").textContent()}`);
  cspViolations.push(...(await page.evaluate(() => window.__cspViolations)).map((v) => `${shot.file}: ${v}`));
  await context.close();
}
await browser.close();
if (cspViolations.length) {
  console.error(`Content-Security-Policy violations:\n${[...new Set(cspViolations)].join("\n")}`);
  process.exit(1);
}
