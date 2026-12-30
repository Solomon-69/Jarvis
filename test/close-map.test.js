// The game's map is really closed before the car drives on (30 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import { closeMap } from "../src/maps/pin.js";

const page = (needs) => { const s = { clicks: 0 }; s.x = { ax: async () => "3 map Map", windowFrame: async () => ({ x: 0, y: 33, width: 1470, height: 822 }), op: async () => ({ left: 400, top: 200, width: s.clicks >= needs ? 236 : 956, height: 500 }), clickPoint: async () => { s.clicks++; } }; return s; };
const wait = async () => {};

test("clicked until it is small; a small one is left alone; one that stays open is an error, not \"closed\"", async () => {
  const two = page(2); assert.equal(await closeMap(two.x, "Safari", { wait }), true); assert.equal(two.clicks, 2);
  const small = page(0); assert.equal(await closeMap(small.x, "Safari", { wait }), false); assert.equal(small.clicks, 0);
  await assert.rejects(closeMap(page(99).x, "Safari", { wait }), /does not close/);
});
