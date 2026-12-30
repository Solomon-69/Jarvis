// 2048 by its own player (30 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import { bestWay, move, pushed } from "../src/games/tiles/solver.js";
import { colours, findBoard } from "../src/games/tiles/board.js";
import { readBoard, settled, drawn, unmoved } from "../src/games/tiles/player.js";
import { encodePng } from "../src/executor/native/png.js";
import { runTiles, wantsTiles } from "../src/agent/native-tools/tiles.js";

test("a row pushed: each tile joins once, and the board in all four ways", () => {
  assert.deepEqual(pushed([1, 1, 1, 1]), [[2, 2, 0, 0], 8]); assert.deepEqual(pushed([2, 1, 1, 0]), [[2, 2, 0, 0], 4]);
  const b = [1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 3];
  assert.deepEqual(move(b, "left"), [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 3, 0, 0]);
  assert.deepEqual(move(b, "right"), [0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 3]);
  assert.deepEqual(move(b, "up"), [2, 0, 0, 1, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(move(b, "down"), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 0, 0, 3]);
});
test("a full game reaches the 2048 tile, and an over one has no way left", () => {
  assert.equal(bestWay([1, 2, 1, 2, 2, 1, 2, 1, 1, 2, 1, 2, 2, 1, 2, 1]), null);
  let n = 7, c = Array(16).fill(0); const chance = () => (n = (n * 48271) % 2147483647) / 2147483647;
  const come = () => { const f = c.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0); c[f[Math.floor(chance() * f.length)]] = chance() < 0.9 ? 1 : 2; };
  come(); come();
  for (let w; Math.max(...c) < 11 && (w = bestWay(c, 1));) { c = move(c, w); come(); }
  assert.ok(Math.max(...c) >= 10, `biggest ${2 ** Math.max(...c)}`);
});
const FRAME = [143, 130, 117], FREE = [116, 105, 89], TWO = [60, 53, 47];
test("the board in a picture: found by its frame, one colour for each place; none on another page", () => {
  const W = 735, H = 411, data = Buffer.alloc(W * H * 4, 40), put = (x0, y0, w, h, c) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) data.set([...c, 255], (y * W + x) * 4); };
  assert.equal(findBoard({ data: Buffer.alloc(W * H * 4, 40), width: W, height: H }), null);
  put(268, 105, 200, 200, FRAME); for (let i = 0; i < 16; i++) put(273 + (i % 4) * 49, 110 + Math.floor(i / 4) * 49, 44, 44, i === 5 ? TWO : FREE);
  const im = { data, width: W, height: H }, b = findBoard(im);
  assert.ok(Math.abs(b.left - 268) <= 1 && Math.abs(b.top - 105) <= 1 && Math.abs(b.side - 200) <= 2, JSON.stringify(b));
  assert.deepEqual(colours(im, b).map((c) => c[0]), Array.from({ length: 16 }, (_, i) => (i === 5 ? 60 : 116)));
});
test("after a push: exactly one new tile; a colour never seen is learned; anything else does not fit", () => {
  const known = [[FREE, 0], [TWO, 1], [[89, 74, 46], 2]], next = [4, ...Array(15).fill(0)], seen = [[150, 80, 43], TWO, ...Array(14).fill(FREE)];
  const r = settled(seen, next, known); assert.deepEqual(r.cells.slice(0, 3), [4, 1, 0]); assert.deepEqual(r.learned, [[[150, 80, 43], 4]]);
  assert.equal(settled([[150, 80, 43], ...Array(15).fill(FREE)], next, known), null, "no new tile yet"); assert.equal(settled([[150, 80, 43], TWO, TWO, ...Array(13).fill(FREE)], next, known), null);
});
test("the words, and how far", () => {
  assert.deepEqual(wantsTiles("Play 2048"), { until: 2048 }); assert.deepEqual(wantsTiles("play 2048 until you reach 4096"), { until: 4096 }); assert.deepEqual(wantsTiles("Hey Jarvis, play 2048 as far as you can"), { until: null });
  for (const w of ["How do I play 2048?", "What is 2048 minus 12", "Make a 2048 game", "Open a video of 2048"]) assert.equal(wantsTiles(w), null, w);
});
test("it opens the game when another page is in front, and says what it reached", async () => {
  const gone = [], x = { ax: async () => "", capture: async () => ({}), key: async () => "ok", page: async () => ({ url: "https://example.com" }) }, o = { rt: { engine: { x } }, front: async () => ({ name: "Safari" }), go: async (a) => { gone.push(a.url); return { app: "Safari" }; }, wait: async () => {}, back: async () => false };
  assert.match((await runTiles({ until: 2048 }, { ...o, play: async () => ({ cells: [11], biggest: 2048, moves: 900 }) })).text, /^ok: I made the 2048 tile in 900 moves/); assert.equal(gone.length, 1);
  assert.match((await runTiles({ until: 2048 }, { ...o, play: async () => ({ cells: [9], biggest: 512, moves: 9, lost: true }) })).text, /^error: the board can no longer be read/);
});
test("a won game goes on to the next tile and is never thrown away; one that is over is begun again", async () => {
  const run = async (until, buttons, seen) => {
    const hit = []; let open = buttons;
    const x = { capture: async () => ({}), key: async () => "ok", page: async () => ({ url: "https://play2048.co/" }), ax: async () => (open ? buttons : ""), op: async (_, a) => ({ left: a.index, top: 0, width: 0, height: 0 }), clickPoint: async (_, p) => { hit.push(p[0]); open = false; } }, goals = [];
    const r = await runTiles({ until }, { rt: { engine: { x } }, front: async () => ({ name: "Safari" }), wait: async () => {}, back: async () => false, play: async (_, _a, o) => { goals.push(o.until); return seen.shift(); } });
    return [hit, goals, r.text];
  };
  const [a, ga, ta] = await run(2048, "12 button Start Over\n13 button Keep Going", [{ cells: [11], biggest: 2048, moves: 0 }, { cells: [12], biggest: 4096, moves: 50 }]); assert.deepEqual([a, ga], [[13], [2048, 4096]]); assert.match(ta, /^ok: I made the 4096 tile in 50 moves/);
  const [b, , tb] = await run(null, "12 button Try Again", [{ cells: [12], biggest: 4096, moves: 50, over: true }]); assert.deepEqual(b, [12]); assert.match(tb, /^ok: The game is over after 50 moves/);
  const [c, goals, tc] = await run(2048, "", [{ cells: [11], biggest: 2048, moves: 0 }, { cells: [12], biggest: 4096, moves: 700 }]); assert.deepEqual([c, goals], [[], [2048, 4096]]); assert.match(tc, /4096 tile in 700 moves/);
});
test("a board without its tiles is a page still loading, not a game that is over", () => {
  assert.equal(drawn(Array(16).fill(0)), false); assert.equal(drawn([1, ...Array(15).fill(0)]), false); assert.equal(drawn([1, 0, 0, 2, ...Array(12).fill(0)]), true);
});

