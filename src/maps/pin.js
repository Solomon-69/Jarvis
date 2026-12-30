// {pin: [lat, lon]}: a place on the small map of a game page, computed instead of searched for. The coasts in a picture of the map tell which part
// of the world it shows (world/view.js); one turn of the wheel doubles Google's world about the pointer; so the wheel is turned over the place
// itself, the coasts are looked at once more half way, and the click lands where the coordinates are. A place in the water is moved to the nearest land.
import { decodePng } from "../executor/native/png.js";
import { isLand, onLand } from "./world/land.js";
import { findView, isWater, placeAt, pointOf, samplesOf } from "./world/view.js";

const LEVEL = 8, HALFWAY = [5, 7], CENTRED = 4, TURN_MS = 290, GROW_MS = 320, AGAIN_MS = 560, SEEN_MS = 90, LOAD_MS = 7000, KM_PER_DEGREE = 111.2;
// TURN_MS: the map leaves out a turn of the wheel that comes too soon after the last one (29 Dec 2026: with 140 ms between them the fourth or fifth was lost, and the pin
// stood where nobody had asked for it).
const OPEN = 0.3; // of the window: the small map is a sixth of it, the open one more than a half
const WORLDS = [512, 1024, 2048, 4096, 8192];
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Google's zoom is whole numbers: a world measured as 1022 points is 1024. */
const whole = (size) => 256 * 2 ** Math.round(Math.log2(size / 256));

/** Inhabited islands too thin for the land map's 5 km, with street pictures: a place there stays where it is. */
const COAST = 0.02;
const THIN = [[-15.12, -147.65], [48.04, -4.85], [-16.06, -145.62], [-14.96, -147.64], [4.23, 73.54], [-0.62, 73.09], [4.42, 73.5], [3.94, 73.49], [5.1, 73.07], [-0.69, 73.15], [59.98, 19.95], [54.32, 10.99]];
const SAME_KM = 9;
const kmApart = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos(a[0] * Math.PI / 180)) * KM_PER_DEGREE;

/** The place itself, or the nearest land to it within about 300 km. */
export function onLandNear(lat, lon) {
  if (isLand(lat, lon) || THIN.some((p) => kmApart(p, [lat, lon]) < SAME_KM)) return { lat, lon, moved: 0 };
  const to = onLand(lat, lon);
  return to ? { lat: to.lat, lon: to.lon, moved: Math.max(1, Math.round(to.moved)) } : { lat, lon, moved: 0, sea: true };
}

/** The coordinates of a pin step, or an error that says what is missing. */
export function coordinates(pin) {
  const num = (v) => (v === null || v === undefined || String(v).trim() === "" ? NaN : Number(v));
  const [lat, lon] = Array.isArray(pin) ? pin.map(num) : pin && typeof pin === "object" ? [num(pin.lat), num(pin.lon ?? pin.lng)] : String(pin ?? "").trim().split(/[,\s]+/).map(num);
  if (!(Math.abs(lat) <= 85 && Math.abs(lon) <= 180)) throw new Error("pin needs latitude and longitude: {pin: [48.85, 2.35]}");
  return { lat, lon };
}

/** Where the game's map lies in the window: the last map of the page (the first is the street picture). */
async function boxOf(x, app) {
  const at = String(await x.ax(app)).split("\n").map((l) => /^\s*(\d+) map\b/.exec(l)?.[1]).filter(Boolean).map(Number).at(-1);
  if (at === undefined) throw new Error("there is no map on this page");
  const [e, w] = await Promise.all([x.op("element", { app, index: at }, 3000), x.windowFrame(app)]);
  if (!(e.width > 0)) throw new Error("the map could not be measured");
  return { left: Math.round(e.left - w.x), top: Math.round(e.top - w.y), width: Math.floor(e.width), height: Math.floor(e.height), window: w.width };
}

/** Straight to the page: a press by its element does nothing on a drawn map. */
async function press(x, app, box, at) { const w = await x.windowFrame(app); await x.clickPoint(app, [w.x + box.left + at.x, w.y + box.top + at.y]); }

/** Its box once it has stopped growing: it was measured half grown on every first pin of a round, and no coast fitted. */
async function grown(x, app) {
  let was = await boxOf(x, app);
  for (let i = 0; i < 12; i++) {
    await sleep(90);
    const now = await boxOf(x, app);
    if (now.width === was.width && now.height === was.height && now.top === was.top && (now.width > now.window * OPEN || i > 4)) return now;
    was = now;
  }
  return was;
}

