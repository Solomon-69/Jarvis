// The ways to play GeoGuessr, said before or during a game and changed at once (Solomon, 29 Dec 2026): "get 5k every time" (exact.js), "explain as you
// go", "play fast", "play normally". They can be combined; of two that exclude each other the last one said counts.
import { setExact, wantsExact } from "./exact.js";
import { walksBack } from "./notes.js";

const of = new WeakMap();
export const styleOf = (x) => of.get(x) ?? { fast: false, explain: false };
/** "No Move" and "NMPZ" (no moving, panning or zooming), the two rules players set themselves: `still` is "move" or "all". Kept by the hands, not left to
 *  the AI: told so in words, it drove on all the same, because a round opens with a drive (30 Dec 2026). */
const NO = "(?:no|without|don'?t|do not|not)", MOVING = "(?:mov(?:e|es|ing)|driv(?:e|ing))", TURNING = "(?:pan(?:ning)?|turn(?:ing)?(?: around)?|look(?:ing)? around|zoom(?:ing)?)";
const STILL = [
  { re: new RegExp(`\\bnmpz\\b|\\b${NO} ${MOVING}(?:,| and| or)* (?:${NO} )?${TURNING}(?:(?:,| and| or)* (?:${NO} )?${TURNING})*\\b`, "i"), still: "all" },
  { re: new RegExp(`\\b(?:nm|${NO}[- ]${MOVING})\\b(?: (?:along|down) the (?:road|street))?`, "i"), still: "move" },
  { re: /\b(?:you (?:can|may)|with) (?:move|moving|drive|driving)(?: again)?\b/i, still: false },
];
const NOT = "(?:don'?t|do not|stop|no more|without|quit)";
const EXPLAIN = "(?:explain(?:ing)?(?: (?:it|everything|yourself|your (?:thinking|guesses|clues)|what you (?:see|think|do|are doing)|the clues))?(?: to me)?(?: (?:as|while) (?:you|we) (?:go|play|do it))?|think(?:ing)? (?:out loud|aloud)|(?:tell|show) me (?:what you see|the clues|your thinking)(?: (?:as|while) you (?:go|play))?|walk me through (?:it|your thinking))";
const RULES = [
  { re: new RegExp(`\\b${NOT} ${EXPLAIN}\\b`, "i"), set: { explain: false } },
  { re: new RegExp(`\\b${EXPLAIN}\\b`, "i"), set: { explain: true } },
  { re: /\b(?:play|go|guess|be) (?:it |a bit |a lot |much |really |very )?(?:fast(?:er)?|quick(?:ly|er)?)\b|\bspeed (?:it )?up\b|\bspeed ?run\b/i, set: { fast: true }, exact: false },
  { re: /\b(?:play|go|back to|be) (?:it )?(?:normal(?:ly)?|the (?:normal|usual) way|as (?:usual|before))\b|\b(?:normal|usual) (?:way|speed|mode|style)\b/i, set: { fast: false, explain: false }, exact: false },
];
const FILLER = /\b(?:and|please|no|nope|nah|wait|sorry|actually|instead|but|well|so|oh|uh|uhm|um|i mean|now|then|just|ok(?:ay)?|hey|jarvis|from now on|again|a bit|every (?:time|round)|in (?:each|every|this|the) (?:round|game)|for me|can you|could you|will you|you|get|it|the rest|points)\b|[^\p{L}\p{N}]+/giu;

/** What the words ask for: {set, exact, only}; `only`: they say nothing else. Null when they name no style. A question about it changes nothing. */
export function styleIn(words) {
  let rest = String(words ?? "").replace(/[’]/g, "'"), exact = null;
  const set = {};
  if (/^\W*(?:why|how|what|did|do you|does|is|was|were|when|who)\b/i.test(rest) || walksBack(rest)) return null;
  if (wantsExact(rest)) { exact = true; set.fast = false; rest = rest.replace(/\b(?:get |score |make )?(?:the )?(?:5[,. ]?000|5 ?k|25[,. ]?000|25 ?k|(?:twenty[- ]?)?five thousand|full (?:points|score)|perfect score)\b/gi, " "); }
  const still = STILL.find((r) => r.re.test(rest));
  if (still) { set.still = still.still; rest = rest.replace(still.re, " "); }
  for (const r of RULES) { // the first that fits takes its words away, so "don't explain" is not read as "explain" as well
    if (!r.re.test(rest)) continue;
    rest = rest.replace(r.re, " ");
    Object.assign(set, r.set);
    if (r.exact === false && exact === null) exact = false;
  }
  return exact === null && !Object.keys(set).length ? null : { set, exact, only: !rest.replace(FILLER, "").trim() };
}

export function applyStyle(x, style) {
  if (!x || !style) return;
  of.set(x, { ...styleOf(x), ...style.set });
  if (style.exact !== null) setExact(x, style.exact);
}
/** A new game begins the usual way, with what its words ask for. */
export function freshStyle(x, words) { of.delete(x); setExact(x, false); applyStyle(x, styleIn(words)); }

/** What is said when only the style was changed. */
export const styleSaid = ({ set, exact }) => [exact ? "Going for 5,000." : set.fast ? "Playing fast." : set.fast === false && set.explain === false ? "Playing normally." : "", set.still === "all" ? "Without moving, turning or zooming." : set.still ? "Without moving." : set.still === false ? "Moving again." : "", set.explain ? "I'll explain as I go." : set.explain === false && set.fast === undefined ? "No more explaining." : ""].filter(Boolean).join(" ");
