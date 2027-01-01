// One call for a whole job: the fast path's `act`. Its steps may open apps and pages, choose menu commands, press things by name, type,
// wait and go from one app to another. They run in order and stop at the first that fails; the answer says what each did (confirmed,
// unsure, did nothing) and only what is new on the screen. With `say`, the words for the user go out by themselves once every step is
// known to have worked, so a finished job costs no further thought of the model.
import { ownKey } from "./own-keys.js";
import { pdfHint } from "./pdf-hint.js";
import { doubtLine } from "../agent/proof.js";
import { isBrowser } from "../agent/weblink.js";
import { frontApp } from "../executor/pen.js";
import { appOfAddress } from "../maps/app-links.js";
import * as W from "../rules/words.js";
import { GUESSED, guessed } from "../agent/addresses.js";
import { keyboardRefusal } from "../keyguard.js";
import { laneOf } from "../lane-of.js";
import { Feed } from "./feed.js";
import { unfold } from "./forms.js";
import { refusal } from "./refusal.js"; import { lookStep, OWN_STEPS } from "./look-step.js";
import { deletesByPlaceTwice, ONE_DELETE } from "./one-delete.js"; import { undoesTooMuch } from "./undo.js";

const OUT = /^(?:https?:\/\/|[\w-]+(?:\.[\w-]+)+(?:\/|$))/i;
/** An app by its id, com.apple.Notes: not an address. */
const APP_ID = /^(?:com|org|net|io|us|md|ru|de|fr)\.[\w-]+(?:\.[\w-]+)*$/i;
const FILE = /^(?:~|\/)/;
const ONCE = /\b(?:send|post|submit|publish|share|reply|delete|move to (?:trash|bin)|envoyer|publier|supprimer|enviar|publicar|eliminar|senden)\b/i;
const out = (text, isError = false, more = []) => ({ content: [{ type: "text", text }, ...more], ...(isError && { isError: true }) });

const KINDS = [["Preview", /\.(?:pdf|png|jpe?g|heic|gif|tiff?|webp)$/i], ["TextEdit", /\.(?:txt|rtfd?|md|html?|css|js|json|xml|log)$/i], ["QuickTime Player", /\.(?:mov|mp4|m4v|m4a|mp3|wav)$/i],
  ["Pages", /\.pages$/i], ["Numbers", /\.(?:numbers|csv|tsv)$/i], ["Keynote", /\.key$/i], ["Microsoft Word", /\.docx?$/i], ["Microsoft Excel", /\.xlsx?$/i], ["Microsoft PowerPoint", /\.pptx?$/i]];
/** The app a file is opened with when none is named. */
export const appFor = (file) => KINDS.find(([, re]) => re.test(String(file)))?.[0] ?? "Finder";

/** One press as so many: {press: 12, times: 6}, {press: 12, count: 6}, {press: [[14], [14], [19]]}, {press: [14, 14, 19]}. Null for a plain press. */
function presses(step) {
  if (!("click" in step) || "follow" in step || "drag" in step) return null;
  const { click, times, ...rest } = step, many = Array.isArray(click) && click.length > 0 && (click.every(Array.isArray) || click.length > 2 || click.some((c) => typeof c === "string"));
  const n = Math.round(Number(times ?? (rest.count > 2 ? rest.count : 1)) || 1);
  if (!many && n <= 1) return null;
  if (rest.count > 2) delete rest.count;
  const spots = many ? click.map((c) => (Array.isArray(c) && c.length === 1 ? c[0] : c)) : [click];
  const all = Array.from({ length: Math.max(1, n) }, () => spots.map((c) => ({ click: c, ...rest }))).flat();
  // Points named in one step are pressed one after the other: those between the first and the last need no look at the app of their own.
  return all.map((s, i) => (i && i < all.length - 1 && Array.isArray(s.click) && !Object.keys(rest).length ? { ...s, row: true } : s));
}