/** The map's own part of a picture of the window, as points of water and land. */
async function seen(x, app, box) {
  const shot = await x.capture(app, false, box.window); const im = decodePng(shot.png), c = im.data.length / (im.width * im.height), { width: w, height: h } = box, data = Buffer.alloc(w * h * c);
  for (let y = 0; y < h; y++) im.data.copy(data, y * w * c, ((y + box.top) * im.width + box.left) * c, ((y + box.top) * im.width + box.left + w) * c);
  return samplesOf({ data, width: w, height: h, channels: c });
}

const RING = [16, 24, 34, 46], AROUND = Array.from({ length: 24 }, (_, i) => (i / 24) * 2 * Math.PI), WET = 0.9, TALL = 60, WIDE_PIN = 24;
/** Whether the place under a pin is water in the picture although the land map has land there: then the view was wrong, and the pin stands somewhere else.
 *  (Solomon, 29 Dec 2026: "near the Catalan coast", and the pin stood between Valencia and Mallorca.) `ring`: [[water in the picture, land in the land map]]. */
export function standsWrong(ring) {
  const land = ring.filter(([, land]) => land).length;
  return ring.length >= 20 && land / ring.length >= 0.5 && ring.filter(([wet, land]) => wet && land).length / land >= WET;
}

const photo = async (x, app, box) => decodePng((await x.capture(app, false, box.window)).png);
/** What a picture of the window shows round a point, beside what should be there. The pin itself, drawn above its tip, is left out. */
function ringAt(im, box, view, at) {
  const c = im.data.length / (im.width * im.height), k = im.width / box.window, out = [];
  for (const r of RING) for (const a of AROUND) {
    const px = at.x + r * Math.cos(a), py = at.y + r * Math.sin(a);
    if (px < 1 || py < 1 || px > box.width - 2 || py > box.height - 2 || (Math.abs(px - at.x) < WIDE_PIN && py < at.y + 4 && py > at.y - TALL)) continue;
    const i = (Math.floor((py + box.top) * k) * im.width + Math.floor((px + box.left) * k)) * c, p = placeAt(view, px, py);
    out.push([isWater(im.data[i], im.data[i + 1], im.data[i + 2]), isLand(p.lat, p.lon)]);
  }
  return out;
}

/** A map without any coast: nothing to go by (or not drawn at all: 29 Dec 2026, blue from edge to edge, and yet "recognised" with 0.96). */
export function blank(samples) {
  let wet = 0; const n = samples.length / 3;
  for (let i = 2; i < samples.length; i += 3) if (samples[i] === 1) wet++;
  return wet < n * COAST || wet > n * (1 - COAST);
}

/** The view with Google's exact size, its corner fitted to that. */
function exact(samples, box, view) {
  const size = whole(view.size), k = size / view.size, cx = box.width / 2, cy = box.height / 2;
  const fitted = findView(samples, { width: box.width, height: box.height, near: { x: (view.x + cx) * k - cx, y: (view.y + cy) * k - cy, size }, fixed: true, sure: 0.85 });
  return fitted ?? { ...view, x: (view.x + cx) * k - cx, y: (view.y + cy) * k - cy, size };
}

/** Sets the pin, and looks whether it stands where it should: one in the water that belongs on land is set again from a map seen afresh. */
export async function placePin(x, app, step, how = {}) {
  for (let turn = 0; ; turn++) {
    const { said, wrong } = await setPin(x, app, step, how);
    if (!wrong) return said;
    how.log?.(`pin: it stood in the water instead of on land, ${turn ? "again" : "so it is set once more"}`);
    if (turn) throw new Error("the pin stood in the water, not at the place asked for, and was not guessed: pin again");
  }
}

