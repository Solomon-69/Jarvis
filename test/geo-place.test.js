import test from "node:test";
import assert from "node:assert/strict";
import { judge, judged, lookedFurther } from "../src/agent/geoguessr/place.js";

test("the first judgement is the last line's coordinates, with its reason", () => {
  assert.deepEqual(judged("Route 9, 12 km sign: Bagakay near Ozamiz.\n8.1312, 123.8201"), { at: [8.1312, 123.8201], says: "Route 9, 12 km sign: Bagakay near Ozamiz.", named: false, read: null });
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
test("a sign that could name the place is read, else it drives on, and it is judged again", async () => {
  assert.deepEqual(judged("UNNAMED Red soil, Paraná.\nREAD 5 610 402\n-24.5000, -52.1000"), { at: [-24.5, -52.1], says: "Red soil, Paraná.", named: false, read: [5, 610, 402] });
  assert.equal(judged("NAMED Birkrigg Common sign.\n54.15, -3.08").named, true);
  const run = async (answers) => { const did = []; const r = await lookedFurther({ ask: async (w, c, p) => { did.push(p.length); return answers.shift(); } }, { at: [1, 1], named: false }, { here: [1, 2, 3], further: [4, 5, 6], closer: async (at) => { did.push(at); return "close"; }, onward: async () => { did.push("on"); return [7, 8, 9]; }, log: () => {} }); return [r.place.at, r.pictures, did]; };
  assert.deepEqual(await run(["UNNAMED x\nREAD 5 600 400\n2, 2", "NAMED y\n3, 3"]), [[3, 3], ["close"], [6, [2, 600, 400], 7]]);
  assert.deepEqual(await run(["UNNAMED x\n2, 2", null]), [[2, 2], [7, 8, 9], [6, "on", 6]]);
  assert.deepEqual(await run(["NAMED x\n2, 2"]), [[2, 2], [], [6]]);
});
test("it is not judged again when the round has lasted long enough", async () => {
  let asked = 0; const io = { here: [1, 2, 3], further: [4, 5, 6], closer: async () => "c", onward: async () => [7, 8, 9], log: () => {} }, placer = { ask: async () => { asked++; return "UNNAMED x\n2, 2"; } };
  assert.deepEqual(await lookedFurther(placer, { at: [1, 1] }, { ...io, since: Date.now() - 22_000 }), { place: { at: [1, 1] }, pictures: [] });
  assert.equal(asked, 0);
  assert.deepEqual((await lookedFurther(placer, { at: [1, 1] }, { ...io, since: Date.now() - 19_000 })).pictures, []);
  assert.equal(asked, 1);
});
