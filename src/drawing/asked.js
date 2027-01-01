// The many ways a picture is asked for, brought to one: "draw …". On 31 December 2026 "open Excalidraw and draw a tiger in the forest" went past the
// drawing tool to the AI, which put a cartoon together from shapes in the user's own browser. The board that is named first or last is Jarvis's own
// anyway, so its name is taken off; so are slips of the tongue ("a lion, no, a tiger"). Another app that is named, a diagram or a shape stays as said.
const HEARD = [
  // "excali draw", "Excaledra", "Exceladraw", "X caller draw": however the name was heard.
  [/\b(?:e?x[ck]?[aeiy]?l?i?|excel(?: a)?|[ae]?x[- ]?[ck]+[aeiou]+l+[aeiouy]*r?)[- ]?d(?:raw(?:er)?|ra[wh]?|ro)\b/gi, "Excalidraw"],
  // "Excalodra", "Excaladra", "Exkelidro": x, l, d and r in this order, whatever stands between them.
  [/\b[ae]?x[- ]?[cks]*[aeiouy]*l+[aeiouy]*[- ]?d[aeiouy]*r[aeiouy]*[wh]?(?:er|n)?(?:'s)?\b/gi, "Excalidraw"],
  // "Open Excalibur draw in Safari and draw …", "open Escalidraw and draw …": what is opened to draw in, and begins like it, is the board.
  [/\b(open(?: up)?|launch|start|use|go to|bring up) (?!(?:excel|xcode|explorer|express|example|extra|external|excerpt|exercise)\b)(?:e[xs][ck]?|x)[\w-]*(?: (?!and\b|in\b|on\b|to\b|then\b)\w+){0,2}(?=(?: (?:in|on|with|using) (?:the |my )?(?:safari|google chrome|chrome|firefox|(?:web )?browser))?[\s,.]+(?:(?:and|then|to|uh|um)[\s,]+)+(?:draw|paint|sketch)\b)/gi, "$1 Excalidraw"],
  // "draw on an image of a tiger", "draw in a picture of": the small word was only heard.
  [/\b(draw|paint|sketch) (?:on|in|up|out|and|an|down) (?=(?:an?|the|some) (?:image|picture|photo|drawing|painting|sketch) of )/gi, "$1 "],
  [/\bfree[- ]?forms?\b/gi, "Freeform"],
  [/\bexcalidraw\s*(?:\.|\bdot\b)\s*com\b/gi, "Excalidraw"],
];
const PAGE = "(?:(?:the |my |an? |new )*excalidraw|(?:the |my |an? |your )?(?:white ?board|drawing (?:board|app|tool|program)))(?: (?:app|page|board|website|tab))?";
const WEB = "(?:safari|google chrome|chrome|firefox|brave(?: browser)?|microsoft edge|(?:the |my |a )?(?:web )?browser)(?: (?:app|tab|window))?";
const FIRST = new RegExp(`^(?:please |now |then |just )*(?:open(?: up)?|launch|start(?: up)?|go (?:on )?to|go on|head to|use|bring up|pull up|switch to|get|take|in|on|with|using)\\s+(?:${PAGE}|${WEB})(?:\\s+(?:in|on|with|using|and)\\s+(?:${PAGE}|${WEB}))?(?: for me| please)*[\\s,.!]*(?:(?:and|then|to|so)\\b[\\s,]*)*(?=\\S)`, "i");
/** "open Excel draw. Safari draw an image of a tiger" (31 Dec 2026): the board or the browser named once more, straight before the wish. */
const AGAIN = new RegExp(`^(?:${PAGE}|${WEB})[\\s,.!]+(?:(?:and|then|to)\\s+)*(?=(?:please |just )?(?:draw|paint|sketch|make|create)\\b)`, "i");
/** Letters of another script that slipped into an English sentence ("draw. איןsafari draw"): the hearing's mistake, nobody's word. */
const STRAY = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Thai}\p{Script=Devanagari}]+/gu;
const POLITE = "(?:(?:please|now|then|just|so|ok(?:ay)?|well|and|hey|jarvis|can you|could you|will you|would you|go and|i want you to|i(?:'d| would) like you to)[\\s,]+)*";
const NICE = "(?:(?:very|really|nice|beautiful|realistic|detailed|quick|big|small|good|great|new|digital|pretty|lovely|cool|colou?rful|simple|proper|another)[\\s,]+)*";
const DRAWN = "(?:drawing|painting|sketch|illustration|portrait|artwork)", SHOWN = "(?:picture|image)";
const MAKE = new RegExp(`^${POLITE}(?:make|create|do|generate|produce|design)\\s+(?:me |us )?(?:(?:an?|the|some|another|one)\\s+)?${NICE}(?:${DRAWN}|${SHOWN})\\s+(?:of|showing)\\s+(?=\\S)`, "i");
const WANT = new RegExp(`^${POLITE}(?:i(?:'d| would)? (?:really )?(?:want|need|like|love)(?: to (?:have|get|see))?|give me|get me|show me|(?:can|could|may) (?:i|we) (?:have|get)|let me have)\\s+(?:an?|the|some|another)\\s+${NICE}${DRAWN}\\s+(?:of|showing)\\s+(?=\\S)`, "i");
/** A picture of these is a screenshot, a disk image or somebody's own file. */
const NO_SUBJECT = /^(?:(?:the|my|this|that|your|our|an?)\s+)?(?:(?:whole|entire|current|full|hard|usb|start ?up|internal|external)\s+)*(?:screen|window|desktop|display|disk|disc|drive|volume|folder|file|website|web ?page|page|tab|system|layout|flow|process|mac)\b/i;
const APPS = "(?:freeform|notes?|keynote|pages|word|power ?point|google (?:docs|slides|drawings)|figma|canva|preview|paint(?:brush)?|ms paint|photoshop|illustrator|procreate|numbers|excel|minecraft)\\b(?! (?:board|draw))";
const BEFORE = new RegExp(`\\b(?:open(?: up)?|launch|start|use|go to|switch to|with|using)\\s+(?:(?:the|my|an?|new)\\s+)*${APPS}.*\\b(?:draw|paint|sketch|picture|drawing|painting)\\b`, "i");
const INSIDE = new RegExp(`\\b(?:in|on|into|with|using)\\s+(?:(?:the|my|an?|new)\\s+)*${APPS}`, "i");
/** "Drew a tiger", "Drawer a tiger", "Draw. A tiger.": how a short "draw" at the very start is misheard. "I drew a tiger" stays a story. */
const MISHEARD = /^((?:(?:ok(?:ay)?|so|well|and|please|now|just|hey|jarvis|yes|no|try again|al ?right)[\s,.!-]+)*)(?:dr(?:ew|awer|awers|awn|aws|awing|awed|aw(?=[.,!:;]))[\s.,!:;]+)(?=(?:me )?(?:an?|the|some)\s)/i;
const DRAW = /\b(?:draw|paint|sketch)\b/i;
const SLIP = "(?:no|nope|sorry|wait|i mean(?:t)?|rather|actually|scratch that|make (?:it|that))";
const NOUN = "(?:an?|the|some)";
const SLIPPED = new RegExp(`^(.*?\\b)(${NOUN}\\s[^,.;]{2,60}?)[\\s,.;]+${SLIP}[\\s,.]+(?:${SLIP}[\\s,.]+)*(?:(?:please )?(?:draw|paint|sketch|make (?:it|that))\\s+(?:me )?)?(${NOUN}\\s.+)$`, "i");
/** Begun, broken off and begun again: only what comes after the last beginning counts. */
const RESTART = /^(.*?\b)(?:draw|paint|sketch)\b[^.!?]{0,30}?[\s,.]+(?:no[\s,]+w(?:ait|eight|ay)|wait[\s,]+no|sorry|i mean|scratch that|hang on|hold on)[\s,.]+((?:draw|paint|sketch)\s+\S.*)$/i;
const PLACED = /\s(?:in|on|at|under|over|by|near|with|behind|beside|next to)\s/i;

