// Searches opened by rule while the sentence is still being spoken, each in a tab of its own (searches.js says which). One is opened as soon as
// its words are certain, have been read the same way for a moment, and something else has begun after them; never twice, however the
// recogniser spells it. When the words change ("no, Nara instead"), the tab that is not wanted any more is closed and only the new one opened.
// Off: OPENSKYDIVE_SPEAK_SEARCH=0 or agent.speakSearch: false.
import { Certain, alike, bare, wordsOf } from "./certain.js";
import { searchesIn } from "./searches.js";

const STEADY_MS = 350; // the last word of a name is often put right within this
const QUIET_MS = 250, STANDS_MS = 800, GONE_MS = 900;
const same = (a, b) => wordsOf(a).map(bare).join(" ") === wordsOf(b).map(bare).join(" ");
const google = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
const asksSame = (o, it) => (same(o.about ?? "", it.about ?? "") || alike(o.about ?? "", it.about ?? "")) && (same(o.it, it.it) || (!it.turned && alike(o.it, it.it)));

export class Ahead {
  /** `act(calls, words)` -> { ok, text, undo }. */
  constructor({ act, log = () => {}, now = Date.now, timers = globalThis, read = searchesIn }) { Object.assign(this, { act, log, now, timers, read }); }

  /** The words so far of take `t`; `at`: where the sentence has got to; `own(words)`: is that a search Jarvis does as a part of its own? */
  heard(t, text, { at = {}, quiet = false, final = false, own = () => false, after = null } = {}) {
    const a = t.ahead ??= { certain: new Certain(), opened: [], seen: new Map(), told: 0, idle: Promise.resolve(), timer: null };
    const now = this.now();
    if (!same(text, a.text ?? "")) a.changed = now;
    if (quiet && !a.quiet) a.quietAt = now;
    Object.assign(a, { text, at, own, after, quiet, final, sure: a.certain.next(text, { whole: quiet || final }) });
    a.found = this.read(text, at);
    a.seen = new Map(a.found.items.map((it) => [it.q, a.seen.get(it.q) ?? now]));
    this.look(a);
    return a;
  }

  /** Opens what is ready, closes what is not wanted any more, and looks again when the next one can be. */
  look(a) {
    this.timers.clearTimeout(a.timer);
    const now = this.now(), { items, held, app, turns } = a.found, stands = now - a.changed >= STANDS_MS, waits = [];
    const wanted = new Set();
    items.forEach((it, i) => {
      const had = a.opened.find((o) => !o.gone && asksSame(o, it));
      if (had) { wanted.add(had); Object.assign(had, { missing: null, now: it.q, from: it.from }); return; }
      if (a.own(it.words) || (held && i === items.length - 1 && !a.final)) return;
      const age = now - a.seen.get(it.q), left = a.final ? 0 : it.closed && it.to <= a.sure ? STEADY_MS - age : a.quiet ? QUIET_MS - Math.min(age, now - a.quietAt) : STANDS_MS - (now - a.changed);
      if (left > 0 && !(stands && !it.closed)) return void waits.push(left);
      wanted.add(this.open(a, it, app));
    });
    const live = a.opened.filter((o) => !o.gone);
    for (const o of live) {
      if (wanted.has(o)) continue;
      if (held && !a.final) continue; // "… Fushimi Inari, actually …": what comes instead is not known yet
      o.missing ??= now;
      if (!turns.length && !a.found.dropped && !items.some((it) => Math.abs(it.from - o.from) <= 2)) continue; // nothing stands in its place: the words were only read badly, and a tab too many does no harm
      if (a.final || now - o.missing >= GONE_MS || turns.length) this.close(a, o); else waits.push(GONE_MS - (now - o.missing));
    }
    if (waits.length && !a.final) { a.timer = this.timers.setTimeout(() => this.look(a), Math.max(10, Math.min(...waits))); a.timer?.unref?.(); }
  }

  open(a, it, app) {
    const first = !a.opened.length, o = { q: it.q, it: it.it, about: it.about, words: it.words, from: it.from, url: google(it.q), app, at: this.now() };
    a.opened.push(o);
    this.log(`voice ahead: looks up "${o.q.slice(0, 60)}"`);
    a.idle = Promise.all([a.idle, first ? a.after : null]).then(async () => {
      if (o.gone) return;
      o.result = await this.act([{ name: "search_tab", args: { url: o.url, ...(app && { app }), ...(first && { first }) } }], `look up ${o.q}`).catch((e) => ({ ok: false, text: e.message }));
      if (!o.result.ok) this.log(`voice ahead: not opened: ${String(o.result.text).slice(0, 120)}`);
    });
    return o;
  }

  close(a, o) {
    o.gone = true;
    a.idle = a.idle.then(async () => {
      if (!o.result?.ok) return;
      const r = await o.result.undo?.();
      o.left = r?.ok === false;
      this.log(`voice ahead: ${o.left ? "could not close" : "closed"} "${o.q.slice(0, 60)}"`);
    }).catch((e) => { o.left = true; this.log(`voice ahead: not closed: ${e.message}`); });
  }

  /** Was this search, which Jarvis would do as a part of the sentence, opened already? */
  covers(t, words) { const w = wordsOf(words).map(bare).join(" "); return !!t.ahead?.opened.some((o) => !o.gone && w.includes(wordsOf(o.it).map(bare).join(" "))); }
  some(t) { return !!t.ahead?.opened.some((o) => !o.gone); }

  /** For the agent: what is open, or (`fresh`) what is so since it was told last. "" when there is nothing to say. */
  note(t, { fresh = false } = {}) {
    const a = t.ahead;
    if (!a) return "";
    const list = a.opened.filter((o) => (!fresh || !o.told) && !o.gone && o.result?.ok !== false), gone = a.opened.filter((o) => o.gone && o.told && !o.untold);
    for (const o of list) o.told = true;
    for (const o of gone) o.untold = true;
    const app = list.find((o) => o.app)?.app ?? "the browser", tabs = (l) => l.map((o) => `“${o.now ?? o.q}”`).join(", ");
    return [list.length && `Jarvis opened these Google searches itself, each in a new tab of ${app}, in this order: ${tabs(list)}. Never search for them again: go to their tabs (in_front next_tab, previous_tab) and read them there. A name in them can be spelt wrong.`,
      gone.length && `Not wanted any more, tab ${gone.some((o) => o.left) ? "still open, close it" : "closed"}: ${tabs(gone)}.`].filter(Boolean).join(" ");
  }

  /** The words were not for Jarvis, or taken back as a whole. */
  drop(t) { const a = t.ahead; if (!a) return; this.timers.clearTimeout(a.timer); for (const o of a.opened) if (!o.gone) this.close(a, o); }
}
