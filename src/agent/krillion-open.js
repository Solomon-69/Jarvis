// "Open Krillion" and every way of saying it: the game opens at once by its address, in the one tab, while the AI still thinks, and the day's
// answers are fetched beside it, so that they are there before the first question (Solomon, 29 Dec 2026). To open it means to play it.
import { runWebGo } from "./live/web-tools.js";
import { fetchAhead } from "./native-tools/krillion.js";
import { krillionName } from "./krillion-name.js";

const SITE = "https://krillion.io/", FRESH_MS = 5_000;
const NAME = /\bkrillion\b/i;
const STARTS = /\b(?:play|start|open|launch|begin|go (?:to|on)|let'?s|do|win|have a go|fire up|bring up|pull up|get me|solve|jouer?|joue|ouvre|lance|spiel\w*|juega|abre)\b/i;
/** Not a wish to play now: a question about it, an end to it, or something to be written, sent or done later. */
const NOT = /^\W*(?:(?:hey )?jarvis\W+)?(?:close|quit|leave|stop|exit|pause|how|what|why|who|when|where|which|is|are|does|did|don'?t|never|write|note|remind|search|email|message|tell|explain|look up)\b|\b(?:later|tomorrow|tonight|yesterday|archive|leader ?boards?|settings|account|(?:don'?t|do not|never|without) (?:play|open|start))\b/i;
const last = new WeakMap();

export const wantsKrillion = (words) => {
  const t = krillionName(String(words ?? "").replace(/’/g, "'")).trim();
  return NAME.test(t) && t.length <= 200 && !NOT.test(t) && (STARTS.test(t) || /^\W*(?:(?:hey )?jarvis\W+)?(?:one in a )?krillion\W*(?:please\W*)?$/i.test(t));
};

/** At the start of a request: {did, instruction}, or null when the words want no game now. Any word about the game fetches the answers ahead. */
export function beginKrillion(rt, words, { go = runWebGo, ahead = fetchAhead, now = Date.now } = {}) {
  if (!NAME.test(krillionName(String(words ?? "")))) return null;
  ahead();
  const x = rt?.engine?.x ?? rt?.executor;
  if (!wantsKrillion(words) || typeof x?.go !== "function") return null;
  const t0 = now();
  if (!(t0 - (last.get(x) ?? -FRESH_MS) < FRESH_MS)) {
    last.set(x, t0);
    go({ url: SITE }, { rt }).then((r) => rt.log?.(/^error/.test(r?.text ?? "") ? `krillion: not opened: ${r.text}` : `krillion: open after ${now() - t0} ms`), (e) => rt.log?.(`krillion: not opened: ${e.message}`));
  }
  return { did: "krillion.io is opening in the browser for you, do not open it again. Your first step is {krillion: \"answers\"}, which has them ready; then press play and give them. When it says that they are not out yet, do not press play on today's dive; the free Endless Dives at krillion.io/unlimited/classic can be played at any time",
    instruction: /\b(?:play|win|solve)\b/i.test(words) ? words : `${String(words).replace(/[\s.!]+$/, "")}, and play today's game to its end` };
}
