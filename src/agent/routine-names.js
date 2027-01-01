// What must not become fixed steps (routines.js): a sentence that was perhaps heard wrong, and a step that names one single page or file nobody said.
// On 27 Dec 2026 "closed all the towns in sparrow" was kept as a sentence, and "click: 2048 • Play the Free Online Game" as a step.
import { readLine } from "../fast/slim.js";
import { heardNames, plainSpeech } from "./plain-speech.js";
import { asks } from "./live/split.js";

const plain = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Names that apps give to things to press, and folders every Mac has. */
const USUAL = /^(?:ok(?:ay)?|yes|no|cancel|save(?: as| all)?|open|close|done|next|back|forward|previous|continue|skip|start(?: game| test| over)?|stop|play|pause|resume|restart|retry|try again|play again|new(?: \w+)?|add(?: \w+)?|edit|search|find|go|menu|home|settings|preferences|options|more|show(?: \w+)?|hide(?: \w+)?|view|share|export|print|undo|redo|copy|paste|cut|select all|reload|refresh|rotate(?: \w+)?|zoom(?: \w+)?|crop|filter|sort|bold|italic|underline|all|none|left|right|top|bottom|full ?screen|sidebar|toolbar|accept(?: all)?|reject(?: all)?|decline|agree|sign out|log out|desktop|documents|downloads|pictures|music|movies|applications|library)$/;
const TITLE = /[•|–—·:]|\s-\s|\.\w{2,5}$|\d/, OF_CONTENT = /link|tab|row|cell|radio|text|image|heading|article|item|group/, PRESSED = /button|menu|check|switch|slider|pop/;
const WINDOW = /^(?:minimi[sz]e(?: all)?|zoom(?: all)?|fill|cent(?:er|re)|left|right|top|bottom|quarters|arrange.*|move.*|tile.*|resize.*|enter full ?screen|exit full ?screen|full ?screen.*|bring all to front|.*&.*|remove .*|show (?:next|previous) tab|merge all windows|return to previous size)$/i;

