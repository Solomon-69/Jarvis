// "Close all apps", "I wanted you to close all the apps that Claude Code isn't using", "minimize everything besides Claude and Chrome", "get
// rid of all of these windows": what is meant, with the apps to keep. No AI is asked; on 26 Dec 2026 one closed them in turn, in 74 seconds.
import { heardNames, plainSpeech } from "./plain-speech.js";
import { darwinApps } from "./early-apps.js";

const CLOSE = "close|quit|exit|shut|shut down|kill|end|get rid of|clear|terminate|ferme|quitte|cierra";
const HIDE = "hide|minimi[sz]e|put away|tuck away|cache|masque|r[ée]duis|oculta|minimiza";
const EACH = "all|every|everything|each|both|any|toutes?|tout|todas?|todo";
const THINGS = "apps?|applications?|programs?|windows?|tabs?|things?|stuff|ones?|applis?|fen[eê]tres?|aplicaciones|ventanas";
const BUT = "except(?: for)?|besides?|but(?: not)?|apart from|other than|aside from|not|without|excluding|sauf|excepto|menos";
const OPEN_NOW = "(?:(?:that|which) (?:are|is|i have)|that['’]?s|i have|i['’]ve got)?\\s*(?:currently\\s+)?(?:open(?:ed)?|running|on(?: the| my)? screen|here|there|up|right now|at the moment|now|on my (?:mac|computer|screen)|i have)";
const RE = new RegExp(`^(?:please\\s+)?(${CLOSE}|${HIDE})(?:\\s+(?:down|out|off|away))?\\s+(?:down\\s+)?(?:of\\s+)?(?:(${EACH})\\b)?\\s*(?:of\\s+)?(?:the\\s+|my\\s+|these\\s+|those\\s+|that\\s+|les\\s+|las\\s+)?(?:(other|else|remaining|rest(?: of the)?|autres|otras|open|running)\\b)?\\s*(?:open\\s+|running\\s+)?(?:(${THINGS})\\b)?\\s*(else\\b)?\\s*(?:${OPEN_NOW})?\\s*(?:right now|at once|now|please)?\\s*(.*)$`, "i");
// "… that Claude isn't using", "… I'm not using", "… Claude doesn't need": what is kept is named before the "not".
const UNUSED = /^(?:(?:that|which)\s+)?(.+?)\s*(?:is|are|am|['’]?m|['’]re)?\s*(?:not|n['’]t|isn['’]?t|aren['’]?t|doesn['’]?t|don['’]?t|do not|does not)\s*(?:currently\s+|really\s+)?(?:us(?:e|ing)|need(?:ing|ed)?|working (?:in|on|with))(?:\s+(?:it|them|right now|at the moment|now))*$/i;
const KEEP = new RegExp(`^(?:,\\s*)?(?:${BUT})\\s+(.+)$`, "i");
const ME = /^(?:i|me|we|the one i|what i|this|this one|that one|the one (?:in front|i['’]?m (?:using|in))|the (?:current|front|active) (?:one|app|window)|it)$/i;
const ITSELF = /\b(?:yourself|you too|and you\b|jarvis)\b/i;

/** The apps in "Claude and Chrome", {apps, front, lost}: `front`: the one in front was meant; `lost`: a name no app has. */
export function namesIn(words, find = darwinApps()) {
  const list = String(words).replace(/[.!?]+$/, "").split(/\s*(?:,|\band\b|\bor\b|&|\bet\b|\by\b)\s*/i).map((s) => s.replace(/^(?:the|my|for)\s+/i, "").replace(/\s+(?:app|application|window|windows|one|please|open|running)$/gi, "").trim()).filter(Boolean);
  const apps = [], lost = [];
  let front = false;
  for (const n of list) {
    if (ME.test(n)) { front = true; continue; }
    const app = /^chrome$/i.test(n) ? find("Google Chrome") ?? "Google Chrome" : /^(?:claude|jarvis)$/i.test(n) ? n[0].toUpperCase() + n.slice(1).toLowerCase() : find(n);
    if (app) apps.push(app); else lost.push(n);
  }
  return { apps, front, lost };
}

/** { do: "close" | "hide", keep: [names], front, self } or null when it is not about all of the apps. */
export function manyApps(text, find = darwinApps()) {
  let t = heardNames(plainSpeech(text)).trim().replace(/[.!?]+$/, "").replace(/\s+/g, " ").replace(/\b(?:um+|uh+)\b,?\s*/gi, "");
  if (t.length > 160) return null;
  const self = ITSELF.test(t) && new RegExp(`^(?:${CLOSE})\\b`, "i").test(t) && !/\b(?:except|besides?|but|apart|other than)\b.*\b(?:jarvis|yourself)\b/i.test(t);
  if (self) t = t.replace(/[\s,]*(?:\b(?:and|also|then)\b\s*)?(?:close\s+|quit\s+)?\b(?:yourself|you)\b(?:\s+(?:too|as well|also))?/i, "").replace(/[\s,]*\band jarvis\b/i, "").trim();
  const m = RE.exec(t);
  if (!m) return null;
  const [, verb, each, other, things, els, tail] = m, rest = tail.trim().replace(/^[,\s]+/, "").replace(/^(?:down|off|out|away)\b[,\s]*/i, "");
  // "Close all the other …": what, was still to come. It was "tabs", and every other app had been asked to quit (three-steps, 27 Dec 2026).
  if (/^(?:other|remaining)$/i.test(other ?? "") && !things && !els) return null;
  const all = !!each || (!!other && /^(?:other|else|rest|remaining|autres|otras)/i.test(other) && !!things) || !!els;
  if (!all) return null;
  if (/^tabs?$/i.test(things ?? "") && !/\bother\b/i.test(other ?? "")) return null; // "close all tabs": of the browser
  if (/^tabs?$/i.test(things ?? "") && new RegExp(`^(?:${CLOSE})$`, "i").test(verb)) return null;
  if (!things && /^(?:clear|end|kill|terminate)$/i.test(verb)) return null; // "clear all" may be anything
  if (!things && !els && !/^(?:everything|tout|todo|all)$/i.test(each ?? "")) return null;
  const what = new RegExp(`^(?:${HIDE})$`, "i").test(verb) ? "hide" : "close";
  const others = !!els || /^(?:other|else|rest|remaining|autres|otras)/i.test(other ?? "");
  if (!rest) return { do: what, keep: [], front: others, self };
  const unused = UNUSED.exec(rest), but = KEEP.exec(rest), kept = unused?.[1] ?? but?.[1];
  if (!kept) return null; // something else is said: somebody has to think
  const n = namesIn(kept.replace(/^(?:the )?(?:ones?|apps?|windows?) (?:that |which )?/i, ""), find);
  return n.lost.length ? null : { do: what, keep: n.apps, front: n.front || (!n.apps.length && others), self };
}

const call = (args) => ({ name: "mac", args });
/** "Close everything you opened (except Preview)": only what Jarvis opened itself (opened.js). */
const OPENED = /^(?:please )?(?:close|quit|shut|exit)(?: down)? (?:everything|(?:all |each |every )?(?:of )?(?:the |those )?(?:(?:other )?(?:apps?|windows?|tabs?|things?|pages?|ones?)(?:,? and |, )?)*|all|whatever|what)(?: that| which)? (?:you|jarvis)(?:'ve| have| had|'d)?(?: just)? open(?:ed)?(?: up)?(?: (?:yourself|for me|for (?:this|that|it)|today|before|during (?:this|the) (?:task|job)))?$/i;
export function ownPlan(text, find = darwinApps()) {
  const t = heardNames(plainSpeech(text)).trim().replace(/[.!?]+$/, "").replace(/\s+/g, " ").replace(/’/g, "'"), [head, but] = t.split(/,?\s+(?:except(?: for)?|but(?: not)?|apart from|other than|besides?)\s+/i);
  if (!OPENED.test(head)) return null;
  const n = but ? namesIn(but, find) : { apps: [], lost: [] };
  return n.lost.length || n.front ? null : { name: "close_opened", args: n.apps.length ? { keep: n.apps } : {} };
}
/** The step for it, as instant.js runs it. */
export function manyPlan(text, find) {
  const own = ownPlan(text, find);
  if (own) return own;
  const p = manyApps(text, find);
  return p ? call({ do: p.do === "close" ? "close_all" : "hide_all", ...(p.keep.length && { keep: p.keep }), ...(p.front && { front: true }), ...(p.self && { self: true }) }) : null;
}
/** "Close yourself", "quit Jarvis", "goodbye Jarvis, turn yourself off". */
export const closesItself = (text) => /^(?:(?:close|quit|exit|shut|turn|switch|shut down|end|terminate)\s+)(?:down\s+|off\s+)?(?:yourself|jarvis|your ?self)(?:\s+(?:down|off|now|please|completely|app))*$/i.test(plainSpeech(String(text).replace(/\bjarvis,/i, "")).replace(/[.!?]+$/, "").trim());
