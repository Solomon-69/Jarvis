// A round of GeoGuessr in as few looks as a good player needs: `look` turns once around and brings three pictures; `pin` sets the pin by coordinates
// (maps/pin.js), guesses when told, reads the points, goes on to the next round and brings its three: one answer of the AI for each round.
// It sees what a person sees, the picture: nothing is read from the page about the place, and nothing is looked up.
import { nowDoing, PLAYING } from "../doing.js";
import { judge, lookedFurther, narrowed, WAIT_USUAL_MS } from "../geoguessr/place.js";
import { forgetSecond, insteadOfDriving, lookAgain, secondFor } from "../geoguessr/second.js";
import { bringNear, closeMap, coordinates, forgetView, mapPicture, onLandNear, pinOnPicture, placeOnPicture, placePin, shownAfter } from "../../maps/pin.js";
import { differs, driveAlong, glance } from "../geoguessr/drive.js";
import { beginning, openGame } from "../geoguessr/open.js";
import { mapNamed } from "../geoguessr/maps.js";
import { CAREFUL_MS, clockOf, placeIn } from "../geoguessr/clock.js";
import { closeWork, GUIDE, isExact, LEFT, USUAL, worksClose } from "../geoguessr/exact.js";
import { styleOf } from "../geoguessr/styles.js";
import { beside, roundOpened, roundScored, SPARED, wouldBeRecord } from "../geoguessr/records.js";
import { beginNotes, endNotes, lookBack, notesOf, think } from "../geoguessr/notes.js";

const WIDE = 1600, THIRD = 0.7, HEIGHT = 0.52, SETTLE_MS = 330, FRESH_MS = 650, POLL_MS = 120, MOST_STEPS = 80, FURTHER = 8, FAR = 22, LOST_KM = 150, SURE_KM = 40, PIN_S = 8, MIDDLE = 0.555, CALM_MS = 450, ZOOM_MS = 130;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const SITE = "Safari";
/** Which third of the circle is in front, counted from where the round began. */
const turned = new WeakMap();
/** How often a round was looked at again because its pin was not sure. */
const unsure = new WeakMap();

const lines = async (x, app) => String(await x.ax(app)).split("\n").map((l) => l.trim());
const has = (ls, re) => ls.some((l) => re.test(l));
const TO_PIN = /button(?: \(disabled\))? (?:PLACE YOUR PIN|GUESS$)/i, GO_ON = /button (?:NEXT|VIEW RESULTS|SUMMARY)\b/i;

/** Against others speed counts. The page's address says which kind of game it is, so nobody has to tell. */
const RACE = /geoguessr\.com\/(?:[a-z]{2}(?:-[a-z]+)?\/)?(?:duels|team-duels|party|live-challenge|battle-royale|multiplayer|bullseye)\b/i;
const races = async (x, app) => RACE.test(String((await x.page?.(app).catch(() => null))?.url ?? ""));

async function until(x, app, right, ms) {
  for (const end = Date.now() + ms; ;) {
    const ls = await lines(x, app);
    if (right(ls)) return ls;
    if (Date.now() > end) return null;
    await sleep(POLL_MS);
  }
}

async function turn(x, app, thirds) {
  const w = await x.windowFrame(app), y = w.y + w.height * HEIGHT, mid = w.x + w.width / 2, way = Math.sign(thirds);
  for (let left = Math.abs(thirds); left > 0; left--) { const half = (w.width * THIRD * Math.min(1, left)) / 2; await x.dragPoints(app, [mid + way * half, y], [mid - way * half, y]); }
  turned.set(x, (((turned.get(x) ?? 0) + thirds) % 3 + 3) % 3);
}

const shot = async (x, app) => { const r = await x.capture(app, false, WIDE, "jpeg", 0.72); return { data: r.png, mimeType: "image/jpeg", width: r.width }; };

/** What is passed on the way, small: a sign at the roadside was driven past unseen (29 Dec 2026). */
const small = async (x, app) => { const r = await x.capture(app, false, 760, "jpeg", 0.6); return { data: r.png, mimeType: "image/jpeg", width: r.width }; };

/** Three pictures, a third of the circle to the right between them: together all there is to see. */
async function around(x, app, stop) {
  turned.set(x, 0);
  const all = [await shot(x, app)];
  for (let i = 1; i < 3; i++) { stop(); await turn(x, app, 1); await sleep(SETTLE_MS); all.push(await shot(x, app)); }
  return all;
}