test("a key the page did not take is seen; a tile whose number cannot be read is taken from the board that was there", async () => {
  const known = [[FREE, 0], [TWO, 1]];
  assert.equal(unmoved([TWO, ...Array(15).fill(FREE)], [1, ...Array(15).fill(0)], known), true); assert.equal(unmoved([FREE, TWO, ...Array(14).fill(FREE)], [1, ...Array(15).fill(0)], known), false);
  const W = 735, H = 411, data = Buffer.alloc(W * H * 4, 40), put = (x0, y0, w, h, c) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) data.set([...c, 255], (y * W + x) * 4); }, tiles = { 0: [212, 206, 198], 1: [249, 216, 80], 5: TWO };
  put(268, 105, 200, 200, FRAME); for (let i = 0; i < 16; i++) put(273 + (i % 4) * 49, 110 + Math.floor(i / 4) * 49, 44, 44, tiles[i] ?? FREE);
  const x = { capture: async () => ({ png: encodePng({ data, width: W, height: H }) }), figures: async () => ({ text: [] }) }, board = [12, 11, 0, 0, 0, 1, ...Array(10).fill(0)];
  assert.equal(await readBoard(x, "Safari"), null, "2048 with a number nobody can read"); assert.deepEqual((await readBoard(x, "Safari", [[12, 11, ...Array(14).fill(0)]])).cells, board);
});

test("4096 and 8192 have the same pale colour and are told apart by their digits (a picture of the real page)", async () => {
  const { paleNumber } = await import("../src/games/tiles/board.js"), { decodePng } = await import("../src/executor/native/png.js"), { readFileSync } = await import("node:fs");
  const im = decodePng(readFileSync(new URL("./fixtures/2048-pale.png", import.meta.url))), b = { left: 0, top: 0, side: im.width };
  assert.deepEqual([12, 13, 15].map((i) => paleNumber(im, b, i)), [12, 13, null]);
});
