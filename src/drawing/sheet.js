// The whiteboard in the user's tab, in numbers only: where the next drawing goes, and how the view gets there in one smooth movement.
// Nothing here touches the screen, so every rule is tested (test/draw-sheet.test.js).
// A view { sx, sy, k }: a point x, y of the whiteboard lies on the screen at (x + sx) * k, (y + sy) * k. `k`: the zoom.

const GAP = 80, LEAST = 0.1, MOST_STEP = 10; // between two drawings; Excalidraw's smallest zoom; the most one turn of the wheel zooms (in hundredths)
/** What of the window the page's bars and tools cover: the picture is laid beside them. Safari's own bars count at the top. */
export const EDGE = { top: 176, left: 236, right: 16, bottom: 16 };
/** So much white lies round the drawing that is being made, on the screen: it hides the frame Excalidraw puts round what has just come in. */
export const RIM = 12;

/**
 * What lies on the whiteboard, from Excalidraw's clipboard text: Jarvis's drawings (their ground carries a note), the box round everything else,
 * and how long the text is. null when it is no such text. Runs inside JXA too: nothing from outside.
 */
export function gistOf(text) {
  let all; try { all = JSON.parse(text); } catch { return null; }
  if (!all || all.type !== "excalidraw/clipboard" || !Array.isArray(all.elements)) return null;
  const boxes = [], drawings = [], probes = [], lots = [];
  for (const e of all.elements) {
    const note = e.customData && e.customData.jarvis;
    if (note && note.probe) { probes.push({ id: note.probe, x: e.x + e.width / 2, y: e.y + e.height / 2 }); continue; }
    let x0 = 0, y0 = 0, x1 = e.width || 0, y1 = e.height || 0;
    if (Array.isArray(e.points)) for (const p of e.points) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const b = { x: e.x + x0, y: e.y + y0, w: x1 - x0, h: y1 - y0 };
    if (note && note.lot) lots.push({ id: note.lot, x: b.x, y: b.y });
    if (note && note.id) drawings.push({ id: note.id, x: b.x, y: b.y, w: b.w, h: b.h }); else boxes.push(b);
  }
  let other = null;
  for (const b of boxes) {
    const mx = b.x + b.w / 2, my = b.y + b.h / 2;
    if (drawings.some((d) => mx >= d.x - 12 && mx <= d.x + d.w + 12 && my >= d.y - 12 && my <= d.y + d.h + 12)) continue; // a stroke of one of them
    other = other ? { x0: Math.min(other.x0, b.x), y0: Math.min(other.y0, b.y), x1: Math.max(other.x1, b.x + b.w), y1: Math.max(other.y1, b.y + b.h) } : { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h };
  }
  return { count: all.elements.length, size: text.length, drawings, probes, lots, other: other && { x: other.x0, y: other.y0, w: other.x1 - other.x0, h: other.y1 - other.y0 } };
}

const meets = (a, b, gap) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** Is this place still free? */
export const isFree = (there, slot) => ![...there.drawings, there.other].some((b) => b && meets(b, slot, 0));

/** Jarvis's drawings in rows, as they stand: those whose tops are about level belong together. */
function rowsOf(drawings) {
  const rows = [];
  for (const d of [...drawings].sort((a, b) => a.y - b.y)) {
    const row = rows.find((r) => Math.abs(r[0].y - d.y) < GAP);
    if (row) row.push(d); else rows.push([d]);
  }
  return rows.map((r) => r.sort((a, b) => a.x - b.x));
}

/**
 * Where the next drawing goes: beside the others with the same space between them, tops level, rows starting under each other, in a block about as
 * wide as it is high (1 2 / 3 4, then 5 6). Nothing that lies there already is moved or covered.
 */
export function slotFor({ drawings = [], other = null } = {}, size) {
  const taken = other ? [...drawings, other] : drawings, free = (s) => !taken.some((t) => meets(s, t, GAP - 1));
  const at = (x, y) => ({ x: Math.round(x), y: Math.round(y), w: size.w, h: size.h });
  if (!drawings.length) return other ? at(other.x + other.w + GAP, other.y) : at(0, 0);
  const rows = rowsOf(drawings), left = Math.min(...drawings.map((d) => d.x)), after = (r) => at(r.at(-1).x + r.at(-1).w + GAP, r[0].y);
  const wide = Math.max(2, Math.ceil(Math.sqrt(drawings.length + 1)));
  for (const r of rows) { if (r.length >= wide) continue; const s = after(r); if (free(s)) return s; }
  let below = at(left, Math.max(...drawings.map((d) => d.y + d.h)) + GAP);
  if (!free(below)) below = at(left, Math.max(...taken.map((t) => t.y + t.h)) + GAP);
  return below;
}