/** The steps in runs of one app: [{open: {app, url}} | {app, steps}]. */
export function segments(app, written, forms = new Map()) {
  const list = [], steps = [];
  let at = app;
  for (const w of written) { const u = unfold(w, forms); if (u.error) return { error: u.error }; steps.push(...u.steps); } // forms.js
  for (const raw of steps) {
    if (!raw || typeof raw !== "object") return { error: `a step must be an object, not ${JSON.stringify(raw)}` };
    const { app: other, press, ...rest } = raw;
    const sees = "watch" in rest || "when" in rest || "each" in rest; // there "press" says what to do with what is seen
    const step = press === undefined ? rest : sees ? { ...rest, press } : { click: press, ...rest };
    if (other) at = other;
    if ("open" in step) {
      const v = String(step.open), own = appOfAddress(step.file ?? v);
      if (own) { list.push({ open: { app: (at = own), file: step.file ?? v } }); continue; }
      if (/^mailto:/i.test(v)) { list.push({ open: { app: (at = "Mail"), url: v } }); continue; } // what follows goes on in Mail
      if (OUT.test(v) && !/\.app$/i.test(v) && !APP_ID.test(v)) { if (!isBrowser(at)) at = "Safari"; list.push({ open: { app: at, url: v } }); }
      else if ("search" in step && isBrowser(v)) list.push({ open: { app: (at = v), search: step.search } });
      // Maps takes a place by its address: its search box missed it when other parts ran beside it (30 December 2026).
      else if ("search" in step && /^(?:Apple )?Maps$/i.test(v)) list.push({ open: { app: (at = "Maps"), file: `https://maps.apple.com/?q=${encodeURIComponent(String(step.search))}` } });
      // Any other app has a search box of its own.
      else if ("search" in step) list.push({ open: { app: (at = v) } }, { app: v, steps: [{ into: "search", type: String(step.search), replace: true }, { key: "Return" }] });
      else if (step.file || FILE.test(v)) { const file = step.file ?? v; at = step.file ? v : appFor(file); list.push({ open: { app: at, file } }); }
      else list.push({ open: { app: (at = v) } });
      continue;
    }
    if (!Object.keys(step).length) continue;
    const own = OWN_STEPS.find((k) => k in step), hint = own ? null : pdfHint(step, at);
    if (hint) return { error: hint };
    if (own) { list.push({ look: { tool: own, args: step[own] ?? {} } }); continue; }
    if (Array.isArray(step.keys)) { // a row of keys, so many times over
      const times = Math.max(1, Math.min(60, Math.round(Number(step.repeat) || 1))), row = step.keys.map((key) => ownKey({ key: String(key) }, at));
      if (!at) return { error: "name the app the steps are for" };
      if (row.length * times > 300) return { error: "more than 300 keys in one step" };
      const all = Array.from({ length: times }, () => row.map((k) => ({ ...k }))).flat(), last = list.at(-1);
      if (last?.steps && last.app === at) last.steps.push(...all); else list.push({ app: at, steps: all });
      continue;
    }
    if (!at) return { error: "name the app the steps are for" };
    const last = list.at(-1), all = (presses(step) ?? [step]).map((one) => ownKey(one, at));
    if (all.length > 300) return { error: "more than 300 presses in one step" };
    if (last?.steps && last.app === at) last.steps.push(...all); else list.push({ app: at, steps: all });
  }
  return { list, app: at };
}

const WORD = { confirmed: "done", partial: "only partly done", suspected_noop: "did nothing", refused: "refused", unverifiable: "sent" };
const short = (v) => { const s = typeof v === "string" ? v : JSON.stringify(v); return s.length > 60 ? `${s.slice(0, 57)}…` : s; };

