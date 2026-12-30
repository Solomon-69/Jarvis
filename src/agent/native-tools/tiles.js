// "Play 2048": opens the game when it is not in front and plays it move by move without the AI between them (games/tiles). A game that stands there is
// played on. To the 2048 tile, or as far as it goes when the words say so.
import { frontApp } from "../../executor/pen.js";
import { playTiles } from "../../games/tiles/player.js";
import { runWebGo } from "../live/web-tools.js";
import { showOpenTab } from "./open-tab.js";
import { pressed } from "./menu-button.js";

const GAME = "https://play2048.co", OPEN_MS = 12_000, POLL_MS = 500, LONGEST_MS = 40 * 60_000, AFTER_MS = 1200, LOST = 8;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** { until } when the words want 2048 played now, else null: "play 2048", "play 2048 until 4096", "play 2048 as far as you can". */
export function wantsTiles(words) {
  const t = String(words ?? "").trim().toLowerCase();
  if (!/^\W*(?:(?:hey )?jarvis\W+)?(?:(?:please|can you|could you|now|go and) )*(?:play|open|start|do)\b[^?]*\b2048\b/.test(t) || /\b(?:how|rules?|explain|build|code|make|write|video|tutorial)\b/.test(t)) return null;
  const goal = /\b(?:until|till|up to|to|reach|get|make it to)\b[^.]*?\b(512|1024|4096|8192|16384)\b/.exec(t)?.[1];
  return { until: goal ? Number(goal) : /\b(?:as (?:far|high|long|well) as|high ?score|best score|until (?:the end|it'?s over|you lose|you can'?t)|never stop|keep going)\b/.test(t) ? null : 2048 };
}

export async function runTiles({ until = 2048 } = {}, { rt, signal, go = runWebGo, back = showOpenTab, front = frontApp, wait = sleep, play = playTiles, now = Date.now } = {}) {
  const x = rt?.engine?.x ?? rt?.executor;
  if (typeof x?.capture !== "function" || typeof x?.key !== "function") return { text: "error: no keys can be pressed here" };
  const stopped = () => signal?.aborted === true, page = async (app) => String((await x.page?.(app).catch(() => null))?.url ?? "");
  let app = (await front().catch(() => null))?.name ?? "Safari", r = null, moves = 0, goal = until, lost = 0;
  if (!/\b2048\b|play2048/i.test(await page(app)) && await back("play2048.co")) app = "Safari";
  else if (!/\b2048\b|play2048/i.test(await page(app))) { const o = await go({ url: GAME }, { rt }); if (/^error/.test(o?.text ?? "")) return { text: o.text }; app = o?.app ?? "Safari"; }
  const begun = now(), wish = { until }; // the goal can change while it plays ("play until 8192", long.js)
  if (rt) rt.tiles = wish;
  while (!stopped()) {
    if (wish.until !== until) { until = wish.until; goal = Number.isFinite(until) ? until : null; }
    // The page lies over the board. A won game goes on: a new one would throw it away. Only one that is over is begun again.
    if (await pressed(x, app, "Keep Going")) await wait(AFTER_MS);
    else if (await pressed(x, app, "Start Over|Try Again|Play Again")) { await wait(AFTER_MS); if (await pressed(x, app, "Start New Game")) await wait(AFTER_MS); }
    const it = await play(x, app, { until: goal ?? Infinity, stop: () => stopped() || now() - begun > LONGEST_MS || wish.until !== until });
    moves += it.moves; if (it.moves) rt?.log?.(`2048: ${it.moves} moves in ${it.ms} ms, ${Math.round(it.ms / it.moves)} ms each, read anew ${it.reads} times, biggest ${it.biggest}${it.over ? ", over" : it.lost ? ", board lost" : ""}`); if (it.cells || !r) r = it;
    if (wish.until !== until) continue;
    if (it.over || it.stopped || (goal && it.moves && it.biggest >= goal)) break;
    if (goal && it.cells && !it.moves && it.biggest >= goal) { goal = it.biggest * 2; continue; } // it stands there already: the next one
    if (it.cells && it.moves && ++lost <= LOST) continue; // the won page has come up in between, or a picture was missed
    if (it.cells || now() - begun > OPEN_MS) break;
    await wait(POLL_MS);
  }
  if (stopped()) return { app, text: "stopped by the user" };
  if (!r?.cells) return { app, text: "error: 2048 is open, but no board is to be seen: something lies over it, or the page still loads" };
  rt?.log?.(`2048: ${moves} moves in ${now() - begun} ms, biggest ${r.biggest}${r.over ? ", over" : r.lost ? ", board lost" : ""}`);
  if (goal && r.biggest >= goal) return { app, text: `ok: I made the ${r.biggest} tile${moves ? ` in ${moves} moves` : ""}. The game can go on from there.` };
  if (r.over) return { app, text: `ok: The game is over after ${moves} moves. My biggest tile is ${r.biggest}.` };
  return { app, text: `error: ${r.lost ? "the board can no longer be read" : "the time is up"}; the biggest tile is ${r.biggest} after ${moves} moves. If a box lies over the game, close it and play on by hand or ask again` };
}
