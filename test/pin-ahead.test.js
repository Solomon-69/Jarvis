// A pin where the map is open already: a small map of the world is drawn here from the land map, takes turns of the wheel and presses, and shows its pin.
import test from "node:test";
import assert from "node:assert/strict";
import { encodePng } from "../src/executor/native/png.js";
import { isLand } from "../src/maps/world/land.js";
import { placeAt, pointOf } from "../src/maps/world/view.js";
import { bringNear, levelFor, mapPicture, pinOnPicture, placeOnPicture, placePin } from "../src/maps/pin.js";
import { runGeo } from "../src/agent/native-tools/geo.js";

const W = 900, H = 560, BOX = { left: 200, top: 40, width: 660, height: 480 };
const km = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180)) * 111.2;
/** `late`: how many looks after a press do not show the pin yet. */
function world({ late = 0 } = {}) {
  const did = [], s = { view: { size: 1024, x: 200, y: 180 }, pin: null, unseen: 0 };
  const draw = () => {
    const data = Buffer.alloc(W * H * 4, 230), STEP = 4;
    for (let y = 0; y < BOX.height; y += STEP) for (let x = 0; x < BOX.width; x += STEP) {
      const p = placeAt(s.view, x + STEP / 2, y + STEP / 2), c = Math.abs((y + s.view.y) / s.view.size - 0.5) < 0.5 && isLand(p.lat, p.lon) ? [200, 225, 190, 255] : [150, 210, 240, 255];
      for (let j = 0; j < STEP; j++) for (let i = 0; i < STEP; i++) data.set(c, ((y + j + BOX.top) * W + x + i + BOX.left) * 4);
    }
    if (s.pin && s.unseen-- <= 0) { const q = pointOf(s.view, ...s.pin, BOX.width); for (let y = -34; y < 0; y++) for (let x = -11; x < 11; x++) { const px = Math.round(q.x + x), py = Math.round(q.y + y); if (px >= 0 && py >= 0 && px < BOX.width && py < BOX.height) data.set([200, 30, 30, 255], ((py + BOX.top) * W + px + BOX.left) * 4); } }
    return encodePng({ data, width: W, height: H });
  };
  const x = {
    ax: async () => ["1 map", s.pin ? "2 button GUESS" : "2 button (disabled) PLACE YOUR PIN ON THE MAP"].join("\n"), windowFrame: async () => ({ x: 0, y: 0, width: W, height: H }), op: async () => BOX, capture: async () => { did.push("look"); return { png: draw(), width: W }; }, key: async (_, k) => { did.push(k); }, dragPoints: async () => { did.push("drag"); },
    scroll: async (_, [sx, sy], way) => { did.push(way); const px = sx - BOX.left, py = sy - BOX.top, k = way === "up" ? 2 : 0.5; s.view = { size: s.view.size * k, x: (s.view.x + px) * k - px, y: (s.view.y + py) * k - py }; },
    clickPoint: async (_, [cx, cy]) => { did.push("press"); const p = placeAt(s.view, cx - BOX.left, cy - BOX.top); s.pin = [p.lat, p.lon]; s.unseen = late; },
  };
  return { x, did, s };
}
const turns = (did) => did.filter((d) => d === "up" || d === "down").length;
const ROME = [41.9, 12.5];

test("how close a pin is set when the map is open", () => {
  assert.equal(levelFor(8, 16, 16), 16, "the place is in it");
  assert.equal(levelFor(8, 16, 13), 16, "a few turns outside");
  assert.equal(levelFor(8, 16, 7), 8, "somewhere else");
  assert.equal(levelFor(8, 5, 5), 8, "not close yet");
});

test("the map that went ahead takes the pin without a turn of the wheel", async () => {
  const w = world();
  assert.equal((await bringNear(w.x, "Safari", ROME)).zoom, 8);
  w.did.length = 0;
  await placePin(w.x, "Safari", { pin: ROME });
  assert.deepEqual(w.did.filter((d) => d !== "look"), ["press"]);
  assert.ok(km(w.s.pin, ROME) < 3, `${km(w.s.pin, ROME)} km off`);
});

test("a pin on a map open among the streets stays there, exactly on the point that was found", async () => {
  const w = world(), logs = [];
  await mapPicture(w.x, "Safari", { pin: ROME, zoom: 15 });
  const spot = placeOnPicture(w.x, [500, 300]);
  w.did.length = 0;
  await placePin(w.x, "Safari", { pin: spot }, { log: (m) => logs.push(m) });
  assert.equal(turns(w.did), 0);
  assert.match(logs.join(), /zoom 15/);
  const p = pointOf(w.s.view, ...w.s.pin, BOX.width);
  assert.ok(Math.hypot(p.x + BOX.left - 500, p.y + BOX.top - 300) < 2);
});

test("just outside the streets shown it goes out and in again, a far place is pinned as before", async () => {
  const w = world(), logs = [], log = (m) => logs.push(m);
  await mapPicture(w.x, "Safari", { pin: ROME, zoom: 14 });
  await placePin(w.x, "Safari", { pin: [ROME[0] + 0.06, ROME[1]] }, { log });
  assert.match(logs.at(-1), /zoom 14/);
  await placePin(w.x, "Safari", { pin: [48.85, 2.35] }, { log });
  assert.match(logs.at(-1), /zoom 8/);
  assert.ok(km(w.s.pin, [48.85, 2.35]) < 3);
});

test("a pin counts as soon as it is seen, a late one is waited for", async () => {
  const looks = async (w) => { await mapPicture(w.x, "Safari", { pin: ROME, zoom: 9 }); w.did.length = 0; await pinOnPicture(w.x, "Safari", [500, 300]); return w.did; };
  assert.deepEqual(await looks(world()), ["look", "press", "look"]);
  const late = await looks(world({ late: 1 }));
  assert.equal(late.filter((d) => d === "press").length, 1, "never pressed twice while it is on its way");
  assert.equal(late.length, 4);
});

test("the usual way: the map goes to the first judgement while the AI thinks, and a step without a pin stops it", async () => {
  const placer = { ask: async () => "UNNAMED Umbrella pines and ochre walls.\n41.9, 12.5" };
  const w = world(), logs = [], rt = { engine: w, placer, log: (m) => logs.push(m) };
  const r = await runGeo({ look: true }, { rt });
  assert.match(r.text, /First judgement/);
  const before = turns(w.did);
  await runGeo({ pin: ROME, within: 30, guess: false }, { rt });
  assert.match(logs.join("\n"), /the map is there ahead, zoom 8/);
  assert.ok(turns(w.did) - before >= 4, "the wheel turned after the answer was out");
  assert.ok(km(w.s.pin, ROME) < 3);
  const other = world(), said = [], rt2 = { engine: other, placer, log: (m) => said.push(m) };
  await runGeo({ look: true }, { rt: rt2 });
  await runGeo({ start: true }, { rt: rt2 });
  assert.match(said.join("\n"), /did not go ahead: something else is to be looked at/);
});
