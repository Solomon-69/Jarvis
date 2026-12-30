// Plays 2048 in the real window. The rules say what each push gives, so a picture only has to show the one tile that is new; the colour of a tile
// seen for the first time is learned from the push that made it. Numbers are read (slowly) only at the start and when something does not fit.
import { area, colours, findBoard, picture } from "./board.js";
import { bestWay, move } from "./solver.js";

const WIDTH = 735, READ_WIDTH = 1470, SEEN_MS = 1500, POLL_MS = 12, FAR = 34, FITS = 18, SMALL = 14, AGAIN = 3;
/** What cannot be read by its number: the free place and the small ones, on the dark and on the light page. From 16 on the number is read: 256 and 512
 *  have nearly the same colour. */
const DARK = [[[116, 105, 89], 0], [[60, 53, 47], 1], [[89, 74, 46], 2], [[134, 88, 45], 3]], LIGHT = [[[205, 193, 180], 0], [[238, 228, 218], 1], [[237, 224, 200], 2], [[242, 177, 121], 3]];
const off = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
const nearest = (known, c, far = FAR) => { let top = null, d = far; for (const [k, v] of known) { const o = off(k, c); if (o < d) { d = o; top = v; } } return top; };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** A live board always holds two tiles or more: with fewer the page is still drawing them. */
export const drawn = (cells) => cells.filter(Boolean).length > 1;

/** The whole board by its numbers: { cells, known } or null. */
export async function readBoard(x, app) {
  const im = await picture(x, app, READ_WIDTH), b = findBoard(im);
  if (!b) return null;
  const seen = colours(im, b), sum = (k) => k.reduce((s, [c]) => s + Math.min(...seen.map((q) => off(c, q))), 0);
  const small = [...(sum(DARK) <= sum(LIGHT) ? DARK : LIGHT)], known = [...small], cells = [];
  for (const [i, c] of seen.entries()) {
    let v = nearest(small, c, SMALL);
    if (v === null) {
      const said = (await x.figures(app, [area(im, b, i)]).catch(() => null))?.text?.map((l) => Number(String(l.text).replace(/\D/g, ""))) ?? [], n = said.find((s) => s >= 2 && Number.isInteger(Math.log2(s)));
      if (!n) return null;
      known.push([c, v = Math.log2(n)]);
    }
    cells.push(v);
  }
  return drawn(cells) ? { cells, known } : null;
}

/** The board once the push has settled: `next` with one new tile in it; "same" when nothing moved; null when it does not fit. */
export function settled(seen, next, known) {
  let fresh = -1, value = 0;
  const learned = [];
  for (let i = 0; i < 16; i++) {
    const mine = known.filter(([, k]) => k === next[i]);
    if (mine.some(([c]) => off(c, seen[i]) < FITS)) continue;
    const v = nearest(known, seen[i]);
    if (next[i] === 0 && (v === 1 || v === 2) && fresh < 0) { fresh = i; value = v; continue; }
    if (!mine.length && next[i] > 3 && !(v < 4 && v !== null)) { learned.push([seen[i], next[i]]); continue; }
    return null;
  }
  return fresh < 0 ? null : { cells: next.map((v, i) => (i === fresh ? value : v)), learned };
}

/** Plays until the game is over, `stop()` says so or `until` (a number, as 2048) stands there. To { cells, biggest, moves, over, lost: true when the board could no longer be read }. */
export async function playTiles(x, app, { stop = () => false, until = Infinity, say = () => {}, pause = wait, now = Date.now } = {}) {
  let r = await readBoard(x, app), moves = 0, again = 0;
  const end = (more) => ({ cells: r?.cells ?? null, biggest: r ? 2 ** Math.max(...r.cells) : 0, moves, ...more });
  if (!r) return end({ lost: true });
  while (!stop()) {
    if (2 ** Math.max(...r.cells) >= until) return end({});
    const way = bestWay(r.cells);
    if (!way) return end({ over: true });
    const next = move(r.cells, way);
    await x.key(app, way);
    let got = null, before = null;
    for (const late = now() + SEEN_MS; !got && now() < late && !stop();) {
      const im = await picture(x, app, WIDTH), b = findBoard(im), seen = b && colours(im, b), s = seen && settled(seen, next, r.known);
      if (s && (!s.learned.length || (before && before.every((c, i) => off(c, seen[i]) < 6)))) got = s; else await pause(POLL_MS); // a new colour only when it stands still
      before = seen;
    }
    if (got) { r = { cells: got.cells, known: [...r.known, ...got.learned] }; moves++; again = 0; say(moves, r.cells); continue; }
    if (stop()) break;
    if (++again > AGAIN) return end({ lost: true });
    const fresh = await readBoard(x, app);
    if (fresh) r = fresh; else await pause(400);
  }
  return end({ stopped: true });
}
