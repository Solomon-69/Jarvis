import test from "node:test";
import { EventEmitter } from "node:events";
import { Talker } from "../src/channel/claude-talker.js";
import assert from "node:assert/strict";
import { judge, judged, lookedFurther, narrowed, spotted } from "../src/agent/geoguessr/place.js";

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
test("a sign that could name the place is read and it is judged again; without one the round goes on to its guess", async () => {
  assert.deepEqual(judged("UNNAMED Red soil, Paraná.\nREAD 5 610 402\n-24.5000, -52.1000"), { at: [-24.5, -52.1], says: "Red soil, Paraná.", named: false, read: [5, 610, 402] });
  assert.equal(judged("NAMED Birkrigg Common sign.\n54.15, -3.08").named, true);
  const run = async (answers) => { const did = []; const r = await lookedFurther({ ask: async (w, c, p) => { did.push(p.length); return answers.shift(); } }, { at: [1, 1], named: false, read: [1, 5, 5] }, { here: [1, 2, 3], further: [4, 5, 6], closer: async (at) => { did.push(at); return "close"; }, log: () => {} }); return [r.place.at, r.pictures, did]; };
  assert.deepEqual(await run(["UNNAMED x\nREAD 5 600 400\n2, 2", "NAMED y\n3, 3"]), [[3, 3], ["close"], [6, [2, 600, 400], 7]]);
  assert.deepEqual(await run(["UNNAMED x\n2, 2", null]), [[2, 2], [], [6]]);
  assert.deepEqual(await run(["NAMED x\n2, 2"]), [[2, 2], [], [6]]);
});
test("it is not judged again when the round has lasted long enough", async () => {
  let asked = 0; const io = { here: [1, 2, 3], further: [4, 5, 6], closer: async () => "c", log: () => {} }, placer = { ask: async () => { asked++; return "UNNAMED x\n2, 2"; } };
  assert.deepEqual(await lookedFurther(placer, { at: [1, 1], read: [1, 5, 5] }, { ...io, since: Date.now() - 22_000 }), { place: { at: [1, 1], read: [1, 5, 5] }, pictures: [] });
  assert.equal(asked, 0);
  assert.deepEqual((await lookedFurther(placer, { at: [1, 1], read: [1, 5, 5] }, { ...io, since: Date.now() - 19_000 })).pictures, []);
  assert.equal(asked, 1);
});
test("the spot is found on the map, closer and once more", async () => {
  assert.deepEqual(spotted("The bridge fits.\nSPOT 700 410"), { at: [700, 410], says: "The bridge fits." });
  assert.equal(spotted("Nothing fits.\nOUT"), "out");
  assert.equal(spotted("SPOT 4000 410"), null);
  assert.equal(spotted(null), null);
  const run = async (answers, more = {}) => { const did = []; const r = await narrowed({ ask: async () => answers.shift() }, { image: { width: 1470, height: 956 }, zoom: 13 }, { streets: [], says: "", closer: async (at, by) => { did.push([...(at ?? []), by]); return { image: { width: 1470, height: 956 }, zoom: 13 + by }; }, ...more }); return [r.spot?.at ?? null, r.map.zoom, did]; };
  assert.deepEqual(await run(["a\nSPOT 700 410", "b\nSPOT 720 400"]), [[720, 400], 16, [[700, 410, 3]]]);
  assert.deepEqual(await run(["a\nSPOT 700 410", null]), [[700, 410], 16, [[700, 410, 3]]]);
  assert.deepEqual(await run(["OUT", "OUT"]), [null, 11, [[-2]]]);
  assert.deepEqual(await run(["a\nSPOT 700 410"], { since: Date.now() - 36_000 }), [null, 13, []]);
});
test("a question that is too late does not hold up the next one", async () => {
  const children = [], run = () => { const c = new EventEmitter(); c.stdin = { on() {}, write() { c.asked = true; } }; c.stdout = Object.assign(new EventEmitter(), { setEncoding() { return this; } }); c.kill = () => {}; children.push(c); return c; };
  const t = new Talker({ bin: () => "claude", env: () => ({}), dir: "/tmp", fresh: 1, run });
  const first = t.ask("a", "b"); await new Promise((ok) => setTimeout(ok, 5)); t.renew();
  assert.equal(await first, null);
  const second = t.ask("c", "d"); await new Promise((ok) => setTimeout(ok, 5));
  const c = children.at(-1); assert.equal(c.asked, true);
  c.stdout.emit("data", `${JSON.stringify({ type: "result", result: "x" })}\n`);
  assert.equal(await second, "x"); t.stop();
});
test("an answer after eight seconds is still taken", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const slow = { ask: () => new Promise((ok) => setTimeout(ok, 8000, "UNNAMED x\n2, 2")) }, first = judge(slow, [1, 2, 3]);
  t.mock.timers.tick(8000);
  assert.deepEqual((await first)?.at, [2, 2]);
  const further = lookedFurther(slow, { at: [1, 1], named: true }, { here: [1, 2, 3], further: [4, 5, 6], closer: async () => null, log: () => {}, since: Date.now() - 11_000 });
  t.mock.timers.tick(8000);
  assert.deepEqual((await further).place.at, [2, 2]);
});

test("a first judgement with nothing to read stands: no second look", async () => {
  const first = { at: [1, 1], named: false, read: null };
  assert.deepEqual(await lookedFurther({ ask: assert.fail }, first, { here: [1], further: [2], closer: assert.fail, log: () => {} }), { place: first, pictures: [] });
});