/** The street picture larger or smaller, by its keys: a turn of the wheel does nothing there, and the next drag is lost after it (29 Dec 2026). */
const zoomBy = async (x, app, key) => { for (let i = 0; i < 3; i++) { await x.key(app, key); await sleep(ZOOM_MS); } };

/** Looks at a thing as a person does: brings it to the middle, goes close, and back again. The street picture grows about its middle, so what lay at the
 *  edge was gone when it was made larger. */
async function closer(x, app, [px, py], w) {
  if (styleOf(x).still === "all") throw new Error("this game is played without turning or zooming: judge from the one picture and pin");
  const mid = [w.width / 2, w.height * MIDDLE], on = ([a, b]) => [w.x + a, w.y + b], edge = (v, most) => Math.min(most - 40, Math.max(40, v)), from = [edge(px, w.width), Math.max(w.height * 0.2, Math.min(w.height * 0.9, py))];
  const aside = Math.hypot(from[0] - mid[0], from[1] - mid[1]) > 30;
  await sleep(CALM_MS); // the view still glides after a turn, and a drag that begins then is lost
  for (let i = 0, was = null; aside && i < 3; i++) {
    was = await glance(x, app).catch(() => null);
    await x.dragPoints(app, on(from), on(mid), { ease: true });
    await sleep(CALM_MS);
    const now = await glance(x, app).catch(() => null);
    if (!was || !now || differs(was, now)) break;
  }
  await zoomBy(x, app, "=");
  await sleep(FRESH_MS);
  const picture = await shot(x, app);
  await zoomBy(x, app, "-");
  if (aside) { await sleep(CALM_MS); await x.dragPoints(app, on(mid), on(from), { ease: true }); await sleep(SETTLE_MS); }
  return picture;
}

/** Drives along the road, facing the way the round began. */
async function drive(x, app, times, back, stop, film = null) {
  if (styleOf(x).still) throw new Error("this game is played without moving: judge from what is seen here and pin");
  const t = turned.get(x) ?? 0;
  if (t) { await turn(x, app, ((4 - t) % 3) - 1); await sleep(SETTLE_MS); }
  await driveAlong(x, app, times, { back, stop, turnBy: (n) => turn(x, app, n), seen: async (n) => { film?.push({ n, picture: await small(x, app) }); } });
}

/** What a round shows at once: the full circle where it began and, unless it is a race, once more some way along the road. Told to look longer the AI
 *  pinned from the first pictures all the same, and lost up to 450 points a round (29 Dec 2026); so the second look comes by itself. */
async function opening(x, app, quick, stop, { judgement, onMap, longer, again } = {}) {
  const { still } = styleOf(x), here = still === "all" ? [await shot(x, app)] : await around(x, app, stop), first = judgement?.(here);
  if (still) {
    const text = still === "all" ? "One picture: this game is played without moving, turning or zooming." : `${ALL} This game is played without moving.`, place = await first;
    stop();
    return place ? onMap(place, text, here) : { text: `${text} Judge from this and pin.`, images: here };
  }
  if (quick) return { text: ALL, images: here };
  await drive(x, app, FURTHER, false, stop);
  await sleep(FRESH_MS);
  const further = await around(x, app, stop), text = `${ALL} Pictures 4 to 6: the same, ${FURTHER} moves further along the road.`;
  let place = await first, more = [];
  stop();
  again?.(place, [...here, ...further]);
  if (place && !place.named) ({ place, pictures: more } = await longer(place, here, further));
  stop();
  if (place) return onMap(place, more.length ? `${text} Then ${more.length > 1 ? "the full circle still further on" : "a closer look at what could be read"}.` : text, [...here, ...further, ...more]);
  return { text: `${text} ${MORE}`, images: [...here, ...further] };
}

/** How many more looks a pin deserves that may be this many kilometres off: 40 km cost about 100 points, so a surer pin goes straight in. A game of five
 *  rounds has five minutes and was over in two (29 Dec 2026), with 500 to 1,200 points lost on a pin the AI itself called a guess. A
 *  second look moved the pin in none of five saved rounds and cost 16 s each time (30 Dec 2026), so one is the most. */
export function looksFor(within) {
  if (within === undefined || within === null) return 1;
  const km = Number(within);
  return !Number.isFinite(km) || km > SURE_KM ? 1 : 0;
}

