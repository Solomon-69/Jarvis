// The weather of a place from a free weather service (Open-Meteo, no key), in one step. Through web pages "What will the weather be like tomorrow in
// Paris?" took 19.6 s and "And in Rome?" 12.9 s: a search, a page of raw figures, another one, and one opened in front (measured 31 Dec 2026).
// Only the name of the place goes out. Whatever is no weather, or a place it does not know, is looked up on the web as before.
const PLACES = "https://geocoding-api.open-meteo.com/v1/search", FORECAST = "https://api.open-meteo.com/v1/forecast";
const AGENT = "page-reader/1.0", LIMIT_MS = 4000, DAYS = 10, PARTS = [["morning", 6, 12], ["afternoon", 12, 18], ["evening", 18, 24]], DETAILED = 2;
const ABOUT = /\b(?:weather|forecast|météo|meteo|temps qu'il fait|clima|pron[oó]stico)\b/i;
/** What a request may hold beside the place. */
const FILLER = /\b(?:(?:the|current|local|daily|hourly|weekly|\d+[- ]day)\b|weather|forecasts?|temperatures?|rain(?:fall)?|snow|wind|sun(?:ny|shine|rise|set)?|humidity|météo|meteo|clima|pron[oó]stico|today|tonight|tomorrow|now|right now|this|next|coming|week(?:end)?|morning|afternoon|evening|night|days?|mon(?:day)?|tues?(?:day)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|\d{1,4}(?:st|nd|rd|th)?|in|for|at|on|of|and|high|low)\b/gi;
const LONG_AGO = /\b(?:average|usual(?:ly)?|typical(?:ly)?|climate|record|history|historical|last (?:week|month|year|summer|winter)|yesterday|in (?:spring|summer|autumn|fall|winter))\b/i; // no forecast says that
const SHORT = { uk: "united kingdom", england: "united kingdom", usa: "united states", us: "united states", america: "united states", uae: "united arab emirates", holland: "netherlands" };
const plain = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const CODES = [[0, "clear sky"], [1, "mostly clear"], [2, "partly cloudy"], [3, "overcast"], [48, "fog"], [57, "drizzle"], [67, "rain"], [77, "snow"], [82, "rain showers"], [86, "snow showers"], [99, "thunderstorms"]];
export const inWords = (code) => CODES.find(([top]) => code <= top)?.[1] ?? "unknown";

/** The place these words ask the weather of, or null when they are about something else. */
export function placeOf(name, facts) {
  const all = [name, ...facts].join(" ");
  if (!ABOUT.test(all) || LONG_AGO.test(all)) return null;
  const place = String(name).replace(FILLER, " ").replace(/'s\b/g, " ").replace(/\s+/g, " ").replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, "").trim();
  return /\p{L}{2}/u.test(place) && place.length <= 60 ? place : null;
}

// "here" was found as Hères, a village in the south of France (1 Jan 2027). Where the Mac stands, its own Weather app knows.
const HERE = /^(?:(?:right |around |just )?here|outside|(?:my|our|this|the current|current) (?:location|place|position|town|city|area|home)|where (?:i am|we are|i live)|home|ici|aqu[ií])$/i;
const HERE_IS = "ok: the weather here stands in the Mac's own Weather app, which knows the place: open_app Weather, then in one act {menu: \"View > Show Sidebar\"} if no list of places is seen and a click on “My Location”, the first one, and read it. Look nothing up on the web and do not ask where the user is, unless “My Location” is missing there";

async function ask(url, params, get, signal) {
  const limit = AbortSignal.timeout(LIMIT_MS), r = await get(`${url}?${new URLSearchParams(params)}`, { headers: { "user-agent": AGENT }, signal: signal ? AbortSignal.any([signal, limit]) : limit });
  if (!r.ok) throw new Error(`weather: ${r.status}`);
  return r.json();
}

/** "Paris, Texas" and "Paris France": the words after the town say which one of that name. */
async function find(place, get, signal) {
  const cut = place.split(/\s*,\s*/), words = place.split(" ");
  const tries = cut.length > 1 ? [[cut[0], cut.slice(1).join(" ")]] : [[place, ""], ...(words.length > 1 ? [[words.slice(0, -1).join(" "), words.at(-1)]] : [])];
  for (const [name, where] of tries) {
    const all = (await ask(PLACES, { name, count: 10, language: "en" }, get, signal)).results ?? [], hint = SHORT[plain(where)] ?? plain(where);
    const hit = hint ? all.find((p) => [p.country, p.country_code, p.admin1, p.admin2].some((v) => v && plain(v).includes(hint))) : all[0];
    if (hit) return hit;
  }
  return null;
}

const most = (values) => { const v = values.filter((n) => typeof n === "number"); return v.length ? Math.max(...v) : null; }, least = (values) => { const v = values.filter((n) => typeof n === "number"); return v.length ? Math.min(...v) : null; };
const day = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const line = (code, low, high, rain, wind) => [inWords(code), `${Math.round(low)} to ${Math.round(high)}°C`, rain !== null && rain !== undefined && `${rain}% chance of rain or snow`, wind !== null && wind !== undefined && `wind up to ${Math.round(wind)} km/h`].filter(Boolean).join(", ");

/** The forecast as short lines: the first days with their parts, then a line a day. */
export function told(p, f) {
  const d = f.daily, h = f.hourly, out = [`${[p.name, p.admin1, p.country].filter(Boolean).join(", ")}, now: ${inWords(f.current.weather_code)}, ${Math.round(f.current.temperature_2m)}°C, wind ${Math.round(f.current.wind_speed_10m)} km/h`];
  d.time.forEach((iso, i) => {
    out.push(`   ${day(iso)}${i === 0 ? " (today)" : i === 1 ? " (tomorrow)" : ""}: ${line(d.weather_code[i], d.temperature_2m_min[i], d.temperature_2m_max[i], d.precipitation_probability_max[i], d.wind_speed_10m_max[i])}${i < DETAILED ? `; sun ${d.sunrise[i].slice(11)} to ${d.sunset[i].slice(11)}` : ""}`);
    if (i >= DETAILED) return;
    for (const [part, from, to] of PARTS) {
      const at = h.time.flatMap((t, k) => (t.startsWith(iso) && Number(t.slice(11, 13)) >= from && Number(t.slice(11, 13)) < to ? [k] : [])), of = (key) => at.map((k) => h[key][k]);
      if (at.length) out.push(`      ${part}: ${line(most(of("weather_code")), least(of("temperature_2m")), most(of("temperature_2m")), most(of("precipitation_probability")))}`);
    }
  });
  return out.join("\n");
}

/** The answer of look_up when every name asks for the weather of a place, else null: then the web is asked. */
export async function weatherOf(names, facts, { get = fetch, signal, log } = {}) {
  const places = names.map((n) => placeOf(n, facts));
  if (places.length === 1 && HERE.test(places[0] ?? "")) return HERE_IS;
  if (!places.length || !places.every(Boolean)) return null;
  try {
    const all = await Promise.all(places.map(async (place) => {
      const p = await find(place, get, signal);
      if (!p) return null;
      return told(p, await ask(FORECAST, { latitude: p.latitude, longitude: p.longitude, current: "temperature_2m,weather_code,wind_speed_10m", hourly: "temperature_2m,precipitation_probability,weather_code", daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset", timezone: "auto", forecast_days: DAYS }, get, signal));
    }));
    if (!all.every(Boolean)) return null;
    return `ok: the weather, from Open-Meteo's forecast (complete and up to date: answer with it now, look nothing more up and open no page):\n${all.map((t, i) => `${i + 1}. ${t}`).join("\n")}`;
  } catch (e) {
    if (signal?.aborted) throw e;
    log?.(`weather: ${e.message}; the web is asked instead`);
    return null;
  }
}
