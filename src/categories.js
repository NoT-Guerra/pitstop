// What the app can look for, and how each "thing" maps onto OpenStreetMap tags.
//
// Every category is a list of rules. A rule is a set of tag conditions that is turned
// into an Overpass QL selector (server side) AND into a JS predicate (client side), so the
// two can never drift apart: the server returns candidates, the client decides which rule
// matched and labels the result.
//
// `match: "direct"` means the OSM object IS the thing (e.g. a condom vending machine).
// `match: "likely"` is a documented proxy (e.g. a pharmacy sells condoms) that is shown
// with a dimmed marker and can be hidden with the "direct matches only" switch.
// The reasoning behind each rule is in the README ("Mapping things to OSM tags").

/** Tag condition helpers. */
const is = (key, value) => ({ key, op: "=", value });
/** `vending=drinks;sweets` is a semicolon list: match one item of it, not the whole string. */
const listHas = (key, value) => ({ key, op: "list", value });
/** True when the key is absent or not one of the values (Overpass `!~` behaves the same). */
const not = (key, ...values) => ({ key, op: "not", values });

const PUBLIC = not("access", "private", "no", "customers", "permit");

const yes = (key) => (t) => t[key] === "yes";

export const CATEGORIES = [
  {
    id: "water",
    noun: ["drinking water point", "drinking water points"],
    label: "Drinking water",
    emoji: "🚰",
    rules: [
      { match: "direct", label: "Drinking fountain", tags: [is("amenity", "drinking_water"), PUBLIC] },
      { match: "direct", label: "Tap with drinking water", tags: [is("man_made", "water_tap"), is("drinking_water", "yes"), PUBLIC] },
      { match: "direct", label: "Fountain with drinking water", tags: [is("amenity", "fountain"), is("drinking_water", "yes"), PUBLIC] },
    ],
    filters: [
      { id: "bottle", label: "Bottle refill", test: yes("bottle") },
      { id: "yearRound", label: "Not seasonal", test: (t) => t.seasonal === undefined || t.seasonal === "no" },
    ],
  },
  {
    id: "toilets",
    noun: ["public toilet", "public toilets"],
    label: "Public toilets",
    emoji: "🚻",
    rules: [{ match: "direct", label: "Public toilets", tags: [is("amenity", "toilets"), PUBLIC] }],
    filters: [
      { id: "free", label: "Free", test: (t) => t.fee === "no" },
      { id: "wheelchair", label: "Wheelchair", test: yes("wheelchair") },
      { id: "changingTable", label: "Changing table", test: yes("changing_table") },
      { id: "allDay", label: "Open 24/7", test: (t) => t.opening_hours === "24/7" },
    ],
  },
  {
    id: "topup",
    noun: ["top-up point", "top-up points"],
    label: "Phone top-up",
    emoji: "📱",
    rules: [
      { match: "direct", label: "Top-up vending machine", tags: [is("amenity", "vending_machine"), listHas("vending", "telephone_vouchers")] },
      { match: "direct", label: "SIM card vending machine", tags: [is("amenity", "vending_machine"), listHas("vending", "SIM_cards")] },
      { match: "likely", label: "Tobacconist (tabaccheria): top-ups are usually sold here", tags: [is("shop", "tobacco")] },
      { match: "likely", label: "Mobile phone shop", tags: [is("shop", "mobile_phone")] },
    ],
    filters: [],
  },
  {
    id: "charging",
    noun: ["charging point", "charging points"],
    label: "Phone charging",
    emoji: "🔌",
    rules: [{ match: "direct", label: "Device charging station", tags: [is("amenity", "device_charging_station")] }],
    filters: [{ id: "free", label: "Free", test: (t) => t.fee === "no" }],
  },
  {
    id: "cigarettes",
    noun: ["cigarette machine", "cigarette machines"],
    label: "Cigarette machine",
    emoji: "🚬",
    rules: [
      { match: "direct", label: "Cigarette vending machine", tags: [is("amenity", "vending_machine"), listHas("vending", "cigarettes")] },
      { match: "likely", label: "Tobacconist: in Italy the 24h machine is usually by the door", tags: [is("shop", "tobacco")] },
    ],
    filters: [],
  },
  {
    id: "condoms",
    noun: ["condom machine", "condom machines"],
    label: "Condom machine",
    emoji: "🛡️",
    rules: [
      { match: "direct", label: "Condom vending machine", tags: [is("amenity", "vending_machine"), listHas("vending", "condoms")] },
      { match: "likely", label: "Pharmacy: sells condoms during opening hours", tags: [is("amenity", "pharmacy")] },
    ],
    filters: [],
  },
  {
    id: "vending",
    noun: ["vending machine", "vending machines"],
    label: "Any vending machine",
    emoji: "🥤",
    // Parking meters are tagged as vending machines (vending=parking_tickets) and, in Italian
    // town centres, outnumber every other kind: they are not a pit stop, so they are left out.
    rules: [{ match: "direct", label: "Vending machine", tags: [is("amenity", "vending_machine"), not("vending", "parking_tickets"), PUBLIC] }],
    filters: [
      { id: "drinks", label: "Drinks", test: (t) => vendingItems(t).some((v) => ["drinks", "water", "milk"].includes(v)) },
      { id: "snacks", label: "Snacks / food", test: (t) => vendingItems(t).some((v) => ["sweets", "food", "snacks", "bread", "pizza"].includes(v)) },
      { id: "coffee", label: "Coffee", test: (t) => vendingItems(t).includes("coffee") },
      { id: "tickets", label: "Transport tickets", test: (t) => vendingItems(t).includes("public_transport_tickets") },
    ],
  },
  {
    id: "cafe",
    noun: ["café", "cafés"],
    label: "Café",
    emoji: "☕",
    rules: [
      { match: "direct", label: "Café", tags: [is("amenity", "cafe")] },
      // In Italy the place for an espresso is the "bar", often tagged amenity=bar.
      { match: "likely", label: "Bar: in Italy usually serves coffee", tags: [is("amenity", "bar")] },
    ],
    filters: [
      { id: "wifi", label: "Wi-Fi", test: (t) => ["wlan", "yes", "free"].includes(t.internet_access) },
      { id: "outdoor", label: "Outdoor seating", test: yes("outdoor_seating") },
      { id: "wheelchair", label: "Wheelchair", test: yes("wheelchair") },
    ],
  },
];

