// The first judgement of a round: the three pictures of its beginning go to a stronger model at once, while Jarvis drives on and looks round again, and the
// map opens at its answer without a step of the AI between. Measured offline on 36 saved rounds (29 Dec 2026): from these three pictures alone it reached
// 4,627 points in 4 s, the whole game with all its looking 4,609 after 20 to 140 s, the everyday model alone 4,504.
import { RULES_USED, rulesText } from "./rules.js";

export const PLACE_MODEL = "claude-opus-5-6";
/** The question. With `rules`, what lost rounds have taught stands in its middle; it is asked anew for each round, so that a new rule is there with the next. */
export const placePrompt = (rules = RULES_USED ? rulesText() : "") => "You are a world-class GeoGuessr player. You see street pictures of one spot, three for each full circle: ahead, then each a third further right; later ones are further along the road or closer looks. Weigh every clue: script and language, names, road lines, bollards, poles, plates, plants, soil, sun, houses, the camera car. Compare at least two candidate regions. " + (rules && `${rules} `) + "A name you can read decides; then give the place of that very street or village as exactly as you know it. Answer in exactly this form: one line of at most 30 words with the deciding clue and the place's name, beginning with NAMED when something readable names the town, village, street or road, else with UNNAMED. "
  + "Only when UNNAMED and one of the last three pictures shows a sign, board, plate or shop front too small to read that could name the place: a line READ n x y (picture's number among all, and the pixel of its middle, 1200 wide). Then a last line with nothing but latitude, longitude in degrees with four decimals. "
  + "When the question is instead where on the map the spot is, the last picture is the game's own map: find the very spot of picture 1 on it by what is written on both (street, shop, school, bridge, river), then by the shape of the road, its direction, junctions, bends, water and rails. Answer then with one line of at most 20 words with what fits, and a last line with nothing but SPOT x y (pixel on the map picture), or OUT when the spot must lie outside this map.";

/** { at: [lat, lon], says, named, read: [n, x, y] | null } from its answer, or null. The coordinates stand last. */
export function judged(answer) {
  const all = [...String(answer ?? "").matchAll(/(?<![\d.])(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)(?![\d.])/g)], m = all.at(-1);
  if (!m) return null;
  const at = [Number(m[1]), Number(m[2])];
  if (Math.abs(at[0]) > 85 || Math.abs(at[1]) > 180 || (!at[0] && !at[1])) return null;
  const before = String(answer).slice(0, m.index), read = /\bREAD\W+(\d+)\D+(\d+)\D+(\d+)/i.exec(before);
  return { at, named: /^\W*NAMED\b/i.test(before), read: read ? read.slice(1).map(Number) : null, says: before.replace(/\bREAD\W+\d.*$/ims, "").replace(/^\W*(?:UN)?NAMED\W*/i, "").replace(/\s+/g, " ").trim().slice(0, 240) };
}
/** How long a judgement is waited for. With 6 to 7 s, 23 of 80 first and 23 of 57 second ones were thrown away unread (29 Dec 2026), and the slow ones
 *  are no worse than the quick ones (4,747 against 4,573 points, 170 judged offline); 7 of 100 take longer than 10 s. */
