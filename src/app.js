// UI wiring: Leaflet map, category picker, search form, filters and the result list.
/* global L */

import { findPlaces, geocode } from "./api.js";
import { CATEGORIES, getCategory } from "./categories.js";
import { applyFilters, escapeHtml, formatDistance, safeUrl } from "./geo.js";

const plural = (n, [one, many]) => `${n} ${n === 1 ? one : many}`;

const DEFAULT_VIEW = { lat: 44.1391, lon: 12.2431 }; // Cesena
const ACCENT = "#c8102e";

const els = {
  form: document.getElementById("search-form"),
  place: document.getElementById("place"),
  locate: document.getElementById("locate"),
  categories: document.getElementById("categories"),
  radius: document.getElementById("radius"),
  filters: document.getElementById("filters"),
  directOnly: document.getElementById("direct-only"),
  directOnlyWrap: document.getElementById("direct-only-wrap"),
  status: document.getElementById("status"),
  results: document.getElementById("results"),
};

const map = L.map("map").setView([DEFAULT_VIEW.lat, DEFAULT_VIEW.lon], 14);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);
const markers = L.layerGroup().addTo(map);
let originMarker = null;
let radiusCircle = null;
const state = {
  origin: null,
  category: getCategory(new URLSearchParams(location.hash.slice(1)).get("cat")),
  places: [],
  enabled: new Set(),
};

function setStatus(html, isError = false) {
  els.status.innerHTML = html;
  els.status.classList.toggle("error", isError);
}

function osmEditLink(lat, lon) {
  return `https://www.openstreetmap.org/edit#map=19/${lat.toFixed(5)}/${lon.toFixed(5)}`;
}

function popupHtml(p) {
  const link = safeUrl(p.website);
  const { origin } = state;
  return `<strong>${escapeHtml(p.name)}</strong><br>
    ${p.named || p.match === "likely" ? `<span class="badge ${p.match}">${p.match === "likely" ? "Likely: " : ""}${escapeHtml(p.matchLabel)}</span><br>` : ""}
    ${p.details.map((d) => `${escapeHtml(d)}<br>`).join("")}
    ${p.address ? `${escapeHtml(p.address)}<br>` : ""}
    ${p.openingHours ? `🕒 ${escapeHtml(p.openingHours)}<br>` : ""}
    ${link ? `<a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">Website</a> · ` : ""}
    <a href="https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=${origin.lat},${origin.lon};${p.lat},${p.lon}" target="_blank" rel="noopener">Walking directions</a> ·
    <a href="https://www.openstreetmap.org/${escapeHtml(p.id)}" target="_blank" rel="noopener">Wrong? Fix on OSM</a>`;
}

function icon(p) {
  return L.divIcon({
    className: `pin ${p.match}`,
    html: `<span>${state.category.emoji}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -14],
  });
}

function renderCategoryControls() {
  const cat = state.category;
  for (const btn of els.categories.querySelectorAll("button")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.id === cat.id));
  }
  els.filters.innerHTML = "";
  for (const f of cat.filters) {
    const label = document.createElement("label");
    label.innerHTML = `<input type="checkbox" value="${escapeHtml(f.id)}"> ${escapeHtml(f.label)}`;
    label.querySelector("input").addEventListener("change", (e) => {
      if (e.target.checked) state.enabled.add(f.id);
      else state.enabled.delete(f.id);
      render();
    });
    els.filters.appendChild(label);
  }
  els.directOnlyWrap.hidden = !cat.rules.some((r) => r.match === "likely");
}

/** Second line of a result: why it matched (if not obvious), address, first detail. */
function meta(p) {
  const parts = [];
  if (p.match === "likely") parts.push(`Likely · ${p.matchLabel}`);
  else if (p.named) parts.push(p.matchLabel);
  if (p.address) parts.push(p.address);
  if (p.details[0]) parts.push(p.details[0]);
  return parts.join(" · ") || "No name or address on the map";
}

