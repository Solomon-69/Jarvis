// The time in a city, from the time zones Node has, and everyday units. No network, no app.
const ALSO = { beijing: "Asia/Shanghai", "san francisco": "America/Los_Angeles", washington: "America/New_York", boston: "America/New_York", miami: "America/New_York", mumbai: "Asia/Kolkata", delhi: "Asia/Kolkata",
  "new delhi": "Asia/Kolkata", bangalore: "Asia/Kolkata", barcelona: "Europe/Madrid", milan: "Europe/Rome", munich: "Europe/Berlin", frankfurt: "Europe/Berlin", geneva: "Europe/Zurich", lyon: "Europe/Paris",
  marseille: "Europe/Paris", nice: "Europe/Paris", manchester: "Europe/London", edinburgh: "Europe/London", osaka: "Asia/Tokyo", kyoto: "Asia/Tokyo", "tel aviv": "Asia/Jerusalem", "abu dhabi": "Asia/Dubai",
  rio: "America/Sao_Paulo", "rio de janeiro": "America/Sao_Paulo", montreal: "America/Toronto", "las vegas": "America/Los_Angeles", seattle: "America/Los_Angeles", dallas: "America/Chicago", houston: "America/Chicago", "cape town": "Africa/Johannesburg" };
const plain = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[_-]/g, " ").trim();
let zones = null;
export function zoneOf(place) {
  zones ??= new Map(Intl.supportedValuesOf("timeZone").map((z) => [plain(z.split("/").at(-1)), z]));
  const p = plain(place);
  return ALSO[p] ?? zones.get(p) ?? null;
}
export function placeTime(place, now = new Date()) {
  const timeZone = zoneOf(place);
  if (!timeZone) return null;
  const name = plain(place).replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  return `It is ${now.toLocaleTimeString("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" })} on ${now.toLocaleDateString("en-GB", { timeZone, weekday: "long" })} in ${name}.`;
}

const U = (kind, to, ...names) => names.map((n) => [n, { kind, to, name: names[0] }]);
const UNITS = new Map([...U("length", 1000, "km", "kilometres", "kilometers", "kilometre", "kilometer", "kms"), ...U("length", 1609.344, "miles", "mile"), ...U("length", 1, "metres", "meters", "metre", "meter", "m"),
  ...U("length", 0.3048, "feet", "foot", "ft"), ...U("length", 0.0254, "inches", "inch", "in"), ...U("length", 0.01, "cm", "centimetres", "centimeters"), ...U("length", 0.9144, "yards", "yard"),
  ...U("mass", 1, "kg", "kilos", "kilograms", "kilo", "kilogram"), ...U("mass", 0.45359237, "pounds", "pound", "lbs", "lb"), ...U("mass", 0.001, "grams", "gram", "g"), ...U("mass", 0.028349523, "ounces", "ounce", "oz"), ...U("mass", 6.35029318, "stone"),
  ...U("volume", 1, "litres", "liters", "litre", "liter", "l"), ...U("volume", 0.001, "ml", "millilitres", "milliliters"), ...U("volume", 4.54609, "gallons", "gallon"), ...U("volume", 0.56826125, "pints", "pint"),
  ...U("heat", 0, "celsius", "c", "°c"), ...U("heat", 0, "fahrenheit", "f", "°f")]);
const round = (n) => String(Number(n.toFixed(Math.abs(n) >= 1 ? 2 : 4)));

/** "10 miles in km" -> "10 miles is 16.09 km.", or null. */
export function convert(t) {
  const m = /^(?:what(?:'s| is)|convert|how much is|how many .+? (?:is|are|in))?\s*(-?\d+(?:[.,]\d+)?)\s*(?:degrees\s+)?(°?[a-z]+)\s+(?:in|to|into|as)\s+(?:degrees\s+)?(°?[a-z]+)$/i.exec(String(t).trim());
  const a = m && UNITS.get(m[2].toLowerCase()), b = m && UNITS.get(m[3].toLowerCase());
  if (!a || !b || a.kind !== b.kind || a === b) return null;
  const n = Number(m[1].replace(",", "."));
  const v = a.kind === "heat" ? (a.name === "celsius" ? n * 9 / 5 + 32 : (n - 32) * 5 / 9) : n * a.to / b.to;
  return `${m[1]} ${m[2]} is ${round(v)} ${m[3]}.`;
}