const PIN_WIDE = 11, PIN_TALL = 34, CHANGED = 0.3, ASIDE = 90, TRIES = 6;
/** What the map shows just above a point, where a pin would stand. */
function above(im, box, at) {
  const c = im.data.length / (im.width * im.height), k = im.width / box.window, out = [];
  for (let dy = 6; dy < PIN_TALL; dy += 2) for (let dx = -PIN_WIDE; dx <= PIN_WIDE; dx += 2) {
    const i = (Math.floor((at.y + box.top - dy) * k) * im.width + Math.floor((at.x + box.left + dx) * k)) * c;
    out.push(im.data[i] ?? 0, im.data[i + 1] ?? 0, im.data[i + 2] ?? 0);
  }
  return out;
}
/** Whether something new stands there: a third of the points in another colour. */
export function appeared(before, after) {
  let n = 0;
  for (let i = 0; i < before.length; i += 3) if (Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1]) + Math.abs(before[i + 2] - after[i + 2]) > 60) n++;
  return n / (before.length / 3) >= CHANGED;
}
/** Looks until the pin stands there, at the latest after AGAIN_MS; the picture it was seen on, or null. Until 30 Dec 2026 every press waited that long, also when the pin was there at once. */
async function standsNow(x, app, box, at, was) {
  for (const end = Date.now() + AGAIN_MS; ;) {
    await sleep(Math.min(SEEN_MS, Math.max(0, end - Date.now())));
    const im = await photo(x, app, box);
    if (appeared(was, above(im, box, at))) return im;
    if (Date.now() >= end) return null;
  }
}
/** Clicks until the pin is seen to stand at the point. The page's button GUESS says nothing about it: the click that opens the map has already set a pin
 *  somewhere, and one lost click left it there, 13,594 km from the place that had been found (29 Dec 2026). */
async function setDown(x, app, box, at, { stop = () => {}, log = () => {} } = {}) {
  let was = above(await photo(x, app, box), box, at);
  for (let i = 1; i <= TRIES; i++) {
    stop();
    const pressed = Date.now();
    await press(x, app, box, at);
    const im = await standsNow(x, app, box, at, was);
    if (im) { log(`pin: pressed ${i} times, seen ${Date.now() - pressed} ms after the last`); return im; }
    if (i === 3) { // perhaps it stands there already: set aside once, then back
      await press(x, app, box, { x: at.x > box.width / 2 ? at.x - ASIDE : at.x + ASIDE, y: Math.max(40, Math.min(box.height - 60, at.y)) });
      await sleep(AGAIN_MS);
      was = above(await photo(x, app, box), box, at);
    }
  }
  throw new Error("the map did not take the pin, so nothing was guessed: pin again");
}

/** What the open map shows, per hand: known from one step to the next within a round, so that nothing has to be recognised twice. */
const views = new WeakMap();
/** A new round has a map of its own. */
export const forgetView = (x) => views.delete(x);
const MOVES = 8, SMALLEST = 1024; // Google's map does not get smaller than what fills its box
const doubled = (view, at) => ({ size: view.size * 2, x: (view.x + at.x) * 2 - at.x, y: (view.y + at.y) * 2 - at.y });
const halved = (view, at) => ({ size: view.size / 2, x: (view.x + at.x) / 2 - at.x, y: (view.y + at.y) / 2 - at.y });
const zoomOf = (view) => Math.round(Math.log2(view.size / 256));
const STREETS = 14, NEAR_STEPS = 4;
/** How close a pin by coordinates is set when the map is open already: as close as it stands when the place is in it, or no more than NEAR_STEPS turns
 *  outside; anywhere else at `level`. (Until 30 Dec 2026 the map went out to zoom 8 from every street it showed.) */
export const levelFor = (level, here, inside) => (here > level && here - inside <= NEAR_STEPS ? here : level);
const FOOT = 24; // the line of small print along the bottom: the wheel and a click do nothing there, and Sydney lay under it (29 Dec 2026)
const within = (box, p) => p.x > 4 && p.y > 4 && p.x < box.width - 4 && p.y < box.height - FOOT;
/** The point of the map nearest to a place that the wheel reaches, and the one across from it. */
const nearest = (box, p, edge = 30) => ({ x: Math.min(box.width - edge, Math.max(edge, p.x)), y: Math.min(box.height - FOOT - edge, Math.max(edge, p.y)) });
const across = (box, p) => ({ x: p.x < 60 || p.x > box.width - 60 ? box.width - p.x : p.x, y: p.y < 60 || p.y > box.height - 60 - FOOT ? box.height - p.y : p.y });

/** A map that stays blank comes back when the page is loaded anew; the round, its points and its clock stay as they are (tried 29 Dec 2026). */
async function loadedAnew(x, app, stop) {
  const line = String(await x.ax(app)).split("\n").find((l) => /^\s*\d+ button\b.*\breload/i.test(l)), button = Number(/^\s*(\d+)/.exec(line ?? "")?.[1]);
  if (!button) return false;
  stop();
  await x.click(app, button);
  await sleep(LOAD_MS);
  stop();
  return true;
}