/** The view from two marks laid at known points of the screen: `a`, `b` = { X, Y, x, y }. */
export function viewOf(a, b) {
  const k = ((b.X - a.X) / (b.x - a.x) + (b.Y - a.Y) / (b.y - a.y)) / 2;
  return Number.isFinite(k) && k > 0 ? { k, sx: a.X / k - a.x, sy: a.Y / k - a.y } : null;
}
export const onScreen = (v, p) => ({ X: (p.x + v.sx) * v.k, Y: (p.y + v.sy) * v.k });

/** The part of a window (x, y, w, h on the screen) a picture can lie in. */
export const areaOf = (win) => ({ X: win.x + EDGE.left, Y: win.y + EDGE.top, W: Math.max(120, win.w - EDGE.left - EDGE.right), H: Math.max(120, win.h - EDGE.top - EDGE.bottom) });
/** The zoom at which a box fits that part, never above full size. */
export const zoomFor = (box, area) => Math.max(LEAST, Math.min(1, (area.W - 2 * RIM) / box.w, (area.H - 2 * RIM) / box.h));
/** The view with a box in the middle of that part. */
export function viewFor(box, area, k = zoomFor(box, area)) {
  return { k, sx: (area.X + area.W / 2) / k - box.x - box.w / 2, sy: (area.Y + area.H / 2) / k - box.y - box.h / 2 };
}
/** The box round all of these. */
export function around(boxes) {
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

/** What Excalidraw makes of one turn of the wheel with Command held, `d` in points, the pointer at `at`: that point stays where it is. */
export function zoomed(v, d, at) {
  const step = Math.sign(d) * Math.min(Math.abs(d), MOST_STEP);
  const k = Math.min(30, Math.max(LEAST, Math.round((v.k - step / 100 - Math.log10(Math.max(1, v.k)) * Math.sign(d) * Math.min(1, Math.abs(d) / 20)) * 1e6) / 1e6));
  return { k, sx: v.sx + at.X / k - at.X / v.k, sy: v.sy + at.Y / k - at.Y / v.k };
}
/** And without Command: the sheet moves against the wheel. */
export const rolled = (v, dx, dy) => ({ ...v, sx: v.sx - dx / v.k, sy: v.sy - dy / v.k });

/** Did the page go clearly the other way? `from`: the view before, `plan`: where it should stand now, `got`: where it stands. */
export function wentBack(from, plan, got) {
  const way = (v) => [(v.sx - from.sx) * from.k, (v.sy - from.sy) * from.k, (v.k - from.k) * 1000], a = way(plan), b = way(got);
  const all = a.reduce((n, x) => n + x * x, 0);
  return all > 0 && a.reduce((n, x, i) => n + x * b[i], 0) < -0.3 * all;
}

const ease = (t) => t * t * (3 - 2 * t);
/**
 * The turns of the wheel that take one view to another in one smooth movement, and the view they end at. Each: [dx, dy, zoom?]. Only whole points
 * and whole hundredths can be turned, so the end differs from the wish by less than one point and is never larger than wished.
 */
export function glide(from, to, at, steps = 40) {
  const turns = []; let v = from;
  const centre = (w) => ({ x: at.X / w.k - w.sx, y: at.Y / w.k - w.sy }), a = centre(from), b = centre(to);
  const nearest = (k, most) => {
    let best = 0, off = Math.abs(v.k - k) + (most && v.k > k + 1e-6 ? 9 : 0);
    for (let d = -MOST_STEP; d <= MOST_STEP; d++) { const n = zoomed(v, d, at).k, o = Math.abs(n - k) + (most && n > k + 1e-6 ? 9 : 0); if (o < off - 1e-9) { best = d; off = o; } }
    return best;
  };
  const turn = (d) => { if (d) { turns.push([0, d, true]); v = zoomed(v, d, at); } };
  const move = (c) => {
    const now = centre(v), dx = Math.round((c.x - now.x) * v.k), dy = Math.round((c.y - now.y) * v.k);
    if (dx || dy) { turns.push([dx, dy]); v = rolled(v, dx, dy); }
  };
  const still = Math.abs(from.k - to.k) < 0.005 && Math.abs((a.x - b.x) * to.k) < 0.75 && Math.abs((a.y - b.y) * to.k) < 0.75;
  if (still) return { turns, view: v };
  for (let i = 1; i <= steps; i++) {
    const t = ease(i / steps), k = from.k * (to.k / from.k) ** t;
    // The middle goes as the zoom goes: seen on the screen the way is then even, also when it comes from far.
    const s = Math.abs(to.k - from.k) < 1e-6 ? t : (1 / k - 1 / from.k) / (1 / to.k - 1 / from.k);
    turn(nearest(k));
    move({ x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s });
  }
  for (let i = 0; i < 60; i++) { const d = nearest(to.k, true); if (!d) break; turn(d); }
  move(b);
  return { turns, view: v };
}