/** "a lion, no, a tiger": the second one. "in the forest, no, the jungle": the jungle. */
function corrected(t) {
  const anew = RESTART.exec(t); // "draw a, no wait, draw a lion", also heard as "draw no weight, draw a lion" (31 Dec 2026)
  if (anew) t = `${anew[1]}${anew[2]}`;
  const m = SLIPPED.exec(t);
  if (!m) return t;
  const [, before, was, meant] = m;
  if (!PLACED.test(` ${was} `)) return `${before}${meant}`;
  if (PLACED.test(` ${meant} `)) return `${before}${meant}`;
  return t; // the thing or the place? The AI decides
}

/** Its own drawing board is named: while somebody still speaks, "open Excalidraw" is mostly the start of "… and draw a tiger" (31 Dec 2026). */
export const namesBoard = (words) => HEARD.reduce((s, [re, to]) => s.replace(re, to), String(words ?? "")).includes("Excalidraw") || /\bexcalidraw\b/i.test(String(words ?? ""));

/** "In this same tab can you draw a McLaren P1." (1 January 2027): the place is said first. It moves to the end, where it is understood. */
const TAB_FIRST = new RegExp(`^(${POLITE})((?:in|on|into|onto|using|with) (?:the |this |that |my )?(?:(?:same|open|existing|current|last) )?(?:excalidraw |drawing )?(?:tab|window|board|page|canvas|white ?board))[\\s,.]+(?=${POLITE}(?:draw|paint|sketch)\\b)(.*?)[\\s.!?]*$`, "i");
/** A start that names nothing to draw: "Hey, draw this.", "I want a drawing.", "Can you draw something for me?" */
const EMPTY_START = /^(?:(?:hey|hi|hello|jarvis|ok(?:ay)?|so|well|now|then|just|please|right|al ?right|listen|look|and|can|could|will|would|you|i|we|want|need|like|i'd|let's|let|me|us|to|do|make|help|start|try|have|get|for|with|this|that|it|one|something|anything|some|an?|the|my|another|new|next|quick|nice|little|thing|draw|paint|sketch|drawing|painting|picture|image|art|again|it's|is|here|go|on|yes|yeah|no|wait|sorry)[\s,]*)+$/i;
/** "Draw me something, a lion.", "draw something for me, a red fox": the thing comes after the comma. */
const SOMETHING_FIRST = /\b(draw|paint|sketch)\s+(?:me |us )?(?:something|this|that|it)(?: (?:nice|cool|new|else|for me|for us))*\s*[,:]+\s*(?=(?:an?|the|some)\s)/i;
/** "Can you draw something for me. I want a hedgehog.": the second sentence only names the thing (1 January 2027, the AI put it together from lines). */
const NAMED_AFTER = new RegExp(`^${POLITE}(?:(?:i(?:'d| would)? (?:really )?(?:want|like|love)|make it|how about|maybe|perhaps|let's (?:do|say|take)|let it be|something like)\\s+)?((?:an?|the|some|two|three|four|five)\\s+(?!(?:\\w+ )?ones?\\b)[^.!?;:]+)[.!?]*$`, "i");
/** "Hey, draw this. Draw a tiger.": the wish stands in the last sentence. On 1 January 2027 these words went to the AI, which opened Freeform. */
function lastSentence(t) {
  const parts = t.split(/(?<=[.!?:;])\s+/), at = parts.findIndex((p, i) => i > 0 && new RegExp(`^${POLITE}(?:draw|paint|sketch|make|create)\\b`, "i").test(p));
  const empty = (list) => list.length > 0 && list.every((p) => EMPTY_START.test(p.replace(/[.!?:;,]+$/, "")));
  const named = at < 0 && empty(parts.slice(0, -1)) && /\b(?:draw|paint|sketch|drawing|painting)\b/i.test(parts.slice(0, -1).join(" ")) && !/\bi (?:like|love|enjoy)\b/i.test(parts[0]) && NAMED_AFTER.exec(parts.at(-1));
  if (named) return `draw ${named[1]}`;
  return at > 0 && empty(parts.slice(0, at)) ? parts.slice(at).join(" ") : t;
}

/** The words with a request for a picture in its plain form, "draw …"; anything else comes back as it was. */
export function asked(words) {
  const said = String(words ?? "").replace(/’/g, "'").replace(/\s+/g, " ").trim(), latin = said.replace(STRAY, " ").replace(/\s+/g, " ").trim();
  let t = HEARD.reduce((s, [re, to]) => s.replace(re, to), /\b(?:draw|paint|sketch)\s+(?:me\s+)?\w+\s+\w/i.test(latin) ? latin : said).replace(/\b(?:u+m+|u+h+|er+m*)\b[\s,.]*/gi, "").replace(/\b(in|on|at|of|with|and|to|the|an?|me|draw|paint|sketch)(?:[\s,.]+\1\b)+/gi, "$1").replace(/\b(make|create|do|want|need|have|me)\s+(?:like|sort of|kind of)\s+(?=an?\b)/gi, "$1 ").trim();
  t = lastSentence(t).replace(SOMETHING_FIRST, "$1 ").replace(TAB_FIRST, "$1$3 $2");
  const start = new RegExp(`^${POLITE}`, "i");
  for (let was = ""; was !== t;) {
    was = t;
    const bare = t.replace(start, ""), rest = bare.replace(FIRST, "").replace(AGAIN, "");
    if (rest !== bare) t = rest;
  }
  for (const re of [MAKE, WANT]) {
    const m = re.exec(t);
    if (m && !NO_SUBJECT.test(t.slice(m[0].length))) t = `draw ${t.slice(m[0].length)}`;
  }
  t = t.replace(MISHEARD, "$1draw ");
  if (!DRAW.test(t)) return said;
  return corrected(t.replace(/[\s,]+(?:in|on|with|using) excalidraw(?: app| page| website| board)?\b/gi, ""));
}

/** Another app to draw in is named: "open Notes and draw a cat". */
export const drawsElsewhere = (words) => { const t = HEARD.reduce((s, [re, to]) => s.replace(re, to), String(words ?? "")); return BEFORE.test(t) || (INSIDE.test(t) && /\b(?:draw|paint|sketch|picture|drawing|painting)\b/i.test(t)); };

const IN_FREEFORM = /[\s,]+(?:in|on|into|with|using|inside) (?:(?:the|a|an|my|a new) )*freeform(?: (?:app|board|document))?\b/gi;
const OPEN_FREEFORM = /\b(?:(?:open(?: up)?|launch|start|use|go to|switch to|take|in|on|with|using)\s+(?:(?:the|my|a|an|new)\s+)*freeform(?: (?:app|board))?(?: for me| please)*[\s,.!]*(?:(?:and|then|to|so)\b[\s,]*)*)(?=\S)/i;
const NOT_FREEFORM = /[\s,.]*\b(?:(?:but|and|please)\s+)*(?:not (?:in|on|into|with|using)|(?:do not|don['’]?t|never)(?: ever)? (?:use|open|take|start|launch|(?:draw|do|make|paint|put)(?: it| this| that)? (?:in|on|into|with))|without(?: (?:using|opening))?|instead of(?: using)?)\s+(?:(?:the|my|that)\s+)*freeform(?: app)?\b(?: please)?/gi;
/** The words without "not in Freeform": that names it, but asks for the opposite. */
export const sansFreeform = (words) => HEARD.reduce((s, [re, to]) => s.replace(re, to), String(words ?? "")).replace(NOT_FREEFORM, "").replace(/^[\s,.]+|\s+$/g, "");
/** The same words without "in Freeform", or null when it is not named: Jarvis can't draw well there yet, so a picture goes on its own board. */
export function withoutFreeform(words) {
  const t = HEARD.reduce((s, [re, to]) => s.replace(re, to), String(words ?? ""));
  if (!/\bfreeform\b/i.test(t)) return null;
  const rest = t.replace(IN_FREEFORM, "").replace(OPEN_FREEFORM, "").replace(/\s+/g, " ").trim();
  return /\bfreeform\b/i.test(rest) ? null : rest;
}
