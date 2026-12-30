// The tabs of Safari that show a game Jarvis started itself, told by their address (own-games.js), so that one of them takes the next map and the
// others go. Titles do not tell: every game on one map is called alike, and after a restart nobody remembered whose a tab was, so each one stayed
// and the next game got a new one (1 tab became 3, 30 Dec 2026). A tab whose address is not on that list is the user's and is never touched.
import { applescript } from "../../osa/pool.js";
import { isOwnGame } from "./own-games.js";

const SAFARI = /^(?:safari|com\.apple\.safari)$/i, LOOK_MS = 4000, ACT_MS = 6000;
// Each question to Safari took 1.2 s with a globe on the page (30 Dec 2026): one for the whole row, and everything after it by the address alone.
const LIST = 'tell application "Safari" to get URL of tabs of front window';
const quoted = (s) => `"${String(s).replace(/["\\]/g, "\\$&")}"`;
const rowOf = (s) => String(s ?? "").split(/,\s*|[\r\n]+/).map((u) => u.trim()).filter(Boolean);
const tidy = (script, spare) => script(`tell application "Safari"\n${spare.map((u) => `close (tabs of front window whose URL is ${quoted(u)})`).join("\n")}\nend tell`, { timeout: ACT_MS });

/** Makes sure a tab with a game of Jarvis's own is in front, so that the next map may go into it; its other ones close, without being waited for.
 * `shown`: the address in front now. True when the next map may go there. */
export async function reuseOwnGame(app, shown, { script = applescript, own = isOwnGame, log = () => {} } = {}) {
  if (!SAFARI.test(String(app))) return false;
  const list = script(LIST, { timeout: LOOK_MS }).then(rowOf), shut = (keep) => list.then((row) => {
    const spare = [...new Set(row.filter((u) => own(u) && u !== keep))];
    return spare.length ? tidy(script, spare).then(() => log(`geo: ${spare.length} tab(s) with older games of its own closed`)) : null;
  }).catch((e) => log(`geo: older tabs stay: ${e.message}`));
  if (own(shown)) { reuseOwnGame.closing = shut(shown); return true; }
  const keep = (await list.catch(() => [])).findLast(own);
  if (!keep) return false;
  try { await script(`tell application "Safari" to set current tab of front window to (first tab of front window whose URL is ${quoted(keep)})`, { timeout: LOOK_MS }); } catch { return false; }
  reuseOwnGame.closing = shut(keep);
  return true;
}