/** Turns the wheel over a place until the map shows it at `level`. `stay`: a map open closer than that at the place already is left as it is. */
async function reach(x, app, to, level, { signal, centre = false, again = false, stay = false } = {}) {
  const stop = () => { if (signal?.aborted) throw signal.reason ?? new Error("aborted"); };
  let box = await boxOf(x, app);
  const inside = (p) => within(box, p);
  const turn = async (at, way) => { stop(); await x.scroll(app, [box.left + at.x, box.top + at.y], way, 0.1); await sleep(TURN_MS); };
  // A click on the small map opens it at once and it stays open (measured: 0.3 s; the wheel or a drag over it left it small). It sets a pin somewhere, which is moved below.
  for (let i = 0; i < 3 && box.width < box.window * OPEN; i++) { stop(); await press(x, app, box, { x: box.width / 2, y: box.height / 2 }); box = await grown(x, app); }
  let view = null, checked = 0;
  const was = views.get(x);
  if (was && was.box.width === box.width && was.box.height === box.height) { // seen a moment ago: out until the place is in it, then in
    const mid = { x: box.width / 2, y: box.height / 2 };
    for (view = was.view; view.size > SMALLEST * 4 && ((!stay && view.size > 256 * 2 ** level) || !inside(pointOf(view, to.lat, to.lon, box.width))); view = halved(view, mid)) await turn(mid, "down");
    if (!inside(pointOf(view, to.lat, to.lon, box.width))) { view = null; for (let i = 0; i < 3; i++) await turn(mid, "down"); await sleep(GROW_MS); }
    else if (stay) { level = levelFor(level, zoomOf(was.view), zoomOf(view)); checked = HALFWAY.filter((z) => z <= zoomOf(view)).length; } // its size is known: no coast to look for among streets
  }
  views.delete(x);
  for (let i = 0; i < 5 && !view; i++) {
    if (i > 1) for (let k = 0; k < 4; k++) // the second look only gives the map time to draw itself
      await turn({ x: box.width / 2, y: box.height / 2 }, "down");
    if (i) box = await grown(x, app);
    const s = await seen(x, app, box), found = !blank(s) && findView(s, { width: box.width, height: box.height, sizes: WORLDS });
    if (found) view = exact(s, box, found);
  }
  const known = Date.now();
  if (!view && !again && await loadedAnew(x, app, stop)) return reach(x, app, to, level, { signal, centre, again: true });
  if (!view) throw new Error("the map could not be recognised: zoom it out until coasts are to be seen, then again");
  let at = pointOf(view, to.lat, to.lon, box.width);
  for (let i = 0; i < 2 && !inside(at); i++) { // still zoomed in from an earlier look
    for (let k = 0; k < 6; k++) await turn({ x: box.width / 2, y: box.height / 2 }, "down");
    await sleep(GROW_MS);
    const s = await seen(x, app, box), found = !blank(s) && findView(s, { width: box.width, height: box.height, sizes: WORLDS });
    if (found) { view = exact(s, box, found); at = pointOf(view, to.lat, to.lon, box.width); }
  }
  // Beyond the edge (New Zealand, Patagonia): the map takes no drag from here, but in at one point and out at another moves it by half their distance.
  for (let i = 0; i < MOVES && !inside(at); i++) {
    const near = nearest(box, at), far = across(box, near);
    await turn(near, "up"); view = doubled(view, near);
    if (view.size > SMALLEST * 2) { await sleep(GROW_MS); await turn(far, "down"); view = halved(view, far); }
    await sleep(GROW_MS);
    const s = await seen(x, app, box), found = findView(s, { width: box.width, height: box.height, sizes: [view.size] });
    if (found) view = exact(s, box, found);
    at = pointOf(view, to.lat, to.lon, box.width);
  }
  if (!inside(at)) throw new Error("the place is outside the part of the map that is shown: zoom the map out first");
  let now = Math.log2(view.size / 256), middle = !centre;
  while (now < level) {
    await turn(at, "up"); now++;
    view = doubled(view, at); // the world has doubled about the pointer
    if (!middle && now >= CENTRED && Math.hypot(at.x - box.width / 2, at.y - box.height / 2) > box.height / 5) { // in at the place and out across from it: the place is in the middle
      middle = true;
      const far = nearest(box, { x: box.width - at.x, y: box.height - at.y }, 10);
      await turn(at, "up"); view = doubled(view, at); await turn(far, "down"); view = halved(view, far);
      at = pointOf(view, to.lat, to.lon, box.width);
    }
    if (now >= HALFWAY[checked]) {
      checked++;
      await sleep(GROW_MS);
      const s = await seen(x, app, box), { width, height } = box;
      let better = findView(s, { width, height, near: view, fixed: true, sure: 0.93 });
      for (let i = 0; i < 2 && !better && !blank(s); i++) { await sleep(GROW_MS); better = findView(await seen(x, app, box), { width, height, near: view, fixed: true, sure: 0.93 }); } // drawn late
      if (!better && now === HALFWAY[0]) { // a turn may have been lost: which size is it?
        const found = findView(s, { width, height, sizes: [view.size / 2, view.size] });
        if (found) { better = exact(s, box, found); now = Math.round(Math.log2(better.size / 256)); if (now < HALFWAY[0]) checked--; }
      }
      if (better) { view = better; const p = pointOf(view, to.lat, to.lon, box.width); if (inside(p)) at = p; }
    }
  }
  await sleep(GROW_MS);
  stop();
  views.set(x, { box, view });
  return { box, view, at, known, checked, now };
}

