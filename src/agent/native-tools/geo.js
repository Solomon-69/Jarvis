// A round of GeoGuessr in as few looks as a good player needs: `look` turns once around and brings three pictures; `pin` sets the pin by coordinates
// (maps/pin.js), guesses when told, reads the points, goes on to the next round and brings its three: one answer of the AI for each round.
// It sees what a person sees, the picture: nothing is read from the page about the place, and nothing is looked up.
import { nowDoing, PLAYING } from "../doing.js";
import { findOnMap } from "../../maps/find-name.js";
import { haltLook, lookOn } from "../geoguessr/look-on.js";
import { closeMap, coordinates, forgetView, mapNow, mapPicture, namesOnMap, nextPiece, onLandNear, pinOnPicture, placeOnMap, placePin, shownAfter } from "../../maps/pin.js";
import { differs, driveAlong, glance } from "../geoguessr/drive.js";
import { beginning, openGame } from "../geoguessr/open.js";
import { mapNamed } from "../geoguessr/maps.js";
import { CAREFUL_MS, clockOf, placeIn } from "../geoguessr/clock.js";
import { GUIDE, isExact, LEFT, NOT_YET } from "../geoguessr/exact.js";
import { styleOf } from "../geoguessr/styles.js";
import { beginNotes, endNotes, lookBack, notesOf, think } from "../geoguessr/notes.js";

const WIDE = 1200, THIRD = 0.7, HEIGHT = 0.52, SETTLE_MS = 330, FRESH_MS = 650, POLL_MS = 120, MOST_STEPS = 80, FURTHER = 8, FAR = 22, LOST_KM = 150, SURE_KM = 40, PIN_S = 8, MIDDLE = 0.555, CALM_MS = 450, ZOOM_MS = 130, ENOUGH_S = 40, LOOK_WIDE = 1470;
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
async function closer(x, app, [px, py], w, rest = sleep) {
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
  await rest(FRESH_MS);
  const picture = await shot(x, app);
  await zoomBy(x, app, "-");
  for (let i = 0; aside && i < 3; i++) { // a way back that is lost leaves the view on the asphalt for the rest of the round (film, 29 Dec 2026)
    await sleep(CALM_MS);
    const was = await glance(x, app).catch(() => null);
    await x.dragPoints(app, on(mid), on(from), { ease: true });
    await sleep(SETTLE_MS);
    const now = await glance(x, app).catch(() => null);
    if (!was || !now || differs(was, now)) break;
  }
  return picture;
}

/** Drives along the road, facing the way the round began. */
async function drive(x, app, times, back, stop, film = null) {
  const t = turned.get(x) ?? 0;
  if (t) { await turn(x, app, ((4 - t) % 3) - 1); await sleep(SETTLE_MS); }
  await driveAlong(x, app, times, { back, stop, turnBy: (n) => turn(x, app, n), seen: async (n) => { film?.push({ n, picture: await small(x, app) }); } });
}

/** What a round shows at once: the full circle where it began and, unless it is a race, once more some way along the road. Told to look longer the AI
 *  pinned from the first pictures all the same, and lost up to 450 points a round (29 Dec 2026); so the second look comes by itself. */
async function opening(x, app, quick, stop) {
  const here = await around(x, app, stop);
  if (quick) return { text: ALL, images: here };
  await drive(x, app, FURTHER, false, stop);
  await sleep(FRESH_MS);
  return { text: `${ALL} Pictures 4 to 6: the same, ${FURTHER} moves further along the road. ${MORE}`, images: [...here, ...await around(x, app, stop)] };
}

/** How many more looks a pin deserves that may be this many kilometres off: 40 km cost about 100 points, so a surer pin goes straight in. A game of five
 *  rounds has five minutes and was over in two (29 Dec 2026), with 500 to 1,200 points lost on a pin the AI itself called a guess. */
