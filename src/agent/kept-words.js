// What the user asked Jarvis to remember, understood by Jarvis itself: no agent has to think of it, whichever one is connected. Two kinds:
// a rule for a place ("Every time I go on this website, first go to this section") and any other lasting wish or fact.
const tidy = (s) => String(s ?? "").replace(/[“”]/g, '"').replace(/[’]/g, "'").replace(/\s+/g, " ").trim().replace(/^(?:(?:hey|ok|okay|so|and|well|please|jarvis|can you|could you|i want you to|i'd like you to)[,\s]+)+/i, "").replace(/[.!\s]+$/, "");

const LEAD = "(?:(?:please |and )?(?:remember|keep in mind|note|make sure)(?: for next time)?(?: that| this| to)?[,: ]+|(?:from now on|in future|in the future|always)[,: ]+)*";
const WHEN = "(?:every ?time|each time|any ?time|when(?:ever)?|if|à chaque fois que|chaque fois que|quand)";
const GO = "(?:go|get|come|open|visit|use|launch|start|land|am|are|'m|'re|log|look|vais|ouvre)(?:s|es)?(?: up| back)?(?: ?(?:on ?to|in ?to|onto|into|on|to|in|at|sur|dans))?";
const VERB = "(?:go|open|click|show|scroll|search|turn|play|select|choose|press|close|check|type|read|make|set|switch|start|tell|take|bring|jump|put|pause|mute|sort|zoom|look|find|get|hide|create|add|va|ouvre|clique|montre)";
const FIRST = "(?:(?:always|first(?: of all)?|then|do this first|d'abord|toujours|i want you to|i'd like you to|you (?:should|must|have to|need to|can)|make sure (?:that )?(?:you |to )?|to|please)[,: ]+)*";
const RULE = new RegExp(`^${LEAD}${WHEN} (?:i|you|we|je|tu|on)(?: |')?(?:want (?:you )?to |ask you to |tell you to )?${GO} (.+?)(?:\\s*,\\s*(?:and |then )?|\\s+(?=first\\b|always\\b|then\\b|you should\\b|you must\\b|i want you\\b|d'abord\\b)|\\s+(?=${VERB}\\b))${FIRST}(.+)$`, "i");
const TURNED = new RegExp(`^${LEAD}(?:first |always |always first )*(${VERB} .+?)(?: first)?,? ${WHEN} (?:i|you|we) ${GO} (.+)$`, "i");
const SMALL = /^(?:the|my|this|that|a|an|le|la|les|mon|ma)\s+|\s+(?:the )?(?:website|web site|site|webpage|web page|homepage|app|application|page)$/gi;

/** "wikipedia.org", "the BBC News website" -> "wikipedia", "bbc news": how a place is said and written. */
export const placeWords = (s) => {
  let t = tidy(s).toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
  for (let was = ""; was !== t;) { was = t; t = t.replace(SMALL, "").trim(); }
  return t.replace(/\/.*$/, "").replace(/\.(?:com|org|net|fr|co\.uk|io|app|dev|tv|gov|edu|ai)$/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
};

/** A rule for a place: { place, act }, or null for any other line. */
export function placeRule(line) {
  const t = tidy(line), a = RULE.exec(t), b = a ? null : TURNED.exec(t);
  const [place, act] = a ? [a[1], a[2]] : b ? [b[2], b[1]] : [];
  if (!place || !act || place.split(" ").length > 6 || act.length < 4) return null;
  return { place: tidy(place), key: placeWords(place), act: act.replace(/^(?:first|always|then)\s+/i, "").replace(/\s+(?:first|before anything else)$/i, "").trim() };
}

const HERE = /^(?:this|that|ce|cette)(?: (?:web ?site|site|page|web ?page|app|application))?$/i;
/** "this website" names the page in front: `here` is its host or the app's name. */
export const isHere = (place) => HERE.test(tidy(place));

const KEEP = /^(?:remember|keep in mind|from now on|in (?:the )?future|always|never|retiens|souviens-toi|désormais|toujours|jamais)\b/i;
const LIST = /^(?:what|which)(?: things| rules)? (?:do you (?:still )?(?:remember|have (?:saved|remembered|kept))|have (?:i|you) (?:(?:asked|told) you to )?(?:remember(?:ed)?|kept|saved)|did i (?:ask|tell) you to remember)\b|^(?:show|list|tell|read)(?: me)? (?:everything |all |what )?(?:you(?:'ve)? (?:remember(?:ed)?|kept)|(?:my |the |your )?(?:rules|memory|memories))\b|^do you remember (?:anything|my rules)/i;
const DROP = /^(?:(?:forget|stop remembering|don't remember|no longer remember|oublie)|(?:delete|remove|drop|cancel)(?= (?:the |my |that )?(?:rule|memory|thing you remember)))\s+(?:about |that |what i (?:said|told you) about )?(?:(?:the|my|that) (?:rule|memory|thing)s? (?:about|for|on|with|to|that|of) )?(.+)$/i;

/** { add } | { drop } | { list: true } | null, from the user's own words. Anything unclear is left to the agent. */
export function keepWords(said) {
  const t = tidy(said);
  if (!t || t.length > 300 || /[\n]/.test(said)) return null;
  if (LIST.test(t)) return { list: true };
  const drop = DROP.exec(t);
  if (drop) return { drop: drop[1].trim() };
  if (/\?$/.test(String(said).trim())) return null;
  if (placeRule(t)) return /^(?:if|when) /i.test(t) && !/\b(?:always|first)\b/i.test(t) ? null : { add: t };
  if (!KEEP.test(t) || /^never ?mind\b/i.test(t) || /^remember (?:when|how|the time|me|to (?!always|never))/i.test(t)) return null;
  if (/\b(?:right now|and now|today|tonight|tomorrow|at \d)\b/i.test(t)) return null; // something to do as well, or a reminder
  const line = t.replace(/^(?:remember|keep in mind)(?: that| this)?[,: ]+(?:to (?=always|never))?/i, "");
  return line.split(" ").length < 3 ? null : { add: line };
}

const LOOSE = new Set("the a an my your this that it to on in of for and is are first go open i you every time when whenever always rule about site website page app from now".split(" "));
export const mainWords = (s) => (String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 1 && !LOOSE.has(w));

/** Whether "forget the Wikipedia rule" means this line. */
export function names(line, words) {
  const all = mainWords(words), has = new Set(mainWords(line));
  return all.length > 0 && all.every((w) => has.has(w) || [...has].some((h) => h.length > 4 && w.length > 4 && (h.startsWith(w) || w.startsWith(h))));
}
