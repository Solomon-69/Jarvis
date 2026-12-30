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

// 4096 and 8192 have the very same pale grey, and a number that can hardly be seen (30 Dec 2026): told apart by the shape of its digits.
const SHAPES = { 12: "011011101110001011101010100101001110101110110110111010110110100101101010011011110000010001000110", 13: "111001101110011010111110101110111110001010100011101100101110011010110010010011100110001001001111" };
const INK = 9, COLS = 16, ROWS = 6, ALIKE = 0.3, APART = 0.1; // in a wide window the picture is half as sharp: 0.14 to 0.25 for the right one, 0.32 to 0.47 for the other
/** The digits of a pale place as a small pattern of 0 and 1 within their own edges, or null when there are none. */
export function digits(im, b, i) {
  const n = im.data.length / (im.width * im.height), p = place(b, i), px = (x, y) => im.data[(Math.round(y) * im.width + Math.round(x)) * n], at = [];
  for (let y = Math.ceil(p.y + p.s * 0.25); y < p.y + p.s * 0.75; y++) for (let x = Math.ceil(p.x + p.s * 0.1); x < p.x + p.s * 0.9; x++) if (px(p.x + p.s * 0.06, y) - px(x, y) > INK) at.push([x, y]);
  if (at.length < 20) return null;
  const xs = at.map((a) => a[0]), ys = at.map((a) => a[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 + 1, h = Math.max(...ys) - y0 + 1, full = Array(COLS * ROWS).fill(0);
  for (const [x, y] of at) full[Math.floor(((y - y0) / h) * ROWS) * COLS + Math.floor(((x - x0) / w) * COLS)]++;
  return full.map((v) => (v > (w * h) / (COLS * ROWS) / 2 ? "1" : "0")).join("");
}
/** 12 for 4096, 13 for 8192, null for anything else. */
export function paleNumber(im, b, i, known = SHAPES) {
  const d = digits(im, b, i), miss = (s) => [...s].filter((v, k) => v !== d[k]).length / s.length;
  const best = d && Object.entries(known).map(([v, s]) => [Number(v), miss(s)]).sort((a, c) => a[1] - c[1]);
  return best && best[0][1] < ALIKE && best[1][1] - best[0][1] > APART ? best[0][0] : null;
}