/** One line per step that says more than that it was done. */
function notes(events = [], from = 0) {
  return events.flatMap((e) => {
    const plain = /^(?:clicked|pressed|typed|scrolled|dragged)$/.test(e.note ?? "") && ["confirmed", "unverifiable", undefined].includes(e.effect);
    return plain ? [] : [`step ${from + e.i + 1} ${WORD[e.effect] ?? "sent"}: ${short(e.note ?? "").slice(0, 60) === (e.note ?? "") ? e.note : String(e.note).slice(0, /^read:/.test(e.note) ? 1600 : 700)}${e.effect === "suspected_noop" && e.evidence ? ` (${e.evidence})` : ""}`];
  });
}

/** What an act or observe answered, as data. */
export const dataOf = (r) => { if (r?.structuredContent) return r.structuredContent; try { return JSON.parse(r.content[0].text); } catch { return null; } };
const pictures = (r) => (r.content ?? []).filter((c) => c.type === "image" || (c.type === "text" && /^Screenshot/.test(c.text)));
const extras = (r) => (r.content ?? []).slice(1).filter((c) => c.type === "text" && !/^Screenshot/.test(c.text)).map((c) => c.text);

/** A press that sends or deletes, already made in this run: never made again on a guess. */
function twice(run, app, steps) {
  run.pressedOnce ??= new Set();
  for (const s of steps) {
    const name = typeof s.click === "string" ? s.click : Array.isArray(s.menu) ? s.menu.at(-1) : typeof s.menu === "string" ? s.menu : null;
    if (!name || !(ONCE.test(name) || W.SEND.test(name)) || s.again) continue;
    if (run.pressedOnce.has(`${app}|${name.toLowerCase()}`)) return name;
  }
  return null;
}
const remember = (run, app, steps, upTo) => { for (const s of steps.slice(0, upTo)) for (const v of [s.click, s.menu]) if (typeof v === "string") run.pressedOnce?.add(`${app}|${v.toLowerCase()}`); };

/** A plan that ends in plain keys (arrows in a game): only the screen can say that they arrived. A wait before them, held because the page
 * was there, counted for them all once, and "I pressed them" was said of keys that never reached the page. */
const endsInKeys = (steps) => typeof steps.at(-1)?.key === "string" && !/\b(?:cmd|command|ctrl|control|alt|option)\b/i.test(steps.at(-1).key);

const NOT_ARRIVED = (n) => `all ${n} steps were sent, but it is not certain that the keys arrived: nothing on the screen changed. Do not say they were pressed. Click the page or board they are for, press them again in the same act with picture: true, and check`;

/** The same thing failed before in this task: a third try the same way is lost time. */
function failedAgain(run, app, step) {
  const key = `${app}|${JSON.stringify(step).toLowerCase()}`, n = ((run.failed ??= new Map()).get(key) ?? 0) + 1;
  run.failed.set(key, n);
  return n < 2 ? null : `This has failed ${n} times this way: do not try it like that again. Take another way now: its key, its place in the menus, a press on the spot in a picture ({press: [x, y]} after observe with picture), a link, or another app.`;
}

/** What is to be done next, piece by piece: { open } or { app, step }, each with the number `raw` of the step it comes from. */
class Row {
  constructor(feed, app, forms) { Object.assign(this, { feed, forms, at: app, pieces: [], read: 0, error: null, before: 0, taken: new Map() }); }

  /** The next piece, waited for while it is being written; null when there is none (or it is no step: `error`). */
  async peek(signal) {
    while (!this.pieces.length && !this.error && !this.feed.halted) {
      if (!this.now() && !this.error && (await this.feed.step(this.read, signal)) === undefined) return null;
    }
    return this.now();
  }

  /** The next piece if it is there already. */
  now() {
    if (this.feed.halted) return null;
    while (!this.pieces.length && !this.error && this.read < this.feed.steps.length) {
      const raw = this.read++;
      const r = segments(this.at, [this.feed.steps[raw]], this.forms);
      if (this.feed.before(raw)) { this.before++; this.at = r.app ?? this.at; continue; } // done by an answer that got lost on the way
      if (r.error) this.error = r.error;
      else { this.at = r.app; this.pieces = r.list.flatMap((x) => (x.open || x.look ? [{ ...x, raw }] : x.steps.map((step) => ({ app: x.app, step, raw })))); }
    }
    return this.pieces[0] ?? null;
  }

