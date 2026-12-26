// Messy speech, read by the language model of macOS itself (native Understanding.swift): "Hey Java, it's open the thing with the songs" comes
// back as short plain commands, one per line, in about 0.4 s, on this Mac and without an account. It proposes, this file decides: a line
// counts only when what it names was really said, so nothing it makes up is ever done. Whatever is left over goes to the AI as before.
import { darwinApps } from "./early-apps.js";
import { heardNames, plainSpeech } from "./plain-speech.js";
import { plainText } from "./live/split.js";

const KEPT = 60, MOST_MS = 1500, WORDS_MOST = 45;
const FORM = /^(open|go to|search|play|close all apps|hide all apps|hide the other apps|close|fill the screen|put|volume)\b/i;
const EMPTY = /\b(?:NAMES?|WEBSITE|WORDS)\b/;
const STOP = new Set("the a an my of on in for and to with at by from up side app apps website all except other others screen".split(" "));
const close = (a, b) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a))) || (a.length > 4 && b.length > 4 && far(a, b) <= (Math.max(a.length, b.length) > 7 ? 2 : 1));
const far = (a, b) => { let row = [...b].map((_, i) => i + 1); [...a].forEach((x, i) => { let left = i + 1, up = i; row = [...b].map((y, j) => { const v = Math.min(left + 1, row[j] + 1, up + (x === y ? 0 : 1)); up = row[j]; left = v; return v; }); }); return row.at(-1); };
const tokens = (t) => plainText(t).split(" ").filter((w) => w && !STOP.has(w));

/** Was all that `line` names really said? "text edit" also stands for TextEdit. */
export function said(line, text) {
  const heard = tokens(text), joined = heard.join(""), rest = tokens(line.replace(FORM, ""));
  return rest.every((w) => heard.some((h) => close(h, w)) || (w.length > 4 && joined.includes(w)));
}

const ALL = /\b(?:all|every\w*|other|others|rest|else|everything)\b/i, SHUT = /\b(?:close|quit|exit|shut|get rid|kill|end|clear)\b/i, AWAY = /\b(?:hide|minimi[sz]\w*|put away|away|clear)\b/i;
const LOOKS = /\b(?:search|look(?:ing)? (?:up|for)|google|find|weather|results?)\b/i, WIDE = /\b(?:full|fill|whole|entire|big(?:ger)?|maximi[sz]e|main|large(?:r)?)\b/i, GOES = /\b(?:open|go|launch|start|pull up|bring up|show|load|take me|visit|get|switch|need|want)\b/i;