export const WAIT_MS = 10_000, WAIT_USUAL_MS = 9000;
/** Asks for it; null when there is none within `most` ms, or no such model with this account. */
export async function judge(placer, pictures, { most = WAIT_MS, log = () => {} } = {}) {
  if (!placer || !pictures.length) return null;
  const from = Date.now();
  let late;
  const said = await Promise.race([placer.ask("Where is this?", "A round of GeoGuessr has just opened.", pictures).catch(() => null), new Promise((ok) => { late = setTimeout(ok, most, null); })]);
  clearTimeout(late);
  placer.renew?.();
  const r = judged(said);
  log(`geo: judgement on ${pictures.length} pictures: ${r ? `${r.at.join(", ")} (${r.named ? "named" : r.read ? "to read" : "unnamed"}: ${r.says.slice(0, 90)})` : "none"} after ${Date.now() - from} ms`);
  return r;
}
/** Where on the picture of the map the spot is: { at: [x, y], says }, "out", or null. */
export function spotted(answer, { width = 1470, height = 956 } = {}) {
  const said = String(answer ?? ""), m = [...said.matchAll(/\bSPOT\W+(\d+(?:\.\d+)?)\W+(\d+(?:\.\d+)?)/gi)].at(-1);
  if (!m) return /\bOUT\W*$/.test(said) ? "out" : null;
  const at = [Number(m[1]), Number(m[2])];
  return at[0] > 0 && at[1] > 0 && at[0] < width && at[1] < height ? { at, says: said.slice(0, m.index).replace(/\s+/g, " ").trim().slice(0, 240) } : null;
}
const SPOT_MS = 38_000; // later than this in a round the map is not asked about any more
/** The map is open at the judged place, which something readable names (without a name it is guesswork: 5 rounds on 30 Dec 2026, none better for it): the strong model finds the spot on it, closer and once more. `closer(at, by)` -> the next picture of the map, wider about the place without `at`. The last
 *  picture with the spot on it, or without one when it was not found: { map, spot }. */
export async function narrowed(placer, map, { streets, says, closer, log = () => {}, since = Date.now(), now = Date.now }) {
  let spot = null, wider = false;
  for (let i = 0; i < 3 && placer; i++) {
    const left = SPOT_MS - (now() - since), from = now();
    if (left < 3000) break;
    let late;
    const said = await Promise.race([placer.ask("Where on the map is this?", `Judged so far: ${says}`, [...streets, map.image]).catch(() => null), new Promise((ok) => { late = setTimeout(ok, Math.min(9000, left), null); })]);
    clearTimeout(late);
    placer.renew?.();
    const r = spotted(said, map.image);
    log(`geo: on the map, zoom ${map.zoom}: ${r === "out" ? "outside" : r ? `${r.at.join(" ")} (${r.says.slice(0, 90)})` : "none"} after ${now() - from} ms`);
    if (!r) break;
    if (r === "out") { spot = null; if (wider) break; wider = true; map = await closer(null, -2); continue; }
    spot = r;
    if (map.zoom >= STREET_ZOOM) break;
    map = await closer(r.at, 3); // doubled about that point, so it stays where it was in the picture
  }
  return { map, spot };
}
const STREET_ZOOM = 16;
/** From the first picture of a round on: later than this it is not judged again, so that the round ends under a minute (two of ten took 63 s). */
const LONGEST_MS = 24_000;
/** Nothing named the place yet: what could be read is looked at closely, else it goes on along the road, and it is judged once more with all of it, as fast
 *  players do (they drive in 24 of 25 rounds). `closer([n, x, y])` -> picture; `onward()` -> three pictures. */
export async function lookedFurther(placer, first, { here, further, closer, log, since = Date.now(), now: clock = Date.now }) {
  const left = () => LONGEST_MS - (clock() - since), most = () => Math.max(1000, Math.min(WAIT_USUAL_MS, left()));
  // A second look only when the first one saw something to read: otherwise it took 5 to 9 s and changed the points by about nothing (17 rounds of 29 Dec 2026: 3 better, 3 worse).
  if (left() < 4000 || (first && !first.named && !first.read)) return { place: first, pictures: [] };
  const six = await judge(placer, [...here, ...further], { log, most: most() }), now = six ?? first;
  if (!now || now.named || left() < 6000) return { place: now, pictures: [] };
  const n = now.read?.[0], close = n > here.length && n <= here.length + further.length ? await closer([n - here.length, now.read[1], now.read[2]]).catch(() => null) : null;
  // Without a sign to go close to, the round ends here: driving on took about 20 s, and then no time was left to judge what it saw (30 Dec 2026: 102 first
  // judgements, 68 second ones, 8 third ones; the same points, 52 s a round instead of 30).
  if (!close) return { place: now, pictures: [] };
  const last = left() < 3000 ? null : await judge(placer, [...here, ...further, close], { log, most: most() });
  return { place: last ?? now, pictures: [close] };
}