function render() {
  const cat = state.category;
  const visible = applyFilters(state.places, cat, state.enabled, { directOnly: els.directOnly.checked });
  markers.clearLayers();
  els.results.innerHTML = "";
  for (const p of visible) {
    const marker = L.marker([p.lat, p.lon], { title: p.name, icon: icon(p) }).bindPopup(popupHtml(p));
    markers.addLayer(marker);
    const li = document.createElement("li");
    li.className = p.match;
    li.innerHTML = `<button type="button">
        <span class="name">${escapeHtml(p.name)}</span>
        <span class="dist">${formatDistance(p.distance)} ${p.direction}</span>
        <span class="meta">${escapeHtml(meta(p))}</span>
      </button>`;
    li.querySelector("button").addEventListener("click", () => {
      map.setView([p.lat, p.lon], 18);
      marker.openPopup();
    });
    els.results.appendChild(li);
  }
  if (!state.origin) return;
  const hidden = state.places.length - visible.length;
  const direct = visible.filter((p) => p.match === "direct").length;
  const likely = visible.length - direct;
  let text = `${plural(direct, cat.noun)} mapped nearby`;
  if (likely) text += `, plus ${plural(likely, ["likely place", "likely places"])}`;
  if (hidden) text += ` (${hidden} hidden by filters)`;
  text += ".";
  if (!direct) {
    text += ` OpenStreetMap may simply not have it here yet: if you know one,
      <a href="${osmEditLink(state.origin.lat, state.origin.lon)}" target="_blank" rel="noopener">add it on OSM</a>.`;
  }
  setStatus(text);
}

async function search() {
  const { origin, category } = state;
  if (!origin) return;
  const radius = Number(els.radius.value);
  setStatus(`Looking for ${category.noun[1]}…`);
  originMarker?.remove();
  radiusCircle?.remove();
  originMarker = L.circleMarker([origin.lat, origin.lon], { radius: 7, color: ACCENT, fillOpacity: 1 }).addTo(map);
  radiusCircle = L.circle([origin.lat, origin.lon], { radius, color: ACCENT, weight: 1, fillOpacity: 0.04 }).addTo(map);
  map.fitBounds(radiusCircle.getBounds());
  try {
    const places = await findPlaces(origin, radius, category);
    if (state.category !== category || state.origin !== origin) return; // a newer search won
    state.places = places;
    render();
  } catch (err) {
    state.places = [];
    render();
    setStatus(escapeHtml(err.message), true);
  }
}

function searchAround(origin) {
  state.origin = origin;
  return search();
}

function selectCategory(id) {
  state.category = getCategory(id);
  state.enabled.clear();
  state.places = [];
  history.replaceState(null, "", `#cat=${state.category.id}`);
  renderCategoryControls();
  render();
  search();
}

for (const cat of CATEGORIES) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.dataset.id = cat.id;
  btn.innerHTML = `<span aria-hidden="true">${cat.emoji}</span> ${escapeHtml(cat.label)}`;
  btn.addEventListener("click", () => selectCategory(cat.id));
  els.categories.appendChild(btn);
}
renderCategoryControls();

els.form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = els.place.value.trim();
  if (!text) return;
  setStatus("Looking up the place…");
  try {
    const b = map.getBounds().pad(1); // prefer places near what is on screen
    const place = await geocode(text, [b.getWest(), b.getNorth(), b.getEast(), b.getSouth()]);
    els.place.value = place.label.split(",").slice(0, 3).join(",").trim(); // show what was understood
    await searchAround(place);
  } catch (err) {
    setStatus(escapeHtml(err.message), true);
  }
});

els.locate.addEventListener("click", () => {
  if (!navigator.geolocation) return setStatus("Geolocation is not available in this browser.", true);
  setStatus("Getting your location…");
  navigator.geolocation.getCurrentPosition(
    (pos) => searchAround({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
    () => setStatus("Location permission denied: search a place instead.", true),
    { enableHighAccuracy: true, timeout: 10_000 },
  );
});

els.radius.addEventListener("change", search);
els.directOnly.addEventListener("change", render);
map.on("contextmenu", (e) => searchAround({ lat: e.latlng.lat, lon: e.latlng.lng })); // right click / long press