/** How far on the next look goes: always to road not seen yet, and a good way when even the country is open. (The second look went back over the first
 *  stretch until 29 Dec 2026, and showed what had been seen.) */
export const stretch = (within, looked) => (looked || Number(within) > LOST_KM ? FAR : FURTHER);

/** After the guess: the points, once they no longer count up. */
async function points(x, app) {
  const after = (ls, name) => { const i = ls.findIndex((l) => new RegExp(`Value: ${name}$`).test(l)); return i < 0 ? null : /Value: ([\d.,\s]+)/.exec(ls.slice(i + 1, i + 5).find((l) => /Value: [\d.,\s]+$/.test(l)) ?? "")?.[1].trim() ?? null; };
  const unit = (ls) => { const i = ls.findIndex((l) => /Value: DISTANCE$/.test(l)); return i < 0 ? "km" : /Value: (km|m|miles|mi|yd|yards|ft)$/.exec(ls.slice(i + 1, i + 5).find((l) => /Value: [a-z]+$/.test(l)) ?? "")?.[1] ?? "km"; };
  const there = await until(x, app, (ls) => has(ls, GO_ON), 6000);
  if (!there) return null;
  let was = null;
  for (let i = 0; i < 14; i++) {
    const ls = await lines(x, app), now = after(ls, "SCORE");
    if (now && now === was) return { points: now, distance: after(ls, "DISTANCE") && `${after(ls, "DISTANCE")} ${unit(ls)}`, last: has(ls, /button (?:VIEW RESULTS|SUMMARY)\b/i) };
    was = now;
    await sleep(POLL_MS * 1.5);
  }
  return { points: was, distance: null, last: false };
}

const MORE = "Read a sign, a plate or a shop closer (pictures 4 to 6 are what is in front now, numbered 1 to 3) or drive on when the region is not sure; then pin.";
const ALL = "Three pictures, together the full circle: ahead, then each a third further right.";

/** The likeliest place by the one who talks, from what the round has shown: for a round in which the AI has named none. */
async function askPlace(rt, pictures = []) {
  if (!rt.talker || !pictures.length) return null;
  return placeIn(await rt.talker.ask(WHERE, "A round of GeoGuessr is open; the pictures show its surroundings.", pictures.slice(0, 3)));
}
const WHERE = "Where is this? Judge by the pictures and answer with nothing but the likeliest latitude and longitude in degrees, as: 48.1, 2.2";

/** One step of a round, with the clock of the round beside it: a round never ends without a guess because the AI is slow (geoguessr/clock.js). */
export async function runGeo(args = {}, ctx = {}) {
  const { rt } = ctx, x = rt?.engine?.x ?? rt?.executor;
  if (!x?.capture) return { text: "error: this works only with the browser on this Mac" };
  const a = typeof args === "string" ? (/^guess$/i.test(args) ? { guess: true } : /^start$/i.test(args) ? { start: true } : { look: args }) : { ...args };
  const clock = clockOf(x), exact = worksClose(x), named = Array.isArray(a.pin) ? a.pin : a.best ?? (Array.isArray(a.map) && !clock.best ? a.map : undefined);
  if (styleOf(x).explain) explain(x, a.because, ctx);
  think(x, { because: a.because ?? ctx.agent?.thought?.text, best: named, within: a.within });
  try {
    const own = await clock.begin(named);
    if (own) return exact ? { ...own, text: `${own.text}${told(x, own)}${LEFT(CAREFUL_MS / 1000 - PIN_S)}` } : isExact(x) ? { ...own, text: `${own.text}${told(x, own)}` } : own;
    if (a.guess === true && !a.pin) { if (!clock.best) return { text: "error: no best guess is known yet: pin with the coordinates you think likeliest" }; Object.assign(a, { pin: clock.best, quick: true }); }
    const r = await step(a, ctx);
    if (clock.from || r.round) r.text += r.round || !String(a.because ?? "").trim() ? BECAUSE : "";
    if (r.round) begun(x, clock, r, ctx); else if (r.over) clock.done();
    return exact && clock.from ? { ...r, text: `${r.text}${told(x, r)}${LEFT(secondsLeft(clock))}` } : isExact(x) && r.round ? { ...r, text: `${r.text}${told(x, r)}` } : r;
  } finally {
    clock.end({ slow: exact || !!a.careful, over: () => !!ctx.agent?.result || !!ctx.agent?.stopped || !!ctx.signal?.aborted, give: async (pin) => { const r = await step({ pin, quick: true, byClock: true }, { ...ctx, signal: null }); nowDoing(ctx.agent?.emit && ((e) => ctx.agent.emit(e)), "geo", r.over ? "" : PLAYING); if (r.round) beginNotes(x, { exact, pictures: r.images }); return r; }, ask: (pictures) => askPlace(rt, pictures), log: (m) => rt.log?.(m) });
  }
}

