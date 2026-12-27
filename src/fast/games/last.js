// Which game a page is, once it has been played there to its goal (~/.local/state/jarvis/games.json, on this Mac only): the title of the page, the
// kind of game and until when. So "again" begins at once, and a page whose title does not say what it is gets known after the first time.
// Never kept: numbers that were shown, scores, places on the screen, addresses, sentences. Off with agent.games: false or OPENSKYDIVE_GAMES=0.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isOff } from "../../agent/switches.js";
import { platform } from "../../platform/index.js";

const KEEP = 60, LONGEST = 160;
const FILE = () => join(process.env.OPENSKYDIVE_LOG_DIR || platform.stateDir(), "games.json");
let all = null, latest = 0, since = 0;
const load = () => { if (!all) try { all = JSON.parse(readFileSync(FILE(), "utf8")); } catch { all = {}; } return all; };
export const forgetGames = () => { all = null; latest = 0; since = 0; };
/** Something else was asked for: from then on "again" is no longer the game (a question about it changes nothing). */
export const askedSince = (words, now = Date.now()) => { if (!/^\W*(?:(?:and|so)\W+)?(?:how|what|which|who|when|where|why|did|was|is|are|do|does)\b/i.test(String(words))) since = now; };
/** Was a game played a short while ago, and nothing else asked since? Then "again" may mean that one. */
export const playedLately = (now = Date.now()) => latest > since && now - latest < 60 * 60_000;

/** {game, title, goal} of the page with this title, or null. */
export function lastGame(title) { const r = !isOff("OPENSKYDIVE_GAMES") && title ? load()[title] : null; return r ? { game: r.game, title, goal: r.goal } : null; }

/** Kept after a game was played to its goal; the page is asked for its title only then. */
export async function played(x, app, game, goal, now = Date.now()) {
  if (isOff("OPENSKYDIVE_GAMES")) return;
  const title = (await x.page?.(app).catch(() => null))?.title;
  if (!title || title.length > LONGEST) return;
  latest = now;
  all = Object.fromEntries(Object.entries({ ...load(), [title]: { game, goal, at: now } }).sort((a, b) => b[1].at - a[1].at).slice(0, KEEP));
  try { mkdirSync(join(FILE(), ".."), { recursive: true }); writeFileSync(`${FILE()}.tmp`, JSON.stringify(all), { mode: 0o600 }); renameSync(`${FILE()}.tmp`, FILE()); } catch { /* kept in memory only */ }
}
