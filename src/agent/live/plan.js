// What one part of a spoken sentence asks for, when Jarvis can do it without an agent: { calls, at, ends }. `ends`: the next words may
// still belong to it ("search for piano" … "music"), so it has to stand a little longer.
import { instantPlan } from "../instant.js";
import { ruleCall } from "../kept-rules.js";
import { isOff } from "../switches.js";
import { isBrowser } from "../weblink.js";
import { webPart } from "./sites.js";
import { namesBoard } from "../../drawing/asked.js";

export { WEIGHTY } from "./weighty.js";
const OPEN = new Set(["new_note", "reminders", "calendar", "files", "mac_files", "document"]);

const SCROLLS = /^\W*(?:scroll|go|move)(?: (?:back|up|down))+\W*$/i; // "scroll down" … "to the part about Mars"
const ONE_WORD = /^\s*\S+\s*$/; // "play" … "the first one"
// "Create a new desktop" was the start of "… folder named Summer photos", and a fifth desktop stood there (27 Dec 2026). A thing that often stands before
// another one ("new note book", "my desktop background", "the calendar event") waits until the sentence has gone on with something else, or is over.
const BEFORE_ANOTHER = /\b(?:desktop|space|note|page|document|file|folder|screen|window|calendar|mail|message|photo|music|contact|reminders?)\W*$/i, MAKES = /^\W*(?:(?:and|then|please)\s+)*(?:make|create|add|open|start|give|get|show|remove|delete|close)\b/i;

export function planPart(text, at = {}, options) {
  if (namesBoard(text)) return null; // the whole sentence decides: a page or a picture
  const p = plainPart(text, at, options), rule = p && ruleCall(text, p.calls);
  const swift = p && p.calls.map((c) => (c.name === "open_app" && !c.args.url && !c.args.search && !c.args.file ? { name: "show_app", args: { app: c.args.app } } : c));
  const whole = p && rule !== false ? { ...p, calls: rule ? [...swift, rule] : swift } : null;
  return whole && (ONE_WORD.test(text) || SCROLLS.test(text) || (MAKES.test(text) && BEFORE_ANOTHER.test(text) && !/^\W*(?:open|start|show)\s+\S+\W*$/i.test(text))) ? { ...whole, ends: true } : whole;
}

const START = /^\W*(?:(?:and|then|also|now|so|okay|ok)\b[\s,]*)+/i; // "Then open Calendar", said after a pause
// "text edit" is TextEdit, and "FontBook" is Font Book.
const spelt = (t) => [t, t.replace(/([a-z])([A-Z])/g, "$1 $2"), t.replace(/^(\W*(?:open|start|launch|quit|close|hide)) (\p{L}+) (\p{L}+)\W*$/iu, "$1 $2$3")];

function plainPart(words, at, { plan = instantPlan } = {}) {
  const text = String(words).replace(START, "") || String(words);
  if (/^\W*(?:(?:a|one|just a)\s+)?quick (?:question|one|thing)\b/i.test(text)) return null; // said to somebody, and no button called "question"
  const web = webPart(text, at), named = web?.calls[0].name === "first_rule"; // something on the page, by its name: only if it is nothing Jarvis knows ("open a new tab")
  if (web && !named) return web;
  let p = null;
  for (const t of new Set(spelt(text))) if ((p = plan(t))?.rounds.length) break;
  if (!p?.rounds.length || p.rounds.length > 3 || (named && p.rounds.flat().every((c) => c.name === "press_here"))) return named ? web : null;
  const calls = p.rounds.flat(), url = calls.length === 1 && calls[0].name === "open_app" && (calls[0].args.url ?? (calls[0].args.search ? `https://www.google.com/search?q=${encodeURIComponent(calls[0].args.search)}` : null));
  if (url) return { calls: [{ name: "web_go", args: { url, tab: at.site && !at.old ? "same" : "new" } }], at: { site: calls[0].args.search ? "google" : "web" }, ends: !!calls[0].args.search };
  // "Open a new tab in Safari and go to BBC News" is one tab: what comes next goes into it (an empty one stood in front of the page, 1 Jan 2027).
  if (calls.length === 1 && calls[0].name === "in_front" && calls[0].args.action === "new_tab") return { calls, at: { site: "web" }, ends: false };
  const app = calls.find((c) => c.name === "open_app")?.args.app;
  // "Close weather" may be a tab of that name (which/): it waits for the end of the sentence. "Go to the music …" may still become "… tab".
  const whole = calls.some((c) => c.name === "mac" && c.args.do === "close_all" && c.args.only) && !isOff("OPENSKYDIVE_WHICH"), more = app && /^\W*(?:go|switch)(?: back| over)? to the |^\W*show me the /i.test(text);
  return { ...(whole && { whole }), calls, at: app ? { app, site: isBrowser(app) ? at.site : null } : {}, ends: !!p.many || !!more || calls.some((c) => OPEN.has(c.name) || c.name === "type_text"), answer: p.check };
}