const STREETS = 14, CLOSER = 4, CLOSER_S = 14; // from this zoom on the game's map shows single streets and bends
/** The zoom of the map picture the AI saw last. */
const mapZoom = new WeakMap();
/** Going for 5,000, a pin on a map that shows no streets yet goes closer there first, while there is time: Kyiv's street was known and missed by 5 km (29 Dec 2026). */
export const closerFirst = (zoom, left) => zoom < STREETS && left > CLOSER_S;
const secondsLeft = (clock) => (CAREFUL_MS - (Date.now() - clock.from)) / 1000 - PIN_S;

/** How to go for 5,000: whole with the first step of that profile, in a word with each further round. */
const guided = new WeakSet();
function told(x, r) {
  if (guided.has(x)) return r.round && closeWork.on ? " Going for 5,000 as before: the exact spot, by what exists only once and by the shape of the roads on the game's map." : "";
  guided.add(x);
  return ` ${closeWork.on ? GUIDE : USUAL}`;
}

/** "Explain as you go": each new clue, what it means and what else it could be, in a box beside the game (and spoken when answers are spoken). */
const explained = new WeakMap();
function explain(x, because, { agent }) {
  const text = String(because ?? "").trim();
  if (!text || explained.get(x) === text || !agent?.emit) return;
  explained.set(x, text);
  agent.emit({ type: "aside", text, beside: true });
}

const BECAUSE = " With your next geo step give because: \"...\": what you saw, what it means, what else it could be.";
/** A round has opened: its clock and its notes begin. */
function begun(x, clock, r, ctx = {}) {
  clock.round(r.images);
  roundOpened(x, !!r.map);
  clock.best = r.best ?? null; // the first judgement stands until the AI names a better place
  beginNotes(x, { map: r.map, exact: isExact(x), pictures: r.images });
  if (r.best) think(x, { because: r.says, best: r.best });
  if (styleOf(x).explain) explain(x, r.says, ctx); // at once, not only when the AI writes a reason beside its pin: it left that out (30 Dec 2026)
}

/** After the guess, beside the next round: the notes of this one, with the true place the page now shows. */
async function writeDown(x, app, rt, pin, r, byClock) {
  if (!notesOf(x)) return;
  const [picture, truth] = await Promise.all([shot(x, app).catch(() => null), shownAfter(x, app, pin).catch(() => null)]);
  const note = endNotes(x, { pin, ...r, truth, picture, byClock });
  if (note) void lookBack(rt.talker, note, [...(clockOf(x).pictures ?? []).slice(0, 3), picture], (m) => rt.log?.(m)).catch(() => {});
}

/** Per hand: is the place of this round known by its name? Only then does the close work on the map bring points: for a region guess it took 12 to 15 s
 * a round and changed nothing (30 Dec 2026: 17 rounds, mean 4,580 at 43 to 52 s; the usual way beside it 4,813 at 22 s). */