const picture = async (x, app, box) => { const r = await x.capture(app, false, Math.min(1470, box.window), "jpeg", 0.8); return { data: r.png, mimeType: "image/jpeg", width: r.width }; };

/** The picture of the map with its zoom and what a hundred points of it are in kilometres. */
async function shown(x, app, box) {
  const { view } = views.get(x), { lat } = placeAt(view, box.width / 2, box.height / 2), image = await picture(x, app, box);
  const km = (40_075 * Math.cos((lat * Math.PI) / 180) * 100 * (box.window / image.width)) / view.size;
  return { image, zoom: Math.round(Math.log2(view.size / 256)), across: km < 10 ? km.toFixed(1 + (km < 1)) : Math.round(km) };
}

/** The game's own map at a place, large, as a picture to read: names, roads, their shape. `at` [x, y] in the last picture of the map instead of
 *  coordinates goes closer (or, `by` below 0, further out) about that point. A pin set by coordinates alone is one to two kilometres off (measured
 *  29 Dec 2026: the Eiffel Tower landed in the Avenue Emile Zola), so the last bit is done on what is seen. */
export async function mapPicture(x, app, { pin, at, by = 2, zoom = 12 }, how = {}) {
  if (!at) {
    const asked = coordinates(pin), { box } = await reach(x, app, onLandNear(asked.lat, asked.lon), Math.min(18, Math.max(3, Math.round(Number(zoom) || 12))), { ...how, centre: true });
    return shown(x, app, box);
  }
  const { box, p } = onMap(x, at), steps = Math.max(-8, Math.min(8, Math.round(Number(by) || 2)));
  for (let i = 0; i < Math.abs(steps); i++) {
    const { view } = views.get(x);
    if (steps < 0 && view.size <= SMALLEST) break;
    await x.scroll(app, [box.left + p.x, box.top + p.y], steps > 0 ? "up" : "down", 0.1);
    await sleep(TURN_MS);
    views.set(x, { box, view: steps > 0 ? doubled(view, p) : halved(view, p) });
  }
  await sleep(GROW_MS * 2);
  return shown(x, app, box);
}

/** A point of the last picture of the map, in the map's own points. */
function onMap(x, at) {
  const known = views.get(x);
  if (!known) throw new Error("no map is open yet: {map: [lat, lon]} first");
  const { box } = known, k = box.window / Math.min(1470, box.window), raw = { x: Number(at[0]) * k - box.left, y: Number(at[1]) * k - box.top };
  const p = raw.x > 0 && raw.y > 0 && raw.x < box.width && raw.y < box.height ? nearest(box, raw, 6) : raw; // at the very edge: just inside it
  if (!within(box, p)) throw new Error("that point is not on the map in the picture");
  return { box, p };
}

/** The coordinates of a point of the last picture of the map: a pin there later lands on that very point, as long as the map stays open. */
export function placeOnPicture(x, at) {
  const { p } = onMap(x, at), { lat, lon } = placeAt(views.get(x).view, p.x, p.y);
  return [lat, lon].map((n) => Math.round(n * 1e6) / 1e6);
}
/** Opens the map at a place, as a pin by its coordinates would, without setting it. */
export async function bringNear(x, app, pin, { signal } = {}) {
  const t0 = Date.now(), { lat, lon } = coordinates(pin), { now } = await reach(x, app, onLandNear(lat, lon), LEVEL, { signal, stay: true });
  return { zoom: now, ms: Date.now() - t0 };
}