  take() { return this.pieces.shift(); }
  left() { return this.pieces.length + this.feed.steps.length - this.read; }
}

/** The steps for one app that go to it in one plan: those that are there, and (`feed`, only while the call is still being written) those that come. */
class Group {
  constructor(run, row, app, all) { Object.assign(this, { run, row, app, all, steps: [], raws: [], veto: null }); }

  /** Why this step may not run at all, or null. */
  against(step) {
    const again = twice(this.run, this.app, [step]);
    if (again) return `not run: "${again}" was already pressed in this task, and pressing it again could do it twice. Look whether it worked; add again: true to the step only if the screen shows it did not.`;
    const taken = this.row.taken.get(this.app) ?? [];
    if (deletesByPlaceTwice([...taken, step])) return ONE_DELETE;
    const back = undoesTooMuch(step, [...(this.run.did ?? []).filter((d) => d.app === this.app).flatMap((d) => d.steps), ...taken], this.run.said);
    if (back) return back;
    const no = keyboardRefusal(this.app, [step], { front: true }), made = guessed({ steps: [step] });
    return no ? `not run: ${no.error}` : made.length ? GUESSED(made) : null;
  }

  take() { const p = this.row.take(); this.steps.push(p.step); this.raws.push(p.raw); this.row.taken.set(this.app, [...(this.row.taken.get(this.app) ?? []), p.step]); }

  /** How many steps of the call are over when the first `n` pieces of this group are. */
  upTo(n) { const raw = this.raws[n - 1]; return raw + ((n < this.raws.length ? this.raws[n] : this.row.pieces[0]?.raw) === raw ? 0 : 1); }

  /** Everything for this app that is there already. */
  fill() {
    for (let p = this.row.now(); p && !p.open && !p.look && p.app === this.app && !(this.veto = this.against(p.step)); p = this.row.now()) this.take();
    this.lane = laneOf("act", { app: this.app, steps: this.steps });
    return this.steps.length > 0;
  }

  /** A step that needs another place in the line than those before it (the real mouse, the front, numbers of the window) begins a plan of its own. */
  apart(step) {
    const lane = laneOf("act", { app: this.app, steps: [step] });
    return lane.exclusive !== this.lane.exclusive || (lane.indexed && !this.lane.indexed) || (this.lane.shared && !lane.shared);
  }

  feed() {
    return {
      peek: async (signal) => { const p = await this.row.peek(signal); return p && !p.open && !p.look && p.app === this.app && !this.apart(p.step) && !(this.veto = this.against(p.step)) ? p.step : null; },
      take: () => this.take(),
      tail: () => (this.last() ? { until: this.all.args?.until, ...(this.all.args?.picture && { screenshot: true, max_width: 1280 }) } : {}),
    };
  }

  /** Nothing comes after this group. */
  last() { return this.all.closed && !this.row.now() && !this.row.error && !this.veto; }
}