const known = new WeakMap(), EXACT_KM = 5;
const sureOf = (x, a) => known.get(x) === true || (Number(a.within) > 0 && Number(a.within) <= EXACT_KM);
const REGION = "The map does not make that exact. Can you read a name in the pictures, or do you know the very place? Then the map there, {geo: {map: [lat, lon], zoom: 13}}, and pin the spot on it. Otherwise pin your best place now with how far off it may be: {geo: {pin: [lat, lon], within: km}}.";
/** Going for 5,000 the map opens at the first judgement at once, beside the pictures: see geoguessr/place.js. */
const spot = (rt, x, app, { signal, now, stop }, since = Date.now()) => ({
  judgement: (pictures) => judge(rt.placer, pictures, { log: (m) => rt.log?.(m) }),
  longer: (first, here, further) => lookedFurther(rt.placer, first, { here, further, since, log: (m) => rt.log?.(m),
    closer: async ([n, px, py]) => { now("Looking closer"); const w = await x.windowFrame(app), k = w.width / WIDE; await turn(x, app, ((n - 1 - (turned.get(x) ?? 0) + 4) % 3) - 1); await sleep(SETTLE_MS); return closer(x, app, [px * k, py * k], w); }, }),
  onMap: async (place, text, images) => {
    const land = onLandNear(...place.at);
    known.set(x, place.named);
    if (land.sea) return { text: `${text} ${MORE}`, images };
    if (!place.named) { goAhead(rt, x, app, place.at, signal); return { best: place.at, says: place.says, images, text: `${text} First judgement by a strong player, of the region only: ${place.says} [${place.at}]. ${REGION}` }; }
    now("Looking at the map");
    const { map, spot: found } = await narrowed(place.named ? rt.placer : null, await mapPicture(x, app, { pin: place.at, zoom: 13 }, { signal }), { streets: images.slice(0, 3), says: place.says, since, log: (m) => rt.log?.(m),
      closer: (at, by) => { stop?.(); now(by > 0 ? "Looking closer at the map" : "Looking at the map"); return mapPicture(x, app, at ? { at, by } : { pin: place.at, zoom: 13 + by }, { signal }); } });
    const { image, zoom, across } = map;
    mapZoom.set(x, zoom);
    if (found) return { best: placeOnPicture(x, found.at), says: place.says, images: [...images, image], text: `${text} First judgement: ${place.says} [${place.at}]. Picture ${images.length + 1}: the game's map is open there, zoom ${zoom}, 100 points are about ${across} km. The spot of picture 1 on it: [${found.at}], ${found.says} Unless you see plainly that it is wrong, pin there now: {geo: {pin: {at: [${found.at}]}, because: "..."}}.` };
    return { best: place.at, says: place.says, images: [...images, image], text: `${text} First judgement: ${place.says} [${place.at}]. Picture ${images.length + 1}: the game's map is open there, zoom ${zoom}, 100 points are about ${across} km. Does it fit what you see? Then find the very spot of picture 1 on it: closer {geo: {map: {at: [x, y]}, by: 3}}, and pin. Does it not: the map at your own place, {geo: {map: [lat, lon], zoom: 13}}.` };
  },
});

/** While the AI thinks, the map goes to the first judgement already: a pin by coordinates took 7.2 s (middle of 78, 29 Dec 2026), nearly all of it on the way there. */
const ahead = new WeakMap();
function goAhead(rt, x, app, at, signal) {
  if (onLandNear(...at).sea) return;
  const other = new AbortController(), log = (m) => rt.log?.(m);
  ahead.set(x, { other, done: bringNear(x, app, at, { signal: signal ? AbortSignal.any([signal, other.signal]) : other.signal }).then((r) => { log(`geo: the map is there ahead, zoom ${r.zoom}, after ${r.ms} ms`); return true; }, (e) => { log(`geo: the map did not go ahead: ${e.message}`); return true; }) });
}
/** Two hands never at once: the next step waits for the map, or, when it wants no pin, stops it on its way. True when there was one. */
async function mapAhead(x, wanted) {
  const it = ahead.get(x);
  if (!it) return false;
  ahead.delete(x);
  if (!wanted) it.other.abort(new Error("something else is to be looked at"));
  return it.done;
}

/** The usual way: the first judgement stands beside the pictures, no second look, so that a round keeps its 15 seconds. */
const hint = (rt, x, app, { signal } = {}) => ({
  judgement: (pictures) => judge(rt.placer, pictures, { most: WAIT_USUAL_MS, log: (m) => rt.log?.(m) }),
  longer: async (place) => ({ place, pictures: [] }),
  again: (place, pictures) => lookAgain(x, place, () => judge(rt.placer, pictures, { most: WAIT_USUAL_MS, log: (m) => rt.log?.(m) })),
  onMap: async (place, text, images) => (goAhead(rt, x, app, place.at, signal), { best: place.at, says: place.says, images, text: `${text} First judgement by a strong player: ${place.says} [${place.at}]. Unless you can read something that says otherwise, pin there now: {geo: {pin: [${place.at}], within: 40, because: "..."}}.` }),
});

