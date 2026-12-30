// The board of 2048 in a picture of the window: where it is, and one colour for each of its 16 places. The page has no text for the tiles.
import { decodePng } from "../../executor/native/png.js";

const LEAST = 0.2, MOST = 0.9, GAP = 0.0235; // the frame between the tiles, as a part of the board
const SHADE = 160; // how far the frame may be from its own colour, beside bright tiles that glow; the page behind it is about 300 away
const HIGH = 0.2; // where a tile's colour is taken: above its number, but as deep as can be, because a new tile grows from its middle (about 65 ms sooner than at 0.11, 30 Dec 2026)
const near = (a, b, far) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < far;

/** { left, top, side } of the board, by the gap between its two middle columns: from the middle of the window the frame's colour runs up and down to
 *  its edges, then in the middle gap to both sides. Tiles throw shadows and light on it, so it is only about the same colour. Null when there is none. */
export function findBoard(im) {
  const n = im.data.length / (im.width * im.height), px = (x, y) => { const i = (y * im.width + x) * n; return [im.data[i], im.data[i + 1], im.data[i + 2]]; };
  const x = Math.round(im.width / 2), y = Math.round(im.height / 2), frame = px(x, y);
  const run = (at, length, from) => { let a = from, b = from; while (a > 0 && near(at(a - 1), frame, SHADE)) a--; while (b < length - 1 && near(at(b), frame, SHADE)) b++; return { from: a, to: b, length: b - a }; };
  const v = run((i) => px(x, i), im.height, y), mid = Math.round((v.from + v.to) / 2), h = run((i) => px(i, mid), im.width, x);
  if (v.length < im.height * LEAST || v.length > im.height * MOST || Math.abs(h.length - v.length) > v.length * 0.04) return null;
  return { left: h.from, top: v.from, side: v.length };
}

const place = (b, i) => { const s = (b.side * (1 - 5 * GAP)) / 4, step = s + b.side * GAP; return { x: b.left + b.side * GAP + (i % 4) * step, y: b.top + b.side * GAP + Math.floor(i / 4) * step, s }; };
/** The colour of each place, above its number. */
export function colours(im, b) {
  const n = im.data.length / (im.width * im.height);
  return Array.from({ length: 16 }, (_, i) => { const p = place(b, i), at = (Math.round(p.y + p.s * HIGH) * im.width + Math.round(p.x + p.s * 0.5)) * n; return [im.data[at], im.data[at + 1], im.data[at + 2]]; });
}
/** One place as a part of the window, for reading its number. */
export const area = (im, b, i) => { const p = place(b, i); return [p.x / im.width, p.y / im.height, (p.x + p.s) / im.width, (p.y + p.s) / im.height]; };
export const picture = async (x, app, width) => decodePng((x.glance && width < 1000 ? await x.glance(app, width) : await x.capture(app, false, width)).png);
