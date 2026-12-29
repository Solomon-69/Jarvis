// The second look at what people say (sayings.js is the first): not by the order of the words but by which words are there. A sentence is cut
// into its clauses. Each must be a wish known here, all of whose words are accounted for, or plainly only the reason for it ("the kids are
// sleeping"). All wishes must be the same one. One word too many, a question, a time, a name: null, and the AI reads it.
const set = (s) => new Set(s.split(" "));
/** Words that never change a wish. */
const FILL = set("the a an my this that it its your our please pls plz just a bit little lot touch more some now right away quickly again for me us sec second moment minute while on to of in at from with and so then ok okay hey well oh oops um uh jarvis can could would will you u i want wanna need like id let lets have go get got do make put turn switch bring give there here all too much way really very is are be mac computer laptop machine");
const NEVER = /\b(?:what|why|how|when|who|whose|which|does|did|don['’]?t|do not|not|never|without|except|but|unless|until|after|before|if|instead|tomorrow|today|tonight|every|always|\d+|percent|hours?|minutes)\b/i;

/** `need`: from each group one word at least; `may`: more words that fit; `no`: words that make it something else. */
const wish = (to, need, may = "", o = {}) => ({ to, need: need.map(set), may: set(may), ...o });
const SOUND = "sound sounds volume audio music noise speaker speakers", LIGHT = "screen display brightness light monitor", PAGE = "page website site tab webpage", TEXT = "text letters page font words writing";
const WISHES = [
  wish("turn the volume down", ["down lower quieter softer less reduce decrease quiet", `${SOUND} quieter softer loud`], `loud ${SOUND}`, { no: set("up louder") }),
  wish("turn the volume down", ["loud", "too"], SOUND),
  wish("turn the volume up", ["up louder raise increase boost bump crank higher", `${SOUND} louder`], `loud ${SOUND}`, { no: set("down quieter lower shut") }),
  wish("turn the volume up", ["quiet", "too"], SOUND),
  wish("mute", ["off mute silence kill cut no shut", SOUND], "everything out", { no: set("music up down") }),
  wish("mute", ["mute"], `everything ${SOUND}`), wish("mute", ["shut", "up"], ""),
  wish("turn the brightness down", ["down lower darker dim dimmer less reduce decrease", `${LIGHT} dim dimmer`], `bright ${LIGHT}`, { no: set("up brighter") }),
  wish("turn the brightness down", ["bright", "too"], LIGHT),
  wish("turn the brightness up", ["up raise increase brighter brighten more higher", "brightness brighter brighten light bright"], `up ${LIGHT}`, { no: set("down less darker") }),
  wish("zoom in", ["zoom magnify enlarge"], `${TEXT} up bigger larger`, { no: set("out down") }),
  wish("zoom in", ["bigger larger", TEXT], "size"), wish("zoom in", ["small tiny", TEXT, "too tiny"], "read"),
  wish("go back", ["back previous return", "previous back"], `${PAGE} last one`, { no: set("tab bring it") }),
  wish("close this tab", ["close shut rid finished done kill", PAGE], "window current im i'm up", { no: set("other others reopen back undo closed") }),
  wish("reopen the last tab", ["bring back reopen restore undo", PAGE, "closed closing shut close"], "back last mistake accidentally by accident just undo"),
  wish("reopen the last tab", ["reopen", "tab"], "last"),
  wish("reload this tab", ["reload refresh"], PAGE), wish("reload this tab", ["try", "again"], PAGE), wish("reload this tab", ["froze frozen stuck"], PAGE),
  wish("scroll to the top", ["top start beginning", "scroll back go jump up"], "very up way page article site jump scroll"), wish("scroll to the top", ["scroll", "way", "up"], ""),
  wish("next song", ["next skip following change another different", "song track tune"], "play playlist"),
  wish("pause it", ["stop pause freeze hold", "music video song film movie playing clip"], "playing on"),
  wish("show the desktop", ["desktop", "show see clear hide"], "back windows"),
  wish("hide everything", ["hide clear rid away", "windows screen apps everything"], "open these"),
  wish("lock my Mac", ["lock secure"], "screen up"),
  wish("turn on do not disturb", ["stop silence off no mute pause hide", "notifications notification alerts alert pop-ups popups banners pings"], ""),
  wish("turn on do not disturb", ["focus disturb"], "mode not", { no: set("off") }),
  wish("take a screenshot", ["screenshot screengrab"], "take grab snap save screen"),
  wish("take a screenshot", ["capture snap image picture photo shot", "screen"], "take save grab whats what's"),
  wish("open System Settings", ["settings preferences"], "system open show see"),
  wish("open Calendar", ["calendar"], "open show see app look up"), wish("open Photos", ["photos pictures pics"], "open show see app look up photos", { no: set("folder screen") }),
  wish("show me my downloads", ["downloads downloaded"], "open show see folder files file things stuff everything where i've ive"),
  wish("open a new google doc", ["new blank fresh empty create start", "doc document docs", "google"], "open docs write something up one"),
  wish("open google docs", ["docs documents", "google"], "open show see launch start website site browser page up", { no: set("new blank fresh") }),
];

/** Only a reason: how something or somebody is. It asks for nothing. */
const REASON = /^(?:(?:i['’]?m|i am|it['’]?s|it is|that['’]?s|there['’]?s|there is|there are|everyone|everybody|someone|somebody|people|they['’]?re|he['’]?s|she['’]?s|we['’]?re|too)\b|(?:my|the|this|our|your|text|page|screen|music|kids|mum|mom|dad)\b.*\b(?:is|are|['’]s|hurts?|froze|too|isn['’]?t|aren['’]?t|won['’]?t)\b|i (?:just )?(?:clicked|pressed|hit|closed|shut|opened)\b|i (?:can['’]?t|cannot|can hardly|can barely) (?:hear|see|read|concentrate|think|sleep|focus)\b|i (?:have|need) to (?:step away|leave|go|run|sleep|study|focus|concentrate)$)/i;
const ACTS = /\b(?:find|search|look|open|play|send|call|write|tell|show|read|book|buy|order|remind|set|add|delete|remove|move|copy|email|message|text me|close|start|stop|check|help|want|should|you)\b/i;

const words = (c) => c.toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) ?? [];

function wishIn(clause) {
  const ws = words(clause);
  if (!ws.length || ws.length > 14) return null;
  const hits = WISHES.filter((w) => w.need.every((g) => ws.some((x) => g.has(x))) && !ws.some((x) => w.no?.has(x)) && ws.every((x) => FILL.has(x) || w.may.has(x) || w.need.some((g) => g.has(x))));
  return new Set(hits.map((h) => h.to)).size === 1 ? hits[0].to : null;
}

/** The plain command that is meant, or null. `known(clause)`: the command a clause already is by the other rules (sayings.js), or null. */
export function senseOf(said, known = () => null) {
  const text = String(said ?? "").trim();
  if (!text || text.length > 140 || /\?\s*$/.test(text) && !/^(?:can|could|would|will) (?:you|u)\b/i.test(text)) return null;
  const clauses = text.replace(/[.!?]+\s*$/, "").split(/\s*[,.;!]\s*|\s+(?:so|because|cause|cos|since|and)\s+/i).filter((c) => words(c).some((w) => !FILL.has(w)) || /\b(?:shut|back|turn|dim|lock)\b/i.test(c));
  let found = null;
  const shut = /\bi (?:just |accidentally )?(?:closed|shut)\b/i.test(text);
  for (const c of clauses) {
    if (shut && /^(?:please )?(?:get|bring|give me|i want|put) (?:it|that) back(?: please)?$/i.test(c.trim())) { if (found && found !== "reopen the last tab") return null; found = "reopen the last tab"; continue; }
    const own = known(c) ?? (NEVER.test(c.replace(/\bdo not disturb\b|\bdon['’]?t disturb\b/i, "disturb")) ? null : wishIn(c.replace(/\bdo not disturb\b|\bdon['’]?t disturb\b/i, "disturb").replace(/\bscreen shot\b/i, "screenshot")));
    if (own && found && own !== found && !(/desktop|hide everything/.test(own) && /desktop|hide everything/.test(found))) return null;
    if (own) { found = own; continue; }
    if (!REASON.test(c) || ACTS.test(c)) return null;
  }
  return found;
}