/** Is this the name of one page, file or tab that the person did not say? `role`: what it is on the screen, when it was read. */
export function oneThing(name, known, role = "") {
  const n = plain(name);
  if (!n || ` ${known} `.includes(` ${n} `) || USUAL.test(n) || n.split(" ").every((w) => w.length < 3 || known.split(" ").includes(w))) return false;
  if (TITLE.test(String(name).trim()) || n.split(" ").length > 4) return true;
  return !(PRESSED.test(role) && !OF_CONTENT.test(role.replace(/radio button/, "radio").replace(/menu item|button/g, "")));
}
const roleOf = (name, tree) => { const e = tree && String(tree).split("\n").map(readLine).find((x) => x?.name && plain(x.name) === plain(name)); return e?.role ?? ""; };
const COMMON = new Set("https http www com org net search results query watch maps index html wiki page home news mail".split(" "));
/** An address or a path: is a part of it something nobody said? The front page of a site that was named is no single page. */
function onePlace(v, known) {
  const s = decodeURIComponent(String(v).replace(/%(?![0-9a-f]{2})/gi, "")), web = /^\w+:\/\//.test(s) || /^[\w-]+(?:\.[\w-]+)+(?:\/|$)/.test(s);
  const host = web && plain(/^(?:\w+:\/\/)?([^/?#:]+)/.exec(s)?.[1] ?? "").split(" ").filter((w) => w.length > 3 && !COMMON.has(w));
  if (web && host.length && !host.some((w) => known.replace(/ /g, "").includes(w))) return true;
  if (web) return plain(s.replace(/^\w+:\/\//, "").replace(/^[^/?#]*/, "").replace(/\+/g, " ")).split(" ").some((w) => (w.length > 3 || /\d/.test(w)) && !COMMON.has(w) && !known.includes(w));
  if (!/[/~]|\.\w{2,5}$/.test(s)) return false; // the name of an app
  return oneThing(s.replace(/\/+$/, "").split("/").at(-1).replace(/\.\w{2,5}$/, ""), known);
}

/** Steps that count from today: "Go to Today" and twice to the right is March only in January (1 Jan 2027). */
const TODAY = /\b(?:today|aujourd.?hui|hoy|heute|oggi)\b/i;
export const fromToday = (calls) => calls.some(([, a]) => (a.steps ?? []).some((s) => [s.menu, s.click, s.press].some((v) => typeof v === "string" && TODAY.test(v)) || (s.repeat > 1 && /(?:left|right|up|down)$/i.test(String(s.key ?? "")) && /calendar|ical/i.test(a.app ?? ""))));

// Words whose order or presence changes what is meant: with one of them a sentence is taken only as it was said the first time.
const ORDER = /\b(?:from|into|onto|between|left|right|before|after|then|not|no|don t|never|except|without|only|instead|but|move|copy|put|drag|rename|swap|replace|change|turn|convert|translate|compare|over|under|next|type|write|say|call|called|named)\b/;
const EMPTY = new Set("a an the my me please in on at of as to and for with by you could can show open go jump".split(" "));
/** The words that carry the meaning, in no order; null when the order matters or too few are left. */
export function loose(key) {
  if (ORDER.test(key)) return null;
  const all = key.split(" "), kept = [...new Set(all.filter((w) => !EMPTY.has(w)))];
  return kept.length >= 3 ? kept.sort().join(" ") : null;
}

/** A place on the screen: two numbers or more in a row, wherever in a step they are. It is another one tomorrow. */
export const placed = (v) => (Array.isArray(v) ? (v.length > 1 && v.every((n) => typeof n === "number")) || v.some(placed) : !!v && typeof v === "object" && Object.values(v).some(placed));
const SECRET = /pass ?(?:word|code|phrase|key)|\bpin\b|\bcode\b|secret|card|mot de passe|contraseña|passwort/i;
/** Text for a field that keeps a secret. */
export const secret = (step) => typeof step.type === "string" && [step.into, step.click, step.press].some((f) => typeof f === "string" && SECRET.test(f));
/** What is said at the end of a saved job: names the person did not say ("only the Weather tab is left") are of that day. */
export function lasting(answer, said, calls) {
  const known = ` ${plain(`${said} ${JSON.stringify(calls)}`)} `, names = [...String(answer).matchAll(/(?<=[\p{L}\p{N},;:“"(]\s*[“"(]?)\p{Lu}[\p{L}\p{N}]+/gu)].map((m) => plain(m[0]));
  return names.every((n) => known.includes(` ${n} `)) ? answer : "Done.";
}

/** Does this call name one page or file that is not in the sentence? `named`: its steps, elements by their names. */
export function singles(name, args, said, tree = null) {
  const known = plain([said].flat().join(" ")), place = (v) => (typeof v === "string" ? onePlace(v, known) : Array.isArray(v) ? v.some(place) : v && typeof v === "object" ? place(v.url ?? v.file ?? v.path ?? "") : false);
  if (name !== "act") return ["path", "file", "url", "paths", "files", "open"].some((k) => place(args[k]));
  return (args.steps ?? []).some((s) => {
    if (["open", "url", "file", "path"].some((k) => place(s[k]))) return true;
    if (["click", "into"].some((k) => typeof s[k] === "string" && oneThing(s[k], known, roleOf(s[k], tree)))) return true;
    const path = typeof s.menu === "string" ? s.menu.split(/\s*>\s*/) : Array.isArray(s.menu) ? s.menu : [], last = path.at(-1);
    return path.length > 1 && (/^(?:history|bookmarks)$/i.test(path[0]) || path.some((p) => /^open recent$/i.test(p)) || (/^window$/i.test(path[0]) && !WINDOW.test(last))) && !known.includes(plain(last));
  });
}

const PLACE = /\b(?:in|on|with|using) (?:the |my )?([\p{L}\d]+)$/u, NO_APP = /^(?:window|page|tab|screen|front|background|desktop|dock|bar|menu|half|side|mode|corner|middle|cent(?:er|re)|left|right|top|bottom|folder|file|document|note|list|table|row|column|browser|again|it|this|that)s?$/;
const ALSO_ASKS = /^(?:please )?(?:rotate|flip|crop|tile|duplicate|merge|split|highlight|bold|underline|format|insert|replace|select|undo|redo|print|export|import|connect|disconnect|enable|disable|reopen|restore|swap|arrange|switch|dim|brighten|record|fill|draw|archive|mark|pin|unpin|join|enter|leave|keep) /;
/** Was the sentence surely heard right? Typed: yes. Spoken: it asks for something once the name is off, and the app it names is the one worked in. */
export function heardRight(said, { spoken = false, apps = [] } = {}) {
  if (!spoken) return true;
  const words = heardNames(plainSpeech(said));
  if (!asks(words) && !ALSO_ASKS.test(`${plain(words)} `)) return false;
  const at = PLACE.exec(plain(words))?.[1], names = apps.map((a) => plain(String(a).split(".").at(-1)).replace(/ /g, "")).filter(Boolean);
  return !at || NO_APP.test(at) || !names.length || plain(words).includes("desktop") || names.some((n) => n.includes(at) || plain(words).replace(/ /g, "").includes(n));
}
