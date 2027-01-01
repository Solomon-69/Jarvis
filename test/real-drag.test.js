import { test } from "node:test";
import assert from "node:assert/strict";
import { changed, dragAgain } from "../src/executor/real-drag.js";
import { encodePng } from "../src/executor/native/png.js";

const image = (line, film = 0) => {
  const width = 320, height = 180, data = Buffer.alloc(width * height * 4, 255);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const v = y < 40 ? film : x < line ? 200 : 40; data.fill(v, (y * width + x) * 4, (y * width + x) * 4 + 3); }
  return { width, height, data };
};
const png = (im) => encodePng(im).toString("base64"), A = [0.5, 0.6], B = [0.65, 0.6];

test("only the strip of the drag counts: a film elsewhere is no change, a moved line is, and not knowing counts as changed", () => {
  assert.equal(changed(image(160), image(160, 250), A, B), false);
  assert.equal(changed(image(160), image(208), A, B), true);
  assert.equal(changed(image(160), null, A, B), true);
});

const PLACE = { windowId: 7, x: 0, y: 30, width: 1600, height: 900 };
const run = async ({ after, roles = ["AXGroup", "AXWindow"], stopped, moved = 0 }) => {
  const calls = [], x = { lastSize: () => ({ width: 1280, height: 720 }), windows: new Map([["Chrome", { x: 0, y: 30, width: 1600, height: 900 }]]),
    op: async (op) => op === "window" ? { ...PLACE, x: moved } : { png: png(after) }, client: { call: async (op, a) => { calls.push([op, a.lines[0][0], a.lines[0].at(-1)]); return { stopped }; } } };
  return { did: await dragAgain(x, "Chrome", [640, 432], [832, 432], { ...image(160), place: Object.values(PLACE).join() }, { hit: async () => ({ roles }), wait: async () => {} }), calls };
};

test("a drag that did nothing is done once more with the real mouse, in points of the screen", async () => {
  assert.deepEqual(await run({ after: image(160) }), { did: true, calls: [["draw", [800, 570], [1040, 570]]] });
});

test("never twice: not after it worked, not with files or messages; a person's hand on the mouse is not called done", async () => {
  assert.deepEqual(await run({ after: image(208) }), { did: false, calls: [] });
  assert.deepEqual(await run({ after: image(160), moved: 192 }), { did: false, calls: [] }); // the window itself was dragged
  assert.deepEqual(await run({ after: image(160), roles: ["AXCell", "AXRow", "AXTable"] }), { did: false, calls: [] });
  assert.equal((await run({ after: image(160), roles: ["AXSplitter", "AXWebArea", "AXCell", "AXTable"] })).did, true);
  assert.equal((await run({ after: image(160), stopped: "hands" })).did, false);
});
