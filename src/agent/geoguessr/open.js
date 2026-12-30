// Opens a game of GeoGuessr by its address in the one tab and presses Play: at once, beside the AI, which finds the first round open when it
// begins to think. One way in for every wording (Solomon, 29 Dec 2026: only a certain sentence led to a good game).
import { runWebGo } from "../live/web-tools.js";
import { addressOf, wantedMap } from "./maps.js";
import { tidyOf } from "../tidy.js";
import { startedGame } from "./own-games.js";
import { applyStyle, freshStyle, styleIn } from "./styles.js";

const POLL_MS = 100, PLAY_MS = 12_000, ROUND_MS = 12_000, FRESH_MS = 90_000, LARGE_MS = 1500, PRESS_AGAIN_MS = 900, NOTE_TRIES = 20, NOTE_MS = 500;
const SITE = "Safari";
const PLAY = /^(\d+) (?:button|link)(?: \([^)]*\))? (?:PLAY|JOUER|SPIELEN)\b(?! (?:AGAIN|WITH))/i, ROUND = /button(?: \(disabled\))? (?:PLACE YOUR PIN|GUESS$)/i;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** The game that is being opened: per browser hand (engine.x). */
const opening = new WeakMap();

async function press(x, slug, stop) {
  const lines = async () => String(await x.ax(SITE).catch(() => "")).split("\n").map((l) => l.trim());
  const here = async () => String((await x.page?.(SITE).catch(() => null))?.url ?? "");
  let pressed = 0, came = false;
  for (const end = Date.now() + PLAY_MS + ROUND_MS; Date.now() < end; await sleep(POLL_MS)) {
    stop();
    const url = await here();
    if (url && !url.includes(`/maps/${slug}`) && !/geoguessr\.com\/(?:[a-z-]{2,5}\/)?game\//.test(url)) continue; // the page from before is still there
    if (url.includes(`/maps/${slug}`)) came = true;
    else if (came) startedGame(url); // whoever pressed Play on the page Jarvis opened: a game not noted here kept its tab for ever (30 Dec 2026)
    const ls = await lines();
    if (pressed && ls.some((l) => ROUND.test(l))) return startedGame(url);
    const at = PLAY.exec(ls.find((l) => PLAY.test(l)) ?? "")?.[1];
    if (at && url.includes(`/maps/${slug}`) && Date.now() - pressed > PRESS_AGAIN_MS) await x.click(SITE, Number(at)).then(() => { pressed = Date.now(); }, () => {}); // the page still moves: at the next look
  }
  throw new Error(pressed ? "Play was pressed, but no round opened" : "the page of the map has no Play button now: look at Safari");
}

/** A game that was stopped while it opened is Jarvis's all the same: its address is noted as soon as it shows, or its tab stayed for ever (30 Dec 2026). */
async function noteLater(x, slug) {
  for (let i = 0; i < NOTE_TRIES; i++, await sleep(NOTE_MS)) {
    const url = String((await x.page?.(SITE).catch(() => null))?.url ?? "");
    if (/geoguessr\.com\/(?:[a-z-]{2,5}\/)?game\//.test(url)) return startedGame(url);
    if (!url.includes(`/maps/${slug}`)) return;
  }
}

/** The window as large as it goes: in one left narrow by a task before, the game's own map was not recognised (28 s lost, twice, 30 Dec 2026). */
const large = (rt) => Promise.race([Promise.resolve().then(() => tidyOf(rt)?.pair?.(SITE)).catch((e) => rt?.log?.(`geo: window: ${e.message}`)), sleep(LARGE_MS)]);

/** Opens the map and its first round; the same map just asked for is not opened twice. */
export function openGame(rt, map, { signal = null, go = runWebGo } = {}) {
  const x = rt?.engine?.x ?? rt?.executor, was = opening.get(x);
  if (was && was.slug === map.slug && !was.used && Date.now() - was.at < FRESH_MS) return was;
  const t0 = Date.now(), stop = () => { if (signal?.aborted || it.over) throw signal?.reason ?? new Error("stopped by the user"); };
  const it = { ...map, at: t0, used: false, over: false };
  it.done = (async () => {
    const r = await go({ url: addressOf(map.slug) }, { rt });
    if (/^error/.test(r?.text ?? "")) throw new Error(r.text.replace(/^error: /, ""));
    await large(rt); // before the first round is looked at
    await press(x, map.slug, stop).catch((e) => { noteLater(x, map.slug); throw e; });
    rt.log?.(`geo: ${map.name} open, first round after ${Date.now() - t0} ms`);
  })();
  it.done.catch((e) => rt.log?.(`geo: not opened: ${e.message}`));
  opening.set(x, it);
  return it;
}

/** The game that is being opened now and that no step has waited for yet. */
export const beginning = (rt) => { const it = opening.get(rt?.engine?.x ?? rt?.executor); return it && !it.used && Date.now() - it.at < FRESH_MS ? it : null; };

/** At the start of a request: what is told to the AI, or null when the words want no game now. */
export function beginGame(rt, words) {
  const x = rt?.engine?.x ?? rt?.executor;
  if (typeof x?.go !== "function") return null;
  const map = wantedMap(words);
  if (map) freshStyle(x, words); else applyStyle(x, styleIn(words)); // said without a map it counts for the game that is open
  if (!map) return null;
  openGame(rt, map);
  return `GeoGuessr is opening on the map “${map.name}” and Play is pressed for you. Your first step is {geo: "look"}: it waits for the round`;
}