/** Sets the pin at a point of the last picture of the map. */
export async function pinOnPicture(x, app, at, how = {}) {
  const { box, p } = onMap(x, at), { lat, lon } = placeAt(views.get(x).view, p.x, p.y);
  await setDown(x, app, box, p, how);
  return { lat, lon, said: `pin on the map at x ${Math.round(at[0])}, y ${Math.round(at[1])}` };
}

/** Whether the open map shows this place among its streets: then it was seen there, and the land map, with its 5 km, has no say. */
function inStreets(x, { lat, lon }) {
  const known = views.get(x);
  return !!known && zoomOf(known.view) >= STREETS && within(known.box, pointOf(known.view, lat, lon, known.box.width));
}

async function setPin(x, app, step, how = {}) {
  const { signal, on = async () => {}, log = () => {} } = how, t0 = Date.now();
  const asked = coordinates(step.pin), stay = !Number(step.zoom), streets = stay && inStreets(x, asked), to = streets ? { ...asked, moved: 0 } : onLandNear(asked.lat, asked.lon), level = Math.min(16, Math.max(3, Math.round(Number(step.zoom) || LEVEL)));
  const stop = () => { if (signal?.aborted) throw signal.reason ?? new Error("aborted"); };
  const { box, view, at, known, checked, now } = await reach(x, app, to, level, { ...how, stay });
  await on("click", null, [box.left + at.x, box.top + at.y], "the map");
  const im = await setDown(x, app, box, at, { stop, log });
  log(`pin: ${Date.now() - t0} ms, recognised after ${known - t0}, zoom ${now}${checked ? "" : ", not checked half way"}`);
  const wrong = !to.sea && !streets && standsWrong(ringAt(im, box, view, at));
  return { wrong, said: `pin at ${to.lat.toFixed(3)}, ${to.lon.toFixed(3)}${to.moved ? ` (moved ${to.moved} km out of the water)` : to.sea ? " (open sea: no land near)" : ""}` };
}

/** Makes the map small again when it lies open over the street picture; true when it did. A click beside it is what closes it. */
export async function closeMap(x, app, { tries = 5, wait = sleep } = {}) {
  let was = false;
  // One click beside it often only takes the pointer off the map, the next one closes it: it was said to be closed and stood open, and the arrow
  // keys of the next drive moved the map, not the car (30 Dec 2026: Lombok was seen, Papua was pinned, 807 points). So it is looked at each time.
  for (let n = 0; n <= tries; n++) {
    const box = await boxOf(x, app).catch(() => null);
    if (!box || box.width < box.window * OPEN) return was;
    was = true;
    if (n === tries) break;
    const w = await x.windowFrame(app);
    await x.clickPoint(app, [w.x + w.width * 0.2, w.y + w.height * (0.27 + 0.03 * (n % 3))]);
    await wait(GROW_MS);
  }
  throw new Error("the game's map does not close");
}

const HALF = Math.PI / 180, toY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * HALF) / 2)), fromY = (y) => (2 * Math.atan(Math.exp(y)) - Math.PI / 2) / HALF;
/** The place across from the pin about the middle of the map that a result shows: that map is fitted round the two. */
export function acrossFrom(pin, middle) {
  const lon = ((2 * middle[1] - pin[1] + 540) % 360) - 180, lat = fromY(2 * toY(middle[0]) - toY(pin[0]));
  return [Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4];
}
/** After a guess: the true place, by the link under the map of the result, which names the middle of what it shows. Before the guess there is no such link. */
export async function shownAfter(x, app, pin) {
  const lines = String(await x.ax(app)).split("\n"), map = lines.findLastIndex((l) => /^\s*\d+ map\b/.test(l));
  const at = /^\s*(\d+) link\b.*Google Maps/i.exec(lines.slice(map + 1).find((l) => /^\s*\d+ link\b.*Google Maps/i.test(l)) ?? "")?.[1];
  if (map < 0 || !at || !pin) return null;
  const { url } = await x.op("element", { app, index: Number(at) }, 3000), m = /[?&]ll=(-?[\d.]+),(-?[\d.]+)/.exec(url ?? "");
  return m ? acrossFrom(pin, [Number(m[1]), Number(m[2])]) : null;
}
