// "Show me how to get from there to …" is a way, not a place (28 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as sites from "../src/agent/live/sites.js";

test("a way is never shown as a place", () => {
  const f = Object.values(sites).find((x) => typeof x === "function" && /show_place/.test(x.toString()));
  const at = { app: "Maps", site: null };
  assert.ok(!/show_place/.test(JSON.stringify(f("show me how to get from there to the SS Great Britain", at) ?? null)));
  assert.ok(!/show_place/.test(JSON.stringify(f("find the way to the zoo", at) ?? null)));
  assert.ok(!/show_place/.test(JSON.stringify(f("show me", at) ?? null)));
  assert.match(JSON.stringify(f("show me the Eiffel Tower", at)), /show_place/);
});
