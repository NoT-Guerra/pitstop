# PitStop

[![CI](https://github.com/NoT-Guerra/pitstop/actions/workflows/ci.yml/badge.svg)](https://github.com/NoT-Guerra/pitstop/actions/workflows/ci.yml)

**Find the small stops that big map apps skip**: drinking fountains, public toilets, places
to top up a phone's SIM credit, cigarette and condom vending machines, any vending
machine, and cafés. Pick what you need, search a place or use your location, and PitStop
lists what OpenStreetMap knows within walking range.

It runs entirely in the browser on open data: **Leaflet + OpenStreetMap** tiles,
**Nominatim** for place search and the **Overpass API** for the objects. No API key, no
account, no tracking.

**Live:** https://not-guerra.github.io/pitstop/

## Screenshots

Live OpenStreetMap data around the centre of Cesena (rendered by
[`scripts/screenshots.mjs`](scripts/screenshots.mjs)).

| Drinking water | Public toilets |
|---|---|
| ![Drinking fountains within 500 m](docs/screenshots/water.png) | ![Public toilets within 500 m](docs/screenshots/toilets.png) |
| **Condom machine: no machine mapped, pharmacies as likely matches** | **Phone top-up on a phone: nothing mapped nearby** |
| ![Pharmacies shown as likely matches](docs/screenshots/condoms.png) | <img src="docs/screenshots/topup-mobile.png" alt="Mobile layout, empty result with a link to add the place on OSM" width="300"> |

The last two show the app being honest about the data: when OSM has no direct match it says
so, falls back to clearly labelled proxies, and links to the OSM editor.

## Why this and not Google Maps

General map apps are built around **businesses**: they rank restaurants, shops and cafés,
which have owners who keep their listing up to date. The things you need on foot when you
are in a hurry are mostly **street furniture**: a fountain, a toilet block in a park, the
vending machine outside a tobacconist. They have no owner who adds them to Google, so they
are missing or buried. OpenStreetMap is the opposite: volunteers map exactly this kind of
object (`amenity=drinking_water`, `amenity=toilets`, `vending=condoms`...) with structured
tags such as `fee`, `bottle`, `changing_table` or `payment:coins`.

PitStop is therefore deliberately narrow: one category at a time, short radii (250 m to
2 km), straight-to-the-point details, and an honest label when a result is only a guess.
The café search this project started from is kept as one category among seven.

## Features

- **Category picker**: drinking water, public toilets, phone top-up (SIM credit),
  cigarette machine, condom machine, any vending machine, café. The choice is kept in the
  URL (`#cat=toilets`), so a search can be bookmarked or shared.
- **Direct vs likely matches.** A *direct* match is the thing itself (a condom vending
  machine). A *likely* match is a documented proxy (a pharmacy sells condoms) shown with a
  dimmed, dashed marker; "Direct matches only" hides them.
- **Per-category filters** from OSM tags: free / wheelchair / changing table / open 24/7
  for toilets, bottle refill / not seasonal for water, drinks / snacks / coffee / transport tickets
  for vending machines, Wi-Fi / outdoor seating / wheelchair for cafés.
- **Popups that answer "is it worth walking there?"**: what a machine sells, how to pay,
  fee, opening hours, and *when it was last checked on the ground* (`check_date`).
- Results sorted by **straight-line distance** (haversine, as the crow flies). The real
  walking route can be longer: every popup has an OSM **walking directions** link.
- **"Wrong? Fix on OSM"** link on every result, and an "add it on OSM" link when nothing is
  mapped nearby: the app's weak point is data coverage, so it points users at the fix.
- Search a city, address or postcode, use your current location, or right-click / long-press
  the map. Searches prefer places near the visible map: a bare postcode is ambiguous across
  countries (`47822` is Santarcangelo di Romagna, but also a village in Ukraine, which
  Nominatim ranks first), and the search box shows the place that was understood.
- Responsive layout; requests are cached per query so filters never re-hit the free APIs.

## Mapping things to OSM tags

Every category is a list of rules in [`src/categories.js`](src/categories.js). A rule is a
set of tag conditions that is compiled **both** into an Overpass QL selector (to fetch
candidates) and into a JS predicate (to decide which rule matched and label the result),
so the two cannot drift apart. The rules come from the OSM wiki pages for
[`amenity=vending_machine`](https://wiki.openstreetmap.org/wiki/Tag:amenity%3Dvending_machine),
[`vending=*`](https://wiki.openstreetmap.org/wiki/Template:Map_Features:vending),
[`amenity=drinking_water`](https://wiki.openstreetmap.org/wiki/Tag:amenity%3Ddrinking_water)
and [`amenity=toilets`](https://wiki.openstreetmap.org/wiki/Tag:amenity%3Dtoilets).

| Category | Direct match | Likely match (proxy) |
|---|---|---|
| 🚰 Drinking water | `amenity=drinking_water`; `man_made=water_tap` + `drinking_water=yes`; `amenity=fountain` + `drinking_water=yes` | – |
| 🚻 Public toilets | `amenity=toilets` | – |
| 📱 Phone top-up | vending machine with `vending` ∋ `telephone_vouchers` or `SIM_cards` | `shop=tobacco`, `shop=mobile_phone` |
| 🚬 Cigarette machine | vending machine with `vending` ∋ `cigarettes` | `shop=tobacco` |
| 🛡️ Condom machine | vending machine with `vending` ∋ `condoms` | `amenity=pharmacy` |
| 🥤 Any vending machine | `amenity=vending_machine`, except parking meters | – |
| ☕ Café | `amenity=cafe` | `amenity=bar` |

Decisions worth explaining:

- **`vending` is a list, not a value.** One machine can sell `drinks;sweets;condoms`.
  Matching `vending=condoms` exactly would miss it; a plain substring match would also hit
  invented values like `condoms_xl`. The rule matches one item of the semicolon list
  (`(^|;) *condoms *(;|$)` in Overpass, `split(";")` in JS), and a test covers both cases.
- **Public only.** Toilets, fountains and generic vending machines with
  `access=private|no|customers|permit` are dropped: a toilet for customers of a bar is not
  a pit stop. Objects without an `access` tag are kept, because most public ones have none.
- **Potable water only.** A `man_made=water_tap` or `amenity=fountain` is shown only with
  `drinking_water=yes`: many taps (cemeteries, gardens) and most ornamental fountains are not
  drinkable, and the wiki says to tag them `drinking_water=no`. Untagged ones are left out
  rather than risk sending someone to non-potable water.
- **Why tobacconists for top-ups and cigarettes.** In Italy phone top-ups are sold mostly at
  *tabaccherie*, newsagents and betting shops rather than by machines, and cigarette vending
  machines are legally tied to tobacconists and usually stand right by their door. Mappers
  rarely add the machine as a separate node, so without the proxy the Italian results would
  be almost empty. Newsagents and betting shops are *not* included: far fewer of them sell
  top-ups, and too many false positives would make the "likely" label meaningless.
- **Why pharmacies for condoms.** They always sell them, but only during opening hours,
  which the popup shows; the machine (often outside the pharmacy itself) is the 24h option.
- **No "phone charging" category.** It was in a first draft, because the Italian *ricarica*
  means both phone credit and battery charging. The use case is credit top-ups, and OSM barely
  maps charging points anyway (`amenity=device_charging_station`: 0 in Cesena and Bologna, 9 in
  Rome), so it was dropped rather than kept as an almost always empty category.

## OSM coverage: what to expect

The app can only be as good as the map. [`scripts/coverage.mjs`](scripts/coverage.mjs)
counts, for every rule above, how many objects OSM has in a few reference areas and how many
carry `opening_hours` or a ground-survey date (`check_date` / `survey:date`). It runs in the
[OSM coverage workflow](.github/workflows/coverage.yml) whenever the rules change, or with
`npm run coverage`.

Snapshot of 12 December 2026 (public Overpass instance). Each cell: number of objects,
then the share with `opening_hours` / with a ground-survey date. München is a comparison from
a country with a very active mapping community.

| Category | Rule | Match | Cesena | Bologna | Milano | Roma | München |
|---|---|---|---:|---:|---:|---:|---:|
| 🚰 Drinking water | Drinking fountain | direct | 89 (0% / 11%) | 128 (10% / 14%) | 776 (1% / 10%) | 2205 (1% / 16%) | 115 (10% / 14%) |
| 🚰 Drinking water | Tap with drinking water | direct | 0 | 2 | 6 | 11 | 49 |
| 🚰 Drinking water | Fountain with drinking water | direct | 0 | 0 | 5 | 31 | 27 |
| 🚻 Public toilets | Public toilets | direct | 4 (0% / 25%) | 76 (18% / 25%) | 323 (6% / 15%) | 235 (3% / 11%) | 350 (33% / 23%) |
| 📱 Phone top-up | Top-up vending machine | direct | 0 | 0 | 1 | 0 | 0 |
| 📱 Phone top-up | SIM card vending machine | direct | 0 | 0 | 0 | 0 | 0 |
| 📱 / 🚬 | Tobacconist | likely | 1 | 88 (11% / 24%) | 155 (10% / 19%) | 285 (7% / 7%) | 35 (80% / 46%) |
| 📱 Phone top-up | Mobile phone shop | likely | 0 | 9 | 72 | 68 | 101 |
| 🚬 Cigarette machine | Cigarette vending machine | direct | 1 | 24 (4% / 33%) | 95 (1% / 12%) | 29 (0% / 17%) | 795 (1% / 70%) |
| 🛡️ Condom machine | Condom vending machine | direct | 0 | 17 (0% / 41%) | 39 (3% / 44%) | 17 (0% / 24%) | 10 (0% / 50%) |
| 🛡️ Condom machine | Pharmacy | likely | 13 (8% / 8%) | 142 (37% / 26%) | 451 (33% / 25%) | 604 (22% / 7%) | 306 (98% / 43%) |
| 🥤 Any vending machine | Vending machine (incl. parking meters) | direct | 7 | 144 (3% / 27%) | 1001 (0% / 40%) | 486 (0% / 23%) | 5521 (3% / 70%) |
| ☕ Café | Café | direct | 18 (17% / 22%) | 382 (24% / 29%) | 1834 (14% / 22%) | 2223 (14% / 7%) | 847 (81% / 37%) |

Tagging the rules do **not** match, counted to see what they miss:

| Probe | Cesena | Bologna | Milano | Roma | München |
|---|---:|---:|---:|---:|---:|
| `amenity=bar` | 29 | 334 | 617 | 463 | 311 |
| `man_made=water_tap` with unknown potability | 8 | 51 | 150 | 84 | 50 |
| Toilets with `access=private/customers/...` | 0 | 1 | 22 | 55 | 113 |
| Vending machine with no `vending=*` | 0 | 7 | 24 | 12 | 21 |
| Other shop with `tobacco=yes` | 0 | 1 | 4 | 0 | 19 |
| `shop=newsagent;tobacco` style lists | 0 | 0 | 0 | 0 | 0 |

What the numbers say:

- **Drinking water is where OSM beats everything else.** Rome's 2,205 drinking fountains
  are mostly its *nasoni*, Milan's 776 mostly its *vedovelle*: Italian cities are mapped almost fountain by
  fountain. This is the strongest category and the default one.
- **Top-up machines barely exist in OSM** (one in Milan, none elsewhere). Without the
  tobacconist proxy the category would be empty, which confirms the decision above. The
  proxy is only as good as the tobacconist coverage, though: Cesena has a single
  `shop=tobacco` mapped, far fewer than really exist. That is a mapping gap, not a feature of
  the city, and it is exactly what the "add it on OSM" link is for.
- **Germany vs Italy, cigarette machines: 795 vs 95.** Germany has many free-standing
  machines on the street and a mapping culture that records them; in Italy the machines sit
  next to tobacconists and are rarely mapped separately. Same for vending machines in general
  (5,521 in München vs 1,001 in Milan).
- **Condom machines are rare everywhere** (10 to 39 per city), so pharmacies as a "likely"
  fallback are essential, and the opening hours matter: 98% of Munich pharmacies have them,
  only 8% in Cesena.
- **Opening hours are almost never mapped on vending machines and fountains** (0 to 3%),
  so the app cannot say "open now" for them; it shows `seasonal` and the survey date instead.
  Survey dates (`check_date`) are on 10 to 40% of objects in Italy: worth showing, because
  a 2015 machine may well be gone.
- **The probes changed two rules.** 29 bars vs 18 cafés in Cesena, 334 vs 382 in Bologna:
  in Italy you get an espresso at the *bar*, so `amenity=bar` was added to the café category
  as a likely match. And the vending machines around Cesena's centre turned out to be almost
  all parking meters (`vending=parking_tickets`), now excluded from "Any vending machine".
  Taps with unknown potability (150 in Milan) stay excluded on purpose.

## Run locally

ES modules need to be served over HTTP:

```bash
python -m http.server 8000     # or: npm start
# open http://localhost:8000/#cat=water
```

## Tests

Geometry, query building, tag matching, parsing, filtering and URL/HTML sanitization are
pure functions in [`src/geo.js`](src/geo.js) and [`src/categories.js`](src/categories.js),
tested with Node's built-in runner:

```bash
npm test
```

## Structure

```
index.html            # layout, Leaflet from unpkg with Subresource Integrity
src/categories.js     # what can be searched: OSM tag rules, filters, popup details
src/geo.js            # pure logic: haversine, Overpass QL, parsing, filtering, sanitizing
src/api.js            # Nominatim + Overpass calls with in-memory cache
src/app.js            # map, category picker, markers, list, events
src/style.css
scripts/coverage.mjs  # measures OSM coverage of every rule (npm run coverage)
scripts/screenshots.mjs  # renders screenshots with live data (Playwright, Screenshots workflow)
tests/                # node:test
```

## Security and privacy

It is a static site with no backend, no accounts and no stored data, so the realistic risks
are in the browser and in the build pipeline:

- **Untrusted map data.** Names, addresses, opening hours and websites come from
  OpenStreetMap, which anyone can edit. Everything is HTML-escaped before it reaches the DOM or a
  Leaflet popup, and only `http(s)` links are rendered (no `javascript:` URLs). Leaflet's
  `bindPopup` renders raw HTML by design
  ([CVE-2025-69993](https://nvd.nist.gov/vuln/detail/CVE-2025-69993)), which is why the escaping
  happens before it.
- **Content-Security-Policy** (meta tag in `index.html`): scripts only from this site and the
  SRI-pinned Leaflet on unpkg, network calls only to Nominatim and Overpass, images only from OSM
  tiles. The Screenshots workflow fails if the page triggers a CSP violation.
- **Location.** The 📍 button asks the browser for permission; the position is sent only to
  Overpass (to search around it) and never stored. Typed searches go to Nominatim.
- **CI.** Workflows run with a read-only token, actions are pinned to commit SHAs and there are
  no secrets.

## Deploy

GitHub → **Settings → Pages → Deploy from a branch → `main` / root**.

## Credits and usage policies

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL).
Please respect the usage policies of
[Nominatim](https://operations.osmfoundation.org/policies/nominatim/),
[OSM tiles](https://operations.osmfoundation.org/policies/tiles/) and
[Overpass](https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances):
the app makes one request per explicit search and caches results.

## License

[MIT](LICENSE)