export function getCategory(id) {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0];
}

/** `vending=drinks; sweets` -> ["drinks", "sweets"]. */
export function vendingItems(tags) {
  return (tags.vending ?? "").split(";").map((v) => v.trim()).filter(Boolean);
}

// ---------------------------------------------------------------------------
// Rule -> Overpass QL and rule -> JS predicate (kept side by side on purpose).

const escapeQL = (s) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function conditionToQL(c) {
  const k = escapeQL(c.key);
  if (c.op === "=") return `["${k}"="${escapeQL(c.value)}"]`;
  if (c.op === "list") return `["${k}"~"(^|;) *${escapeQL(escapeRegex(c.value))} *(;|$)"]`;
  if (c.op === "not") return `["${k}"!~"^(${c.values.map((v) => escapeQL(escapeRegex(v))).join("|")})$"]`;
  throw new Error(`Unknown operator ${c.op}`);
}

function conditionMatches(c, tags) {
  const v = tags[c.key];
  if (c.op === "=") return v === c.value;
  if (c.op === "list") return v !== undefined && v.split(";").some((item) => item.trim() === c.value);
  if (c.op === "not") return v === undefined || !c.values.includes(v);
  throw new Error(`Unknown operator ${c.op}`);
}

/** Overpass selector (without the `nwr` prefix and the area filter) for one rule. */
export function ruleToQL(rule) {
  return rule.tags.map(conditionToQL).join("");
}

/** First rule of the category matched by these tags, or null. Direct rules come first. */
export function matchRule(category, tags) {
  return category.rules.find((r) => r.tags.every((c) => conditionMatches(c, tags))) ?? null;
}

// ---------------------------------------------------------------------------
// Human-readable details for popups.

const VENDING_LABELS = {
  telephone_vouchers: "phone top-ups",
  SIM_cards: "SIM cards",
  public_transport_tickets: "public transport tickets",
  parking_tickets: "parking tickets",
  e_cigarettes: "e-cigarettes",
  "e-cigarettes": "e-cigarettes",
};

/** Short facts worth showing in a popup, derived from the tags present. */
export function describe(tags) {
  const out = [];
  const items = vendingItems(tags);
  if (items.length) out.push(`Sells: ${items.map((v) => VENDING_LABELS[v] ?? v.replace(/_/g, " ")).join(", ")}`);
  if (tags.fee === "no") out.push("Free");
  else if (tags.fee === "yes") out.push(tags.charge ? `Paid (${tags.charge})` : "Paid");
  if (tags.bottle === "yes") out.push("Bottle refill");
  if (tags.seasonal && tags.seasonal !== "no") out.push("Seasonal: may be off in winter");
  if (tags.changing_table === "yes") out.push("Changing table");
  if (tags.wheelchair === "yes") out.push("Wheelchair accessible");
  const payments = Object.keys(tags)
    .filter((k) => k.startsWith("payment:") && tags[k] === "yes")
    .map((k) => k.slice("payment:".length).replace(/_/g, " "));
  if (payments.length) out.push(`Pay with: ${payments.join(", ")}`);
  if (tags.operator) out.push(`Operator: ${tags.operator}`);
  const checked = tags.check_date ?? tags["survey:date"];
  if (checked) out.push(`Last checked on the ground: ${checked}`);
  return out;
}
