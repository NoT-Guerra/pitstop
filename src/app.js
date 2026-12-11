// UI wiring: Leaflet map, search form, filters and the result list.
/* global L */

import { findCafes, geocode } from "./api.js";
import { applyFilters, escapeHtml, formatDistance, safeUrl } from "./geo.js";

const DEFAULT_VIEW = { lat: 44.1391, lon: 12.2431 }; // Cesena

const els = {
  form: document.getElementById("search-form"),
  place: document.getElementById("place"),
  locate: document.getElementById("locate"),
  radius: document.getElementById("radius"),
  status: document.getElementById("status"),
  results: document.getElementById("results"),
  filters: {
    wifi: document.getElementById("f-wifi"),
    outdoor: document.getElementById("f-outdoor"),
    wheelchair: document.getElementById("f-wheelchair"),
  },
};

const map = L.map("map").setView([DEFAULT_VIEW.lat, DEFAULT_VIEW.lon], 14);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);
const markers = L.layerGroup().addTo(map);
let originMarker = null;
let radiusCircle = null;
let state = { origin: null, cafes: [] };

function setStatus(text, isError = false) {
  els.status.textContent = text;
  els.status.classList.toggle("error", isError);
}

function popupHtml(c) {
  const link = safeUrl(c.website);
  return `<strong>${escapeHtml(c.name)}</strong><br>
    ${c.address ? `${escapeHtml(c.address)}<br>` : ""}
    ${c.openingHours ? `🕒 ${escapeHtml(c.openingHours)}<br>` : ""}
    ${link ? `<a href="${escapeHtml(link)}" target="_blank" rel="noopener">Website</a> · ` : ""}
    <a href="https://www.openstreetmap.org/directions?route=${state.origin.lat},${state.origin.lon};${c.lat},${c.lon}" target="_blank" rel="noopener">Directions</a>`;
}

function render() {
  const filters = Object.fromEntries(Object.entries(els.filters).map(([k, el]) => [k, el.checked]));
  const visible = applyFilters(state.cafes, filters);
  markers.clearLayers();
  els.results.innerHTML = "";
  for (const c of visible) {
    const marker = L.marker([c.lat, c.lon], { title: c.name }).bindPopup(popupHtml(c));
    markers.addLayer(marker);
    const li = document.createElement("li");
    li.innerHTML = `<button type="button">
        <span class="name">${escapeHtml(c.name)}</span>
        <span class="dist">${formatDistance(c.distance)}</span>
        <span class="meta">${[c.wifi && "📶", c.outdoor && "🌳", c.wheelchair && "♿"].filter(Boolean).join(" ")}
          ${escapeHtml(c.address)}</span>
      </button>`;
    li.querySelector("button").addEventListener("click", () => {
      map.setView([c.lat, c.lon], 17);
      marker.openPopup();
    });
    els.results.appendChild(li);
  }
  const hidden = state.cafes.length - visible.length;
  setStatus(`${visible.length} café${visible.length === 1 ? "" : "s"} found${hidden ? ` (${hidden} hidden by filters)` : ""}.`);
}

async function searchAround(origin) {
  const radius = Number(els.radius.value);
  state.origin = origin;
  setStatus("Searching cafés…");
  originMarker?.remove();
  radiusCircle?.remove();
  originMarker = L.circleMarker([origin.lat, origin.lon], { radius: 7, color: "#6b3e26", fillOpacity: 1 }).addTo(map);
  radiusCircle = L.circle([origin.lat, origin.lon], { radius, color: "#6b3e26", weight: 1, fillOpacity: 0.05 }).addTo(map);
  map.fitBounds(radiusCircle.getBounds());
  try {
    state.cafes = await findCafes(origin, radius);
    render();
  } catch (err) {
    state.cafes = [];
    render();
    setStatus(err.message, true);
  }
}

els.form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = els.place.value.trim();
  if (!text) return;
  setStatus("Looking up the place…");
  try {
    await searchAround(await geocode(text));
  } catch (err) {
    setStatus(err.message, true);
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

els.radius.addEventListener("change", () => state.origin && searchAround(state.origin));
Object.values(els.filters).forEach((el) => el.addEventListener("change", render));
map.on("contextmenu", (e) => searchAround({ lat: e.latlng.lat, lon: e.latlng.lng })); // right click / long press