export function looksFor(within) {
  if (within === undefined || within === null) return 1;
  const km = Number(within);
  return !Number.isFinite(km) || km > LOST_KM ? 2 : km > SURE_KM ? 1 : 0;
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
  const clock = clockOf(x), exact = isExact(x), named = Array.isArray(a.pin) ? a.pin : a.best ?? (Array.isArray(a.map) && !clock.best ? a.map : undefined);
  if (styleOf(x).explain) explain(x, a.because, ctx);
  if (a.quick && !mayHurry(exact, clock)) a.quick = undefined; // the AI's own hurry: it guessed after 20 s and was 65 km off (29 Dec 2026)
  think(x, { because: a.because ?? ctx.agent?.thought?.text, best: named, within: a.within });
  const since = await haltLook(x), gone = since.moved; // what was seen while the AI thought
  if (gone && /ahead/i.test(a.go ?? "")) a.times = Math.max(4, (Number(a.times) || 4) - gone);
  try {
    const own = await clock.begin(standing.has(x) && !Array.isArray(a.pin) ? undefined : named); // a pin set on the map is better than any coordinates
    if (own) return exact ? { ...own, text: `${own.text}${told(x, own)}${LEFT(CAREFUL_MS / 1000 - PIN_S)}` } : own;
    if (a.guess === true && !a.pin && exact && early(clock)) return { text: `ok: not guessed yet. ${NOT_YET}${LEFT(secondsLeft(clock))}` };
    if (a.guess === true && !a.pin) { if (!clock.best) return { text: "error: no best guess is known yet: pin with the coordinates you think likeliest" }; Object.assign(a, { pin: clock.best, quick: true }); }
    const r = gone && Array.isArray(a.read) ? { text: `ok: Jarvis has driven ${gone} moves on since that picture; these are newer. Is it not among them: {geo: {go: "back", times: ${gone}}}.`, images: [] } : await step(a, ctx);
    if (since.seen.length && !r.round && !r.over && !a.pin) {
      const n = r.images?.length ?? 0;
      r.text += ` Seen while you thought, ${n ? `pictures ${n + 1} to ${n + since.seen.length}` : "in this order"}: ${since.seen.map((s) => s.what).join("; ")}.`;
      r.images = [...(r.images ?? []), ...since.seen.map((s) => s.picture)];
    }
    if (clock.from || r.round) r.text += r.round || !String(a.because ?? "").trim() ? BECAUSE : "";
    if (r.round) begun(x, clock, r); else if (r.over) clock.done();
    if (clock.from && r.images?.length && !r.over && !a.quick && !a.map && !a.find && (r.round || !a.pin || /full circle/.test(r.text)) && !styleOf(x).fast) goOnLooking(x, a.app ?? SITE, ctx);
    return exact && clock.from ? { ...r, text: `${r.text}${told(x, r)}${LEFT(secondsLeft(clock))}` } : r;
  } finally {
    clock.end({ slow: exact || !!a.careful, over: () => !!ctx.agent?.result || !!ctx.agent?.stopped || !!ctx.signal?.aborted, give: async (pin) => { await haltLook(x); const r = await step({ pin, quick: true, byClock: true }, { ...ctx, signal: null }); nowDoing(ctx.agent?.emit && ((e) => ctx.agent.emit(e)), "geo", r.over ? "" : PLAYING); standing.delete(x); if (r.round) beginNotes(x, { exact, pictures: r.images }); return r; }, ask: (pictures) => askPlace(rt, pictures), log: (m) => rt.log?.(m) });
  }
}

const secondsLeft = (clock) => (CAREFUL_MS - (Date.now() - clock.from)) / 1000 - PIN_S;
const early = (clock) => !!clock.from && secondsLeft(clock) > ENOUGH_S;
const STREETS = 14; // from this zoom on the game's map shows single streets and bends
/** The zoom of the map picture the AI saw last. */
const mapZoom = new WeakMap(), FIND_MS = 40_000;
/** Is the spot matched? Two particular things, on a map that shows streets, and no word that it is a guess by region (it was called matched all the same, 183 km off: 29 Dec 2026). */
export function isMatched({ matched, because }, zoom) {
  const things = (Array.isArray(matched) ? matched : []).filter((m) => String(m).trim().length > 9);
  return things.length > 1 && zoom >= STREETS && !/\b(?:regional|region only|not (?:a )?match|nothing (?:unique|to match)|no unique|unmatched)\b/i.test(String(because ?? ""));
}
/** Going for 5,000 there is no hurry before the time is nearly up. */
export const mayHurry = (exact, clock) => !exact || (!!clock.from && !early(clock));
/** Going for 5,000: the pin that was set on a picture of the map and not guessed yet, {pin, there}; `there`: it still stands on the map. */
const standing = new WeakMap();

