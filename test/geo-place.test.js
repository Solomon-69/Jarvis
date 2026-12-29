import test from "node:test";
import assert from "node:assert/strict";
import { judge, judged } from "../src/agent/geoguessr/place.js";

test("the first judgement is the last line's coordinates, with its reason", () => {
  assert.deepEqual(judged("Route 9, 12 km sign: Bagakay near Ozamiz.\n8.1312, 123.8201"), { at: [8.1312, 123.8201], says: "Route 9, 12 km sign: Bagakay near Ozamiz." });
  assert.equal(judged("I can't tell."), null);
  assert.equal(judged("0, 0"), null);
  assert.equal(judged(null), null);
});
test("a round goes on without it when it is late or there is no such model", async () => {
  assert.equal(await judge(null, [1, 2, 3]), null);
  assert.equal(await judge({ ask: () => new Promise(() => {}) }, [1, 2, 3], { most: 30 }), null);
  assert.equal(await judge({ ask: async () => null }, [1, 2, 3]), null);
  assert.deepEqual((await judge({ ask: async () => "Sign.\n1.5, 2.5" }, [1, 2, 3])).at, [1.5, 2.5]);
});
