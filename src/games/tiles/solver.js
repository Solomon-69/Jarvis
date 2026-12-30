// 2048: which way to push. The board is 16 powers of two (0 empty, 1 = "2", 11 = "2048"), row by row. Every push is tried, and for each the new tile that
// may come (nine times in ten a 2), a few pushes deep; a board is worth more with free places, long orderly rows and equal neighbours.
const ROWS = 65536, left = new Uint16Array(ROWS), right = new Uint16Array(ROWS), worth = new Float32Array(ROWS);
const LOST = 200_000, FREE = 270, PAIRS = 700, ORDER = 47, ORDER_POW = 4, SUM = 11, SUM_POW = 3.5;
export const WAYS = ["up", "down", "left", "right"];

/** One row pushed to its start: [the row after, the points it brought]. */
export function pushed(row) {
  const t = row.filter(Boolean), out = [];
  let points = 0;
  for (let i = 0; i < t.length; i++) if (t[i] === t[i + 1] && t[i] < 15) { out.push(t[i] + 1); points += 2 ** (t[i] + 1); i++; } else out.push(t[i]);
  while (out.length < 4) out.push(0);
  return [out, points];
}
const pack = (r) => (r[0] << 12) | (r[1] << 8) | (r[2] << 4) | r[3], open = (n) => [n >> 12, (n >> 8) & 15, (n >> 4) & 15, n & 15];
let made = false;
function tables() {
  if (made) return;
  made = true;
  for (let n = 0; n < ROWS; n++) {
    const r = open(n);
    left[n] = pack(pushed(r)[0]);
    right[n] = pack(pushed([...r].reverse())[0].reverse());
    let sum = 0, free = 0, pairs = 0, up = 0, down = 0, run = 0, before = 0;
    for (const v of r) { sum += v ** SUM_POW; if (!v) free++; else { if (v === before) run++; else if (run) { pairs += 1 + run; run = 0; } before = v; } }
    if (run) pairs += 1 + run;
    for (let i = 1; i < 4; i++) { const a = r[i - 1] ** ORDER_POW, b = r[i] ** ORDER_POW; if (r[i - 1] > r[i]) up += a - b; else down += b - a; }
    worth[n] = LOST + FREE * free + PAIRS * pairs - ORDER * Math.min(up, down) - SUM * sum;
  }
}
const turn = (b) => { const o = [0, 0, 0, 0]; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[j] |= ((b[i] >> (12 - 4 * j)) & 15) << (12 - 4 * i); return o; };
const value = (b) => { const t = turn(b); let s = 0; for (let i = 0; i < 4; i++) s += worth[b[i]] + worth[t[i]]; return s; };
function push(b, way) {
  if (way > 1) return b.map((r) => (way === 2 ? left[r] : right[r]));
  return turn(turn(b).map((r) => (way === 0 ? left[r] : right[r])));
}
const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
function best(b, depth, chance, seen) {
  let top = 0;
  for (let w = 0; w < 4; w++) { const n = push(b, w); if (!same(n, b)) top = Math.max(top, after(n, depth, chance, seen)); }
  return top;
}
function after(b, depth, chance, seen) {
  if (depth <= 0 || chance < 0.0005) return value(b);
  const key = `${b[0]},${b[1]},${b[2]},${b[3]},${depth}`, known = seen.get(key);
  if (known !== undefined) return known;
  const free = [];
  for (let i = 0; i < 4; i++) for (let s = 0; s < 16; s += 4) if (!((b[i] >> s) & 15)) free.push([i, s]);
  let sum = 0;
  for (const [i, s] of free) for (const [v, p] of [[1, 0.9], [2, 0.1]]) { const n = [...b]; n[i] |= v << s; sum += p * best(n, depth - 1, (chance * p) / free.length, seen); }
  const r = sum / free.length;
  seen.set(key, r);
  return r;
}

const rows = (cells) => [0, 4, 8, 12].map((i) => pack(cells.slice(i, i + 4)));
/** The board after a push, before the new tile comes; the same board when that push does nothing. */
export function move(cells, way) { tables(); return push(rows(cells), WAYS.indexOf(way)).flatMap(open); }
/** The best way to push, or null when the game is over. */
export function bestWay(cells, depth = new Set(cells).size > 9 ? 3 : 2) {
  tables();
  const b = rows(cells), seen = new Map();
  let top = -1, way = null;
  for (let w = 0; w < 4; w++) { const n = push(b, w); if (same(n, b)) continue; const v = after(n, depth, 1, seen); if (v > top) { top = v; way = WAYS[w]; } }
  return way;
}
