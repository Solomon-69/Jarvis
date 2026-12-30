// The tabs of Safari that show a game Jarvis started itself, told by their address (own-games.js), so that one of them takes the next map and the
// others go. Titles do not tell: every game on one map is called alike, and after a restart nobody remembered whose a tab was, so each one stayed
// and the next game got a new one (1 tab became 3, 30 Dec 2026). A tab whose address is not on that list is the user's and is never touched.
import { applescript } from "../../osa/pool.js";
import { isOwnGame } from "./own-games.js";

const SAFARI = /^(?:safari|com\.apple\.safari)$/i, LOOK_MS = 2500, ACT_MS = 3000;
const LIST = `tell application "Safari"
set o to ""
set c to character id 9
repeat with w in windows
repeat with i from 1 to count of tabs of w
set u to URL of tab i of w
if u is not missing value and u contains "geoguessr.com/" then set o to o & (id of w) & c & i & c & (tab i of w is current tab of w) & c & u & linefeed
end repeat
end repeat
return (id of front window as text) & linefeed & o
end tell`;
const quoted = (s) => `"${String(s).replace(/["\\]/g, "\\$&")}"`;

/** Puts one tab with a game of Jarvis's in front and closes its other ones in that window: true when the next map may go into it. */
export async function reuseOwnGame(app, { script = applescript, own = isOwnGame } = {}) {
  if (!SAFARI.test(String(app))) return false;
  const [head, ...rows] = String(await script(LIST, { timeout: LOOK_MS }).catch(() => "")).split(/[\r\n]+/), front = Number(head);
  const tabs = rows.map((l) => l.split("\t")).filter((p) => p.length === 4).map(([w, i, now, url]) => ({ window: Number(w), index: Number(i), shown: now === "true", url: url.trim() })).filter((t) => t.window === front && own(t.url));
  if (!tabs.length) return false;
  const keep = tabs.find((t) => t.shown) ?? tabs.at(-1), spare = tabs.filter((t) => t !== keep).sort((a, b) => b.index - a.index);
  // Each address is looked at once more at the moment itself: the row may have changed meanwhile.
  const here = (t) => `URL of tab ${t.index} of window id ${front} is ${quoted(t.url)}`;
  const said = await script(`tell application "Safari"
if not (${here(keep)}) then return "moved"
set current tab of window id ${front} to tab ${keep.index} of window id ${front}
${spare.map((t) => `if ${here(t)} then close tab ${t.index} of window id ${front}`).join("\n")}
return "ok"
end tell`, { timeout: ACT_MS }).catch(() => "");
  return String(said).trim() === "ok";
}