/** `live`: the call is still being written, and its steps come one by one (feed.js); `args` is empty then. */
export async function fastAct(run, args = {}, view, live = null, done = []) {
  if (!live) {
    const steps = Array.isArray(args.steps) ? args.steps : [], plan = segments(args.app ?? "?", steps, new Map(run.forms));
    if (plan.error) return out(`error: ${plan.error}`, true);
    if (!steps.length) return out("error: no steps", true);
    if (plan.list.some((s) => s.steps && deletesByPlaceTwice(s.steps))) return out(ONE_DELETE, true);
  } else await live.begins();
  const feed = run.plan = live ?? Feed.of(args, done), first = feed.steps[0];
  const row = new Row(feed, feed.name ?? (first?.open || first?.app || feed.steps.some((s) => s?.open || s?.app) ? null : (await frontApp().catch(() => null))?.bundle), (run.forms ??= new Map()));
  const said = [], more = [];
  let looked = false, n = 0, changed = null, ok = true, unsure = false, last = null, ended = null;
  for (let next; ok && !run.stopped && (next = await row.peek());) {
    if (next.open) {
      row.take();
      ended = null;
      const made = guessed(next.open);
      if (made.length) { ok = false; said.push(GUESSED(made)); break; }
      const r = await run.execute("open_app", { ...next.open, front: args.front });
      n++;
      const text = r.content[0].text;
      if (r.isError) { ok = false; said.push(`step ${n} failed: ${text.replace(/^error: /, "")}`); more.push(...pictures(r)); break; }
      feed.ran = next.raw + (row.pieces.length ? 0 : 1);
      const told = /^ok: (?:Maps shows the way|a draft with this address)/.test(text); // it was read already
      if (next.open.url || next.open.search || told) said.push(`step ${n} done: ${text.replace(/^ok: /, "")}`);
      if (!(await row.peek()) && !row.error && (feed.args?.picture || (!feed.args?.say && !feed.args?.unread && !told))) { // unread: a saved way, nobody reads the page
        const s = await run.execute("observe", { app: next.open.app, settle: true, ...(feed.args?.picture && { screenshot: true, max_width: 1280 }) });
        if (!s.isError) { changed = view.after(next.open.app, dataOf(s)?.text ?? s.content[0].text); changed.app = next.open.app; more.push(...pictures(s)); said.push(...extras(s)); }
      }
      continue;
    }
    if (next.look) {
      const r = await lookStep(run, row.take().look, ++n); said.push(r.said); more.push(...(r.pictures ?? [])); ended = null; looked = true; ok = r.ok; if (ok) feed.ran = next.raw + 1; continue;
    }
    const app = next.app, g = new Group(run, row, app, feed);
    if (!g.fill()) { ok = false; said.push(g.veto); break; }
    const steps = (ended = g.steps), growing = !feed.closed, whole = g.last(), end = feed.args ?? {};
    const byScreen = growing ? "key" in steps[0] || "wait" in steps[0] : whole && !end.until && endsInKeys(steps);
    if (byScreen) { const b = await run.execute("observe", { app }); if (!b.isError) view.look(app, dataOf(b)?.text ?? b.content[0].text); }
    if (feed.halted) break;
    let over = 0; // steps that are over, whatever became of the plan after them
    const r = await run.execute("act", { app, steps: [...steps], state: "settled", ...(whole && end.until && { until: end.until }), ...(end.picture && whole && { screenshot: true, max_width: 1280 }) },
      { onDone: (i) => { over = Math.min(i + 1, steps.length); }, ...(growing && { feed: g.feed(), skipState: () => { const p = row.now(); return !!p && !p.open && !p.look && p.app === app && !g.veto; } }) });
    const d = dataOf(r), whatItSaid = Array.isArray(d?.events);
    if (whatItSaid) over = Math.min(d.failed ? d.failed.i : steps.length, steps.length);
    if (over) {
      remember(run, app, steps, over);
      feed.ran = g.upTo(over);
      if (d?.failed || d?.effect !== "suspected_noop") run.did?.push({ app, steps: steps.slice(0, over) });
    }
    if (!whatItSaid) { ok = false; said.push(r.content[0].text, ...(over ? [`before that these steps were carried out, do not do them again: ${JSON.stringify(steps.slice(0, over))}`] : [])); n += over; break; }
    said.push(...notes(d.events.filter((e) => !d.failed || e.i !== d.failed.i), n), ...extras(r));
    const was = changed;
    changed = d.state && !d.state.startsWith("AX state unavailable") ? { ...view.after(app, d.state), app } : was;
    last = d.events.at(-1);
    if (!d.failed && !d.state && steps.every((s) => "read" in s)) said.push("(Only this was read; observe for the other parts of the screen.)");
    if (d.failed) {
      ok = false;
      if (/no single menu item|nothing called/.test(d.failed.error)) (run.missed ??= new Set()).add(app); // its map may be old (maps/after.js)
      const rest = row.left() + Math.max(0, steps.length - d.failed.i - 1);
      said.push(`step ${n + d.failed.i + 1} (${short(steps[d.failed.i] ?? "until")}) failed: ${d.failed.error}${!feed.closed ? " No step after it ran." : rest > 0 ? ` The ${rest} step(s) after it did not run.` : ""}`);
      const stuck = failedAgain(run, app, steps[d.failed.i] ?? { until: end.until });
      if (stuck) said.push(stuck);
      more.push(...pictures(r));
      break;
    }
    if (g.veto) { ok = false; said.push(g.veto); break; }
    if (g.last()) { const until = feed.args?.until; more.push(...(feed.args?.picture ? pictures(r) : [])); unsure = d.effect === "suspected_noop" || d.effect === "partial" || ((byScreen || d.effect !== "confirmed") && last?.effect !== "confirmed" && changed?.same === true && !until); }
    n += steps.length;
  }
  if (run.plan === feed) run.plan = null;
  const end = feed.args ?? {};
  if (ok && feed.halted) { ok = false; said.push(`${feed.halted}: nothing after step ${n} was begun`); }
  if (ok && row.error) { ok = false; said.push(`step ${n + 1} failed: ${row.error}`); }
  if (row.before) said.unshift(`the first ${row.before} step(s) had been carried out already, before your answer was cut off; they did not run again`);
  const lost = unsure && changed?.same === true && !end.until && ended && endsInKeys(ended);
  const head = ok && !n && row.before ? "all of these steps had been carried out already; look at the screen before going on" : ok ? (lost ? NOT_ARRIVED(n) : unsure ? `all ${n} steps were sent, but it is not certain that the last one did anything` : `all ${n} steps done`) : "stopped";
  const screen = changed ? `${changed.whole ? `screen of ${changed.app} now:\n` : ""}${changed.text}` : "";
  const nothing = last?.effect === "suspected_noop";
  if (n || !ok) run.proof?.steps({ ok, unsure, app: changed?.app ?? row.at, hard: !ok || nothing, line: doubtLine(said, head), seen: run.latest?.get(changed?.app) ?? "" });
  if (live && end.say && run.rules?.speaking?.open) await run.rules.speaking.over; // the words for the user come after their sentence
  const no = ok && end.say ? refusal(ended ?? [], changed) : null;
  if (no) said.push(`The screen answers: “${no}”. Do what it asks for, or tell them.`);
  if (ok && n && !unsure && !no && end.say && !looked /* what the pages say is news: words written before that are no answer */ && !run.inbox.length) {
    const r = run.reply(String(end.say), end.done ?? true);
    if (r.content[0].text === "Shown to the user.") return { ...out(`${head}. Shown to the user.`), said: true };
  }
  // Two calls of one step each in a row: a round of thinking for every press. Said once each time it happens.
  run.singles = feed.steps.length === 1 && ok ? (run.singles ?? 0) + 1 : 0;
  const nudge = run.singles === 2 ? "\n(Send the next steps you are sure of together, in one act.)" : "";
  if (nudge) run.singles = 0;
  const kept = end.say ? `\n(${ok ? "Your words were not shown: check the result" : "Your words were not shown"}, then reply.)` : "";
  return out(`${head}${said.length ? `\n${said.join("\n")}` : ""}${screen ? `\n${screen}` : ""}${kept}${nudge}`, !ok, more);
}

/** `observe` of the fast path: the front app without a name, short text, a picture only when asked. */
export async function fastObserve(run, args = {}, view) {
  const app = args.app ?? (await frontApp().catch(() => null))?.bundle;
  if (!app) return out("error: name the app to look at", true);
  const r = await run.execute("observe", { app, settle: true, ...(args.picture && { screenshot: true, max_width: 1280 }) });
  if (r.isError) return r;
  return out([view.look(app, dataOf(r)?.text ?? r.content[0].text, { find: args.find }), ...extras(r)].join("\n"), false, pictures(r));
}
