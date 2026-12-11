# cafe-finder

[![CI](https://github.com/NoT-Guerra/cafe-finder/actions/workflows/ci.yml/badge.svg)](https://github.com/NoT-Guerra/cafe-finder/actions/workflows/ci.yml)

A small web app that finds **cafés near you** on an interactive map. It runs entirely in the
browser on free, open data: **Leaflet + OpenStreetMap** tiles, **Nominatim** for place search
and the **Overpass API** for café data. No API key, no billing account, no tracking.

**Live:** https://not-guerra.github.io/cafe-finder/

## Features

- Search a city or address, use your **current location**, or right-click / long-press
  anywhere on the map to search there.
- Radius from 500 m to 5 km, drawn on the map.
- Results sorted by **walking distance as the crow flies** (haversine), synchronized between
  list and map: click a result to zoom to it and open its popup.
- Filters from OpenStreetMap tags: **Wi-Fi**, **outdoor seating**, **wheelchair access**.
- Popups with address, opening hours, website and an OSM **directions** link.
- Responsive layout (map on top, list below on phones).
- Requests are cached per query so moving filters never re-hits the free APIs.

## Why OpenStreetMap instead of Google Maps

Google Maps and Places need an API key and a billing account, and keys in a static site are
public. Leaflet + OSM is free and open, and Overpass gives direct access to tags such as
`internet_access` and `outdoor_seating`. The trade-off: data quality depends on local mappers,
so small cafés may be missing or have few tags.

## Run locally

ES modules need to be served over HTTP:

```bash
python -m http.server 8000     # or: npm start
# open http://localhost:8000
```

## Tests

Geometry, query building, response parsing, filtering and URL/HTML sanitization are pure
functions in [`src/geo.js`](src/geo.js), tested with Node's built-in runner:

```bash
npm test
```

## Structure

```
index.html      # layout, Leaflet from unpkg with Subresource Integrity
src/geo.js      # pure logic: haversine, Overpass QL, parsing, filters, sanitizing
src/api.js      # Nominatim + Overpass calls with in-memory cache
src/app.js      # map, markers, list, events
src/style.css
tests/          # node:test
```

## Deploy

GitHub → **Settings → Pages → Deploy from a branch → `main` / root**.

## Credits and usage policies

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL).
Please respect the usage policies of
[Nominatim](https://operations.osmfoundation.org/policies/nominatim/),
[OSM tiles](https://operations.osmfoundation.org/policies/tiles/) and
[Overpass](https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances):
this app makes one request per explicit search and caches results.

## License

[MIT](LICENSE)