const NOT = /\b(?:don['’]?t|do not|never|not|without|no need)\b/i;
const DOES = /\b(?:e-?mail|mail|text(?! ?edit)|send|message|call|write|type|play|pause|search|find|look up|delete|remove|save|move|copy|paste|make|create|add|put|remind|book|buy|order|turn|set|close|quit|hide|open|show|tell|read|share|download|print|scroll|click|press|rename|answer|reply|translate|summari[sz]e)\b/gi;
const SMALL = new Set("the and then that this those these with for from into onto have has had was were are you your please just also here there now can could would will what when where who how its him her them all out off some any".split(" "));
/** Is a clause of the request, one that asks for something, in none of the lines? Then the model has left it out, and nothing may be lost. */
export function leftOut(lines, text) {
  const told = lines.join(" ").toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " "), has = (w) => told.includes(w.slice(0, 4));
  return String(text).toLowerCase().split(/\b(?:and|then)\b|[,;.!?]/).some((c) => {
    const does = c.match(DOES);
    if (!does) return false;
    const things = (c.replace(DOES, " ").match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 2 && !SMALL.has(w));
    return things.length ? !things.some(has) : !does.some(has);
  });
}

/** One line as this file lets it through, or null: then its words need somebody who thinks. */
export function passes(line, text) {
  if (/^ask\b/i.test(line)) return null;
  if (!FORM.test(line) || NOT.test(text)) return null;
  let l = line.trim().replace(/[.!]+$/, "");
  if (/^search /i.test(l)) { if (!LOOKS.test(text)) return null; l = l.replace(/^search (?:WEBSITE|the web|online|the internet) for /i, "search Google for "); if (/^search Google for /.test(l) && !/google/i.test(text) && EMPTY.test(l)) return null; }
  if (EMPTY.test(l)) return null;
  if (/^(?:close|quit) /i.test(l) && !SHUT.test(text)) return null; // "Notes is open" closed Notes once
  if (/^close all/i.test(l)) return ALL.test(text) && SHUT.test(text) && said(l, text) ? l : null;
  if (/^hide /i.test(l)) return AWAY.test(text) && said(l, text) ? l : null;
  if (/^fill the screen/i.test(l)) return WIDE.test(text) ? "make it fill the screen" : null;
  if (/^volume /i.test(l)) return /\b(?:volume|sound|loud\w*|quiet\w*|hear|noise|turn (?:it|that) (?:up|down))\b/i.test(text) ? l : null;
  if (/^play /i.test(l)) return null; // what to play, and where, is worth a thought
  if (/^(?:open|go to) /i.test(l) && (!GOES.test(text) || /^(?:open|go to) (?:app|it|that|this|file|page|website|window)$/i.test(l))) return null;
  return said(l.replace(/^search google for /i, "search for "), text) ? l : null;
}

/** The request as parts: [{ text, plain }]; `plain` ones Jarvis can do itself, the others keep the person's own words. Null when nothing is won by it. */
export function sorted(lines, text, find = darwinApps()) {
  const out = [];
  let left = false;
  for (const line of lines ?? []) {
    const l = passes(line, text);
    if (l) { if (left) return null; out.push({ text: l, plain: true }); continue; } // after something to think about, the order is for whoever thinks
    const own = line.replace(/^ask\s+/i, "").trim(), app = !left && out.length && /^open /i.test(out.at(-1).text) && find(own);
    if (app && said(own, text)) { out.push({ text: `open ${app}`, plain: true }); continue; } // "pull up my calendar and then text edit"
    if (!own || !said(own, text)) return out.length && !left && !leftOut(lines, text) ? { parts: out, rest: null } : null;
    left = true;
    out.push({ text: own, plain: false });
  }
  return out.some((p) => p.plain) && !leftOut(lines, text) ? { parts: out } : null;
}

export class Understand {
  /** `ask(text)` -> { lines } or { missing } from the helper. */
  constructor({ ask, log = () => {}, now = Date.now }) { Object.assign(this, { ask, log, now }); this.known = new Map(); this.busy = null; this.off = null; this.next = null; }

  key(text) { return plainText(heardNames(plainSpeech(text))); }
  /** What is known already: undefined when it was never read. */
  peek(text) { return this.known.get(this.key(text)); }

  /** Reads it, once. Only the newest words wait while others are being read. Resolves to sorted(), or null. */
  read(text) {
    const key = this.key(text), words = key.split(" ").length;
    if (this.known.has(key)) return Promise.resolve(this.known.get(key));
    if (this.off || words < 2 || words > WORDS_MOST) return Promise.resolve(null);
    if (this.busy) { if (this.busy.key === key) return this.busy.done; this.next?.drop(); let drop; const done = new Promise((ok) => { drop = () => ok(null); }); const n = (this.next = { key, drop }); return Promise.race([done, this.busy.done.then(() => (this.next === n ? ((this.next = null), this.read(text)) : null))]); }
    const from = this.now(), plain = heardNames(plainSpeech(text));
    const over = new Promise((ok) => setTimeout(ok, MOST_MS, null).unref?.());
    const done = Promise.race([this.ask(plain), over]).then((r) => {
      if (r?.missing) { this.off = r.missing; this.log(`understanding: not on this Mac (${r.missing})`); return null; }
      if (!r?.lines) return null;
      const s = sorted(r.lines, plain);
      this.known.set(key, s);
      if (this.known.size > KEPT) this.known.delete(this.known.keys().next().value);
      this.log(`understanding: ${r.lines.length} lines in ${this.now() - from} ms${s ? "" : ", for the AI"}`);
      return s;
    }).catch((e) => { this.log(`understanding: ${e.message}`); return null; }).finally(() => { this.busy = null; });
    this.busy = { key, done };
    return done;
  }
}

/** The reader of the service; one that knows nothing without a helper (tests, other systems). */
export function understandOf(rt) {
  const may = process.platform === "darwin" && rt?.cfg?.agent?.understand !== false && typeof rt?.executor?.op === "function";
  return (rt ? (rt.understand ??= new Understand(may ? { ask: (text) => rt.executor.op("understand", { text }, 4000), log: (s) => rt.log?.(s) } : { ask: async () => ({ missing: "no helper" }) })) : new Understand({ ask: async () => ({ missing: "no helper" }) }));
}
