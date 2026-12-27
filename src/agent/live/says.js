// What a search says that was opened while the person was still speaking. Its tab lies behind the others, and going through the tabs one by one took a call
// and some two seconds for each (speak-early and speak-more, 27 Dec 2026): so the text is read there, as soon as it stands, and goes along with the sentence.
// Only Safari, and only where Jarvis may already talk to it: nobody is ever asked for that here. Off: OPENSKYDIVE_SPEAK_SAYS=0 or agent.speakSays: false.
import { applescript } from "../../osa/pool.js";
import { mayNow } from "../native-tools/may-script.js";

const FIRST_MS = 900, AGAIN_MS = 700, LAST_MS = 7000, MOST = 800, LONG = 45;
const quoted = (s) => `"${String(s).replace(/["\\]/g, "")}"`;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms).unref?.(); });

/** The sentences of a page of results without its buttons and headings: from the first long line on, each line once. */
export function gist(text, most = MOST) {
  const lines = String(text ?? "").replace(/\[(?:Début|Fin|Start|End|Beginning|Anfang|Ende|Inicio)\b[^\]]{0,40}\]/gi, "").split(/[\n\r\u2028\u2029]+/).map((l) => l.replace(/[\u00a0\s]+/g, " ").trim());
  const from = lines.findIndex((l) => l.length >= LONG);
  if (from < 0) return "";
  const kept = [];
  let room = most;
  for (const l of lines.slice(from)) {
    if ((l.length < 25 && !/\d/.test(l)) || l.length < 6 || /^https?:\/\/\S+(?: › .*)?$/.test(l) || kept.includes(l)) continue;
    if (room < 40) break;
    kept.push(l.slice(0, room));
    room -= l.length + 1;
  }
  return kept.join("\n");
}

/** Reads the tab of the search `o` until its words stand still; `o.says` always holds the newest. */
export async function readSays(o, { script = applescript, may = mayNow, pause = wait, now = Date.now } = {}) {
  if ((o.app ?? "Safari") !== "Safari" || !await may("com.apple.Safari").catch(() => false)) return;
  const one = encodeURIComponent(o.q), ways = [...new Set([`q=${one}`, `q=${one.replace(/%20/g, "+")}`])];
  const src = `tell application "Safari"
repeat with w in windows
repeat with t in tabs of w
set u to URL of t
if u is not missing value and u contains "google." and (${ways.map((w) => `u contains ${quoted(w)}`).join(" or ")}) then return text of t
end repeat
end repeat
end tell
return ""`;
  const end = now() + LAST_MS;
  await pause(FIRST_MS);
  for (let was = null; now() < end && !o.gone; await pause(AGAIN_MS)) {
    const said = gist(await script(src, { timeout: 2500 }).catch(() => ""));
    if (said) o.says = said;
    if (said && said === was) return;
    was = said;
  }
}