async function step(a, { rt, signal, agent } = {}) {
  const now = (words) => nowDoing(agent?.emit && ((e) => agent.emit(e)), "geo", words); // the bar says what is done at this moment, no more
  const x = rt?.engine?.x ?? rt?.executor, app = a.app ?? SITE, t0 = Date.now(), said = [], film = worksClose(x) ? [] : null;
  let map; // of a game that begins with this step
  const stop = () => { if (signal?.aborted) throw signal.reason ?? new Error("stopped by the user"); };
  try {
    if (a.look || a.start || a.play) forgetSecond(x);
    const again = Array.isArray(a.pin) && !a.quick ? await secondFor(x, a.pin, a.within) : a.go && !a.pin && Array.isArray(a.best) && !/back/i.test(a.go) ? await insteadOfDriving(x) : null;
    if (again) { think(x, { because: again.says, best: again.at }); rt.log?.(`geo: pinned at the second judgement, ${again.at.join(", ")}, after ${Date.now() - t0} ms`); a = { ...a, go: undefined, pin: again.at, within: SURE_KM }; }
    stop();
    const looked = unsure.get(x) ?? 0; let lookOn = !!a.pin && !a.quick && !Array.isArray(a.pin?.at) && !styleOf(x).still && looked < looksFor(a.within);
    if (await mapAhead(x, !!a.pin && !lookOn) && lookOn && await closeMap(x, app) === "open") { lookOn = false; rt.log?.("geo: the map does not close, so it pins instead of driving on"); }
    if (a.play) {
      const named = mapNamed(a.play);
      if (!named) return { text: `error: the address of the map “${a.play}” is not known here: open geoguessr.com/search?query=${encodeURIComponent(a.play)} in the same tab, open the map there and press Play` };
      const it = openGame(rt, named, { signal });
      it.used = true;
      await it.done;
      map = named.name;
      said.push(`${map} is open`);
    } else { const it = beginning(rt); if (it) { it.used = true; await it.done; map = it.name; said.push(`${map} is open`); } }
    if (map) { guided.delete(x); forgetView(x); }
    stop();
    a.quick ||= styleOf(x).fast || await races(x, app);
    const exact = worksClose(x) && !a.quick && sureOf(x, a), byPicture = Array.isArray(a.pin?.at) ? a.pin.at : null;
    const first = exact && byPicture && closerFirst(mapZoom.get(x) ?? STREETS, secondsLeft(clockOf(x)));
    if (a.map || first || (exact && a.pin && !byPicture)) {
      now("Looking at the map");
      const { image, zoom, across } = await mapPicture(x, app, first ? { at: byPicture, by: Math.min(CLOSER, STREETS + 1 - mapZoom.get(x)) } : Array.isArray(a.map?.at) ? { at: a.map.at, by: a.by } : { pin: a.map ?? a.pin, zoom: a.zoom ?? 13 }, { signal });
      mapZoom.set(x, zoom);
      return { text: `ok: ${a.map ? "" : first ? "not guessed yet, closer there first: find the very spot, then pin it: " : "not guessed yet: "}the game's map, zoom ${zoom}, ${image.width} wide, 100 points are about ${across} km. Closer: {map: {at: [x, y]}, by: 3}; the pin there: {pin: {at: [x, y]}}.`, images: [image] };
    }
    if (!a.pin) {
      await closeMap(x, app);
      if (a.start || a.look === "start") { now("Going back to the start"); await x.key(app, "r"); turned.set(x, 0); await sleep(FRESH_MS); return { text: `ok: back where the round began. ${ALL}`, images: await around(x, app, stop) }; }
      if (!(await until(x, app, (ls) => has(ls, TO_PIN), 9000))) return { text: "error: no round is open: open a map's page, press Play and wait for the street picture" };
      if (Array.isArray(a.read)) {
        now("Looking closer");
        const [n, px, py] = a.read.map(Number), w = await x.windowFrame(app), k = w.width / WIDE;
        await turn(x, app, ((n - 1 - (turned.get(x) ?? 0) + 4) % 3) - 1);
        await sleep(SETTLE_MS);
        const picture = await closer(x, app, [px * k, py * k], w);
        return { text: `ok: picture ${n}, closer`, images: [picture] };
      }
      if (a.go) {
        now("Driving along the road");
        const times = Math.max(1, Math.min(MOST_STEPS, Math.round(Number(a.times) || 4)));
        await drive(x, app, times, /back/i.test(a.go), stop, film);
        said.push(`moved ${times} times (about ${times * 10} metres) ${/back/i.test(a.go) ? "back" : "ahead"} along the road`);
      }
      now("Looking around");
      if (!a.go) unsure.set(x, 0); // a round looked at from its beginning
      await sleep(FRESH_MS);
      const o = await opening(x, app, a.quick || a.go, stop, a.go ? {} : exact ? spot(rt, x, app, { signal, now, stop }) : hint(rt, x, app, { signal }));
      const passed = film?.length ? ` Then, small, what lay ahead on the way after ${film.map((f) => f.n).join(", ")} moves; something to read there: go back so far and read it.` : "";
      return { text: `ok: ${said.length ? `${said.join("; ")}. ` : ""}${o.text}${passed}`, images: [...o.images, ...(film ?? []).map((f) => f.picture)], ...(!a.go && { round: true, map, best: o.best, says: o.says }) };
    }
    if (lookOn && !a.quick) {
      unsure.set(x, looked + 1);
      now("Driving along the road");
      await drive(x, app, stretch(a.within, looked), false, stop);
      now("Looking around");
      await sleep(FRESH_MS);
      return { text: `ok: not guessed yet, you were not sure within ${SURE_KM} km and there is time. Here is ${looked ? "still more of the road" : "more of the road"}, full circle. ${ALL} What speaks for and against your place? Then pin again, with "within" in km as you now judge it.`, images: await around(x, app, stop) };
    }
    unsure.set(x, 0);
    const at = byPicture ? null : coordinates(a.pin);
    if (at && onLandNear(at.lat, at.lon).sea) return { text: `error: ${at.lat}, ${at.lon} lies in the open sea, no land within 300 km, so nothing was guessed: check the signs of latitude and longitude and pin again` };
    let stands = at && [at.lat, at.lon];
    now("Placing the pin");
    if (byPicture) { const p = await pinOnPicture(x, app, byPicture, { stop, log: (m) => rt.log?.(m) }); stands = [p.lat, p.lon]; said.push(p.said); }
    else said.push(await placePin(x, app, { pin: a.pin, zoom: a.zoom }, { signal, log: (m) => rt.log?.(m) }));
    if (stands && wouldBeRecord(x)) {
      stands = beside(stands, onLandNear);
      await placePin(x, app, { pin: stands }, { signal, log: (m) => rt.log?.(m) });
      said.push(SPARED);
      rt.log?.("geo: points given away in the last round, no place among the best");
    }
    if (!(await until(x, app, (ls) => has(ls, /button GUESS$/i), 1500))) return { text: `error: ${said[0]}, but the page did not take it` };
    if (a.guess === false) return { text: `ok: ${said.join("; ")}; not guessed yet`, images: [await shot(x, app)] };
    stop();
    now("Guessing");
    await x.key(app, "space");
    const r = await points(x, app);
    if (!r) return { text: `ok: ${said[0]}, guessed; the page shows no result yet (others may still be guessing)`, images: [await shot(x, app)], over: true };
    roundScored(x, r.points, r.last);
    said.push(`${r.points} points${r.distance ? `, distance ${r.distance}` : ""}`);
    rt.log?.(`geo: ${said.join("; ")} in ${Date.now() - t0} ms`);
    await writeDown(x, app, rt, stands, r, a.byClock);
    if (a.next === false) return { text: `ok: ${said.join("; ")}`, over: true };
    stop();
    await x.key(app, "space");
    forgetView(x);
    if (r.last) { await sleep(1500); return { text: `ok: ${said.join("; ")}. That was the last round: the total is on the screen. The game is over: finish now and say the total. Press nothing here (space would begin another game); another game only when they asked for more than one, with {geo: {play: \"...\"}}.`, images: [await shot(x, app)], over: true }; }
    if (styleOf(x).explain && explained.delete(x)) agent?.emit?.({ type: "aside", text: "", beside: true }); // the last round's clues don't stand over the next one
    if (!(await until(x, app, (ls) => has(ls, TO_PIN), 9000))) return { text: `ok: ${said.join("; ")}; the next round has not opened yet`, images: [await shot(x, app)], over: true };
    now("Looking around");
    await sleep(FRESH_MS);
    known.set(x, false); // a new round
    const o = await opening(x, app, a.quick && !worksClose(x), stop, worksClose(x) ? spot(rt, x, app, { signal, now, stop }) : hint(rt, x, app, { signal })); // also when the clock gave the last guess
    return { text: `ok: ${said.join("; ")}. Next round. ${o.text}`, images: o.images, round: true, best: o.best, says: o.says };
  } catch (e) { rt.log?.(`geo: ${e.message}`); return { text: `error: ${said.length ? `${said.join("; ")}; then ` : ""}${e.message}` }; }
}
