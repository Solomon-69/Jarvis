// "Put the letter to Ivo next to the budget", "put the two letters side by side": which two windows, and which one goes on which side. Two whole apps
// ("put Notes and Safari side by side") went without a model before and still go their own way (instant-mac.js).
import { asked } from "./say.js";

const APPS = { safari: "Safari", chrome: "Google Chrome", "google chrome": "Google Chrome", firefox: "Firefox", finder: "Finder", textedit: "TextEdit", "text edit": "TextEdit", preview: "Preview", notes: "Notes", pages: "Pages", numbers: "Numbers", keynote: "Keynote", word: "Microsoft Word", excel: "Microsoft Excel", mail: "Mail", calendar: "Calendar", claude: "Claude" };
const APP = Object.keys(APPS).sort((a, b) => b.length - a.length).join("|");
const PLAIN = "windows|documents|docs|files|ones", NOUN = "letters|notes|texts|versions|pdfs|drafts|sheets|spreadsheets|lists|pages|articles|copies|recipes|invoices|contracts|reports|essays|poems|plans|stories";
const BESIDE = "(?:side by side|(?:next to|beside|alongside) (?:each other|one another))", PUT = "(?:put|place|arrange|show|see|have|get|set|move|line up)(?: me)?", TWO = "(?:the two|both(?: of (?:the|these|those))?(?: the)?|these two|those two|these|my two)(?: open)?";
const SIDE = "(?: (?:on|to|onto|in))?(?: the)? (left|right)(?: half| side)?(?: of (?:the|my) screen)?";
const BOTH = new RegExp(`^${PUT} ${TWO}(?: (${APP})(?= (?:${PLAIN}|${NOUN})))?(?: (?:(${PLAIN})|(${NOUN})))? ${BESIDE}(?:,? (?:with |and )?(?:the )?(.+?) (?:on|to) the (left|right)(?: side)?)?$`, "i");
const TILE = new RegExp(`^(?:tile|split the screen between) ${TWO}(?: (${APP}))?(?: (${PLAIN}))?$`, "i");
const SIDES = new RegExp(`^${PUT} (.+?)${SIDE},? (?:and |with )?(?:${PUT} )?(.+?)${SIDE}$`, "i");
const PAIR = [new RegExp(`^${PUT} (.+?) (?:next to|beside|alongside|side by side with) (?!each|one another)(.+)$`, "i"), new RegExp(`^${PUT} (.+?) and (.+?) ${BESIDE}$`, "i")];
const HERE = /^(?:it|this|this one|this (?:window|document|letter|note|page|file|text|list|sheet))$/i;
/** Things inside a window, and words for more than one window. */
const NO_WINDOW = /\b(?:photos?|pictures?|images?|columns?|rows?|cells?|charts?|prices?|words?|paragraphs?|buttons?|icons?|slides?|shapes?|lines?|them|they|both|two|three|four|all|every|each|other|and|then)\b|[,;:"“”]/i;

function ref(words) {
  const s = words.trim();
  if (HERE.test(s)) return { front: true };
  const name = s.replace(/^(?:the|my|that|an?) /i, "");
  return !name || NO_WINDOW.test(name) || name.split(" ").length > 6 ? null : { name };
}
const isApp = (r) => !!r?.name && r.name.toLowerCase() in APPS;

/** { left, right } with { name } or { front: true }, or { both: noun, app?, left? | right? }, or null. */
export function sideWords(said) {
  const t = asked(said);
  if (!t) return null;
  let m = BOTH.exec(t) ?? TILE.exec(t);
  if (m) {
    const one = m[4] && ref(m[4]);
    if (m[4] && !one?.name) return null;
    return { both: (m[3] ?? "").toLowerCase(), ...(m[1] && { app: APPS[m[1].toLowerCase()] }), ...(one && { [m[5].toLowerCase()]: one }) };
  }
  let left = null, right = null;
  if ((m = SIDES.exec(t))) {
    if (m[2].toLowerCase() === m[4].toLowerCase()) return null;
    [left, right] = m[2].toLowerCase() === "left" ? [ref(m[1]), ref(m[3])] : [ref(m[3]), ref(m[1])];
  } else if ((m = PAIR[0].exec(t) ?? PAIR[1].exec(t))) [left, right] = [ref(m[1]), ref(m[2])];
  return left && right && !(left.front && right.front) && !(isApp(left) && isApp(right)) ? { left, right } : null;
}
