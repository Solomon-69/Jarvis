// The weather of a place in one step (31 Dec 2026): through web pages it took 13 to 20 s.
import { test } from "node:test";
import assert from "node:assert/strict";
import { placeOf, weatherOf } from "../src/agent/look-up/weather.js";
import { runLookUp } from "../src/agent/native-tools/look-up.js";

process.env.OPENSKYDIVE_LOOK_UP = "1";

const TOWNS = { paris: [{ name: "Paris", admin1: "Île-de-France", country: "France", country_code: "FR", latitude: 48.8, longitude: 2.3 }, { name: "Paris", admin1: "Texas", country: "United States", country_code: "US", latitude: 33.6, longitude: -95.5 }], london: [{ name: "London", country: "United Kingdom", country_code: "GB", latitude: 51.5, longitude: -0.1 }] };
const DAYS = ["2026-12-31", "2027-01-01", "2027-01-02"], HOURS = DAYS.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, "0")}:00`));
const FORECAST = { current: { temperature_2m: 5.6, weather_code: 3, wind_speed_10m: 13 }, hourly: { time: HOURS, temperature_2m: HOURS.map((_, i) => i % 24), precipitation_probability: HOURS.map(() => 20), weather_code: HOURS.map((t) => (t.includes("T14") ? 95 : 1)) },
  daily: { time: DAYS, weather_code: [80, 61, 3], temperature_2m_max: [8.5, 10.2, 6.6], temperature_2m_min: [5.4, 4.6, 1.5], precipitation_probability_max: [93, 100, 0], wind_speed_10m_max: [18, 36, 12], sunrise: DAYS.map((d) => `${d}T08:43`), sunset: DAYS.map((d) => `${d}T17:04`) } };
const service = (seen = []) => async (url) => { const u = new URL(url); seen.push(u); return { ok: true, json: async () => (u.pathname.endsWith("search") ? { results: TOWNS[u.searchParams.get("name").toLowerCase()] } : FORECAST) }; };

test("the place is found in the words, and only when they ask for a forecast", () => {
  for (const [name, facts, place] of [["Paris weather tomorrow", ["rain"], "Paris"], ["New York", ["weather this weekend"], "New York"], ["Sunderland", ["forecast"], "Sunderland"], ["Eiffel Tower", ["height"], null], ["weather", ["today"], null], ["Lisbon", ["average weather in May"], null]]) assert.equal(placeOf(name, facts), place, name);
});

test("one step: now, the parts of today and tomorrow, then a line a day; only the place goes out", async () => {
  const seen = [], t = await weatherOf(["Paris weather tomorrow"], ["temperature"], { get: service(seen) });
  assert.match(t, /^ok: the weather/); assert.match(t, /Friday 1 January \(tomorrow\): rain, 5 to 10°C, 100% chance of rain or snow, wind up to 36 km\/h/); assert.match(t, /afternoon: thunderstorms, 12 to 17°C/); assert.match(t, /Saturday 2 January: overcast, 2 to 7°C, 0% chance/);
  assert.deepEqual([...seen[0].searchParams.keys()], ["name", "count", "language"]); assert.equal(seen[0].searchParams.get("name"), "Paris");
});

test("the words after the town say which one; a town nobody knows, or a service that is down, goes to the web", async () => {
  assert.match(await weatherOf(["Paris, Texas"], ["weather"], { get: service() }), /1\. Paris, Texas, United States/); assert.match(await weatherOf(["London UK"], ["weather"], { get: service() }), /1\. London, United Kingdom/);
  assert.equal(await weatherOf(["Nowhereville"], ["weather"], { get: service() }), null); assert.equal(await weatherOf(["Paris"], ["weather"], { get: async () => { throw new Error("offline"); } }), null);
});

test("look_up answers with it and opens no page", async () => {
  const no = async () => { throw new Error("no page is needed"); };
  assert.match((await runLookUp({ names: ["Paris"], facts: ["weather tomorrow"] }, { rt: {} }, { browser: no, script: no, weather: (n, f) => weatherOf(n, f, { get: service() }) })).text, /^ok: the weather/);
});