/** How to go for 5,000: whole with the first step of that profile, in a word with each further round. */
const guided = new WeakSet();
function told(x, r) {
  if (guided.has(x)) return r.round ? " Going for 5,000 as before: the exact spot, by what exists only once and by the shape of the roads on the game's map." : "";
  guided.add(x);
  return ` ${GUIDE}`;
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
function begun(x, clock, r) {
  clock.round(r.images);
  standing.delete(x);
  beginNotes(x, { map: r.map, exact: isExact(x), pictures: r.images });
}

/** After the guess, beside the next round: the notes of this one, with the true place the page now shows. */
async function writeDown(x, app, rt, pin, r, byClock) {
  if (!notesOf(x)) return;
  const [picture, truth] = await Promise.all([shot(x, app).catch(() => null), shownAfter(x, app, pin).catch(() => null)]);
  const note = endNotes(x, { pin, ...r, truth, picture, byClock });
  if (note) void lookBack(rt.talker, note, [...(clockOf(x).pictures ?? []).slice(0, 3), picture], (m) => rt.log?.(m)).catch(() => {});
}

/** What a player does while thinking: see geoguessr/look-on.js. */
function goOnLooking(x, app, { rt, signal, agent }) {
  const over = () => !!agent?.result || !!agent?.stopped || !!signal?.aborted, stop = () => { if (over()) throw new Error("the task is over"); };
  lookOn(x, {
    read: async () => { const f = await x.op("frame", { app, ocr: true, max_width: LOOK_WIDE, format: "jpeg", quality: 0.4 }, 9000); return { lines: f.text ?? [], width: f.width, height: f.height }; },
    closer: async ([px, py], rest) => { const w = await x.windowFrame(app); return closer(x, app, [px * w.width, py * w.height], w, rest); },
    turn: (thirds) => turn(x, app, thirds),
    ahead: async (moves) => { await drive(x, app, moves, false, stop); return small(x, app); },
    now: (words) => nowDoing(agent?.emit && ((e) => agent.emit(e)), "geo", words || PLAYING),
  }, { over, log: (m) => rt.log?.(m) });
}

async function step(a, { rt, signal, agent } = {}) {
  const now = (words) => nowDoing(agent?.emit && ((e) => agent.emit(e)), "geo", words); // the bar says what is done at this moment, no more
  const x = rt?.engine?.x ?? rt?.executor, app = a.app ?? SITE, t0 = Date.now(), said = [], film = isExact(x) ? [] : null;
  let map; // of a game that begins with this step
  const stop = () => { if (signal?.aborted) throw signal.reason ?? new Error("stopped by the user"); };
  try {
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
    const exact = isExact(x) && !a.quick, byPicture = Array.isArray(a.pin?.at) ? a.pin.at : null;
    if (a.find) {
      const names = [a.find].flat().map(String).filter((n) => n.trim().length > 2).slice(0, 4), about = Array.isArray(a.map) ? a.map : a.best ?? clockOf(x).best;
      if (!names.length || !about) return { text: "error: find needs a name of three letters or more and the likeliest place: {geo: {find: \"Portneuf\", map: [46.7, -71.9]}}" };
      now(`Looking for ${names[0]} on the map`);
      const { zoom, across } = await mapPicture(x, app, { pin: about, zoom: a.zoom ?? 12 }, { signal }), from = Date.now(), most = Math.min(FIND_MS, clockOf(x).from ? secondsLeft(clockOf(x)) * 1000 - 20_000 : FIND_MS);
      const r = await findOnMap(names, { read: () => namesOnMap(x, app), move: (way) => nextPiece(x, app, way), where: (at) => placeOnMap(x, at), left: () => most - (Date.now() - from), stop });
      const image = (await mapNow(x, app)).image, others = r.names.slice(-40).join(", ");
      mapZoom.set(x, zoom);
      rt.log?.(`geo: looked for ${names.join(" / ")}: ${r.hits.map((h) => `“${h.read}” ${h.sure} at ${h.place}`).join(", ") || "not found"}, ${r.pieces} pieces at zoom ${zoom}, ${((Date.now() - from) / 1000).toFixed(1)} s`);
      const here = r.hits.find((h) => h.piece === r.pieces), far = r.hits.filter((h) => h !== here).slice(0, 3).map((h) => `“${h.read}” near [${h.place}]`).join("; ");
      return { text: r.hits.length
        ? `ok: ${here ? `“${here.read}” stands at [${here.at}] in this picture of the map. Closer: {geo: {map: {at: [${here.at}]}, by: 3}}.` : ""}${far ? ` ${here ? "Also read" : "Only within a longer name"}: ${far} (up to 7 km off: {geo: {map: [lat, lon], zoom: 12}}).` : ""} A name can stand in several places: compare the road's shape before the pin.`
        : `ok: ${names.join(", ")} not found in ${r.pieces} pieces of the map at zoom ${zoom} about there (100 points are about ${across} km). Names there: ${others}. Another place, or zoom 14 for hamlets, streams and streets, 10 for a whole region.`, images: [image] };
    }
    if (a.map || (exact && a.pin && !byPicture)) {
      now("Looking at the map");
      const { image, zoom, across } = await mapPicture(x, app, Array.isArray(a.map?.at) ? { at: a.map.at, by: a.by } : { pin: a.map ?? a.pin, zoom: a.zoom ?? 13 }, { signal });
      mapZoom.set(x, zoom);
      return { text: `ok: ${a.map ? "" : "not guessed yet: "}the game's map, zoom ${zoom}, ${image.width} wide, 100 points are about ${across} km. Closer: {map: {at: [x, y]}, by: 3}; the pin there: {pin: {at: [x, y]}}.`, images: [image] };
    }
    if (!a.pin) {
      if (await closeMap(x, app) && standing.has(x)) standing.get(x).there = false; // the click that opens the map again moves the pin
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
      const o = await opening(x, app, a.quick || a.go, stop);
      const passed = film?.length ? ` Then, small, what lay ahead on the way after ${film.map((f) => f.n).join(", ")} moves; something to read there: go back so far and read it.` : "";
      return { text: `ok: ${said.length ? `${said.join("; ")}. ` : ""}${o.text}${passed}`, images: [...o.images, ...(film ?? []).map((f) => f.picture)], ...(!a.go && { round: true, map }) };
    }
    const looked = unsure.get(x) ?? 0;
    if (!a.quick && !byPicture && looked < looksFor(a.within)) {
      unsure.set(x, looked + 1);
      now("Driving along the road");
      await drive(x, app, stretch(a.within, looked), false, stop);
      now("Looking around");
      await sleep(FRESH_MS);
      return { text: `ok: not guessed yet, you were not sure within ${SURE_KM} km and there is time. Here is ${looked ? "still more of the road" : "more of the road"}, full circle. ${ALL} What speaks for and against your place? Then pin again, with "within" in km as you now judge it.`, images: await around(x, app, stop) };
    }
    if (exact && early(clockOf(x)) && !isMatched(a, byPicture && mapZoom.get(x))) {
      now("Placing the pin");
      const p = await pinOnPicture(x, app, byPicture, { stop, log: (m) => rt.log?.(m) });
      clockOf(x).best = [p.lat, p.lon];
      standing.set(x, { pin: [p.lat, p.lon], there: true });
      return { text: `ok: the pin stands there and is guessed when the time is up; not guessed yet, the spot is not matched. ${NOT_YET}`, images: [await shot(x, app)] };
    }
    unsure.set(x, 0);
    const at = byPicture ? null : coordinates(a.pin);
    if (at && onLandNear(at.lat, at.lon).sea) return { text: `error: ${at.lat}, ${at.lon} lies in the open sea, no land within 300 km, so nothing was guessed: check the signs of latitude and longitude and pin again` };
    let stands = at && [at.lat, at.lon];
    const stood = standing.get(x);
    now("Placing the pin");
    if (stood?.there && at && a.quick && stood.pin[0] === at.lat && stood.pin[1] === at.lon) said.push("the pin that stood on the map");
    else if (byPicture) { const p = await pinOnPicture(x, app, byPicture, { stop, log: (m) => rt.log?.(m) }); stands = [p.lat, p.lon]; said.push(p.said); }
    else said.push(await placePin(x, app, { pin: a.pin, zoom: a.zoom }, { signal, log: (m) => rt.log?.(m) }));
    if (!(await until(x, app, (ls) => has(ls, /button GUESS$/i), 1500))) return { text: `error: ${said[0]}, but the page did not take it` };
    if (a.guess === false) return { text: `ok: ${said.join("; ")}; not guessed yet`, images: [await shot(x, app)] };
    stop();
    now("Guessing");
    await x.key(app, "space");
    const r = await points(x, app);
    if (!r) return { text: `ok: ${said[0]}, guessed; the page shows no result yet (others may still be guessing)`, images: [await shot(x, app)], over: true };
    said.push(`${r.points} points${r.distance ? `, distance ${r.distance}` : ""}`);
    rt.log?.(`geo: ${said.join("; ")} in ${Date.now() - t0} ms`);
    await writeDown(x, app, rt, stands, r, a.byClock);
    if (a.next === false) return { text: `ok: ${said.join("; ")}`, over: true };
    stop();
    await x.key(app, "space");
    forgetView(x);
    if (r.last) { await sleep(1500); return { text: `ok: ${said.join("; ")}. That was the last round: the total is on the screen. The game is over: finish now and say the total. Press nothing here (space would begin another game); another game only when they asked for more than one, with {geo: {play: \"...\"}}.`, images: [await shot(x, app)], over: true }; }
    if (!(await until(x, app, (ls) => has(ls, TO_PIN), 9000))) return { text: `ok: ${said.join("; ")}; the next round has not opened yet`, images: [await shot(x, app)], over: true };
    now("Looking around");
    await sleep(FRESH_MS);
    const o = await opening(x, app, a.quick, stop);
    return { text: `ok: ${said.join("; ")}. Next round. ${o.text}`, images: o.images, round: true };
  } catch (e) { rt.log?.(`geo: ${e.message}`); return { text: `error: ${said.length ? `${said.join("; ")}; then ` : ""}${e.message}` }; }
}
