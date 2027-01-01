// What Jarvis opened itself: the windows, tabs and apps of a conversation, so that "close everything you opened" closes exactly those in one go,
// Finder windows included, and nothing of the user's. Whose something is, is never guessed from a title. It is Jarvis's when it was not there
// before a step, was there after it, belongs to the app the step was about, and nobody clicked or typed on the Mac in between; or when the
// helper opened it with its own hands (an address, a folder). Everything else counts as the user's and stays (native Opened.swift).
import { hands as theHands } from "../hands.js";
import { heardText } from "../rules/index.js";
import { reuseOwnGame } from "./geoguessr/own-tabs.js";
import { quietAgain } from "./look-up/meanwhile.js";
import { isBrowser } from "./weblink.js";

const LOOK_MS = 700, CLOSE_LOOK_MS = 3000, SOON = [0, 600], LATER = [0, 600, 2500, 6000], KEPT = 200, LATE_MS = 1500;
const low = (s) => String(s ?? "").toLowerCase().replace(/\.app$/, "");
export const is = (w, name) => !!low(name) && [w.app, w.bundle, w.name, w.id].some((v) => typeof v === "string" && low(v) === low(name));
const tabsOf = (at, window) => (at?.tabs ?? []).filter((t) => t.window === window);

/** What is there in `after` and was not in `before`: { windows, tabs, apps }. `names`: the apps the step was about; `any`: it may have been any app. */
export function fresh(before, after, { names = [], any = false } = {}) {
  const had = new Set(before.windows.map((w) => w.id)), about = (w) => any || w.bundle === after.front || names.some((n) => is(w, n));
  const windows = after.windows.filter((w) => w.seen && !had.has(w.id) && about(w)), ids = new Set(windows.map((w) => w.id)), tabs = [];
  for (const id of new Set(after.tabs.map((t) => t.window))) {
    const now = tabsOf(after, id);
    if (ids.has(id)) { tabs.push(...now); continue; }
    const w = after.windows.find((x) => x.id === id);
    if (!w || !had.has(id) || !about(w) || !before.asked?.includes(w.bundle)) continue; // nobody looked at its tabs before
    // A window with one tab may show no row of tabs: then its only tab has no name yet, and is the user's.
    const was = tabsOf(before, id), more = now.length - Math.max(1, was.length), come = now.filter((t) => !was.some((b) => b.key === t.key));
    if (more > 0) tabs.push(...(come.length <= more ? come : come.filter((t) => t.active).slice(0, more)));
  }
  return { windows, tabs, apps: after.apps.filter((a) => a.id && !before.apps.some((b) => b.id === a.id) && about({ app: a.name, bundle: a.id })).map((a) => a.id) };
}

/** What to close now. `mine`: what Jarvis opened; `at`: what is open; `keep`: names or titles that stay. */
export function plan(mine, at, keep = []) {
  const stays = (w) => keep.some((k) => is(w, k) || (low(k).length > 2 && low(w.title).includes(low(k)))), here = (id) => at.windows.find((w) => w.id === id);
  const own = new Set(mine.filter((m) => m.tab).map((m) => m.tab)), ids = mine.filter((m) => m.window && !m.tab).map((m) => m.window), windows = [], tabs = [], left = [];
  for (const id of ids) {
    const w = here(id), row = tabsOf(at, id), theirs = row.filter((t) => !own.has(t.key)).length || (!row.length && mine.some((m) => !m.tab && m.window === id && m.shared)); // its one tab left, without a row, may be theirs
    if (!w) continue;
    if (stays(w) || row.some(stays)) left.push({ ...w, why: "it was to stay" });
    else if (theirs) left.push({ ...w, why: "a tab in it is the user's" });
    else windows.push(w);
  }
  for (const t of at.tabs) if (own.has(t.key) && !windows.some((w) => w.id === t.window) && !stays(t)) tabs.push(t);
  const apps = mine.filter((m) => m.launched).map((m) => m.launched).filter((b) => at.apps.some((a) => a.id === b) && !left.some((l) => l.bundle === b) && !keep.some((k) => at.apps.some((a) => a.id === b && is(a, k))));
  return { windows, tabs, apps, left };
}

const list = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`), called = (w) => (w.title ? `${w.app} “${w.title.slice(0, 60)}”` : w.app);
const WHY = { unsaved: "it has changes that are not saved: save it, then close again", asks: "it asks something", stays: "it did not close" };

/** A tab with the results of a web search, by the title every search engine gives it. */
const A_SEARCH = /(?:[-–] Google(?:[ -](?:Search|Suche|Zoeken))?|[-–] (?:Recherche|Buscar con|Cerca con) Google| at DuckDuckGo|[-–] (?:Microsoft )?Bing|[-–] (?:Search|Suchen|Rechercher)|[-–] Ecosia(?: - \w+)?|[-–] Brave Search|Startpage Search Results)\s*$/i;
export class Opened {
  /** `op`: the helper; `talk()`: the conversation now; `quit(app)`: as the Quit command does; `cancel(app)`: answers what an app asks with Cancel. */
  constructor({ op, talk = () => null, quit = async () => ({}), cancel = async () => {}, busy = () => null, hands = theHands, now = Date.now, wait = (ms) => new Promise((r) => { setTimeout(r, ms).unref?.(); }), log = () => {} }) {
    Object.assign(this, { op, talk, quit, cancel, busy, hands, now, wait, log, mine: [], theirs: new Set(), late: Promise.resolve() });
  }

  /** What the tabs are called, each under whose it is. A browser may use the place of a closed tab in its row for another one: a tab of Jarvis's that
   * suddenly bears the name of one of the user's is then theirs. */
  note(at) {
    const mine = (t) => this.mine.some((m) => m.tab === t.key);
    // A window of its own with one tab may show no row of tabs. When the row comes up, the one tab in it that nobody knows is the first one: Jarvis's too.
    for (const w of this.mine.filter((m) => m.window && !m.tab && !m.row)) {
      const row = tabsOf(at, w.window), unknown = row.filter((t) => !mine(t));
      if (!row.length) continue;
      w.row = true;
      if (unknown.length === 1) this.mine = [...this.mine, { tab: unknown[0].key, in: w.window, talk: w.talk, at: w.at }];
    }
    for (const t of at.tabs ?? []) { const m = this.mine.find((x) => x.tab === t.key); if (!m) { this.theirs.add(t.title); const w = this.mine.find((x) => !x.tab && x.window === t.window); if (w) w.shared = true; } else if (!this.theirs.has(t.title)) m.titles = new Set(m.titles).add(t.title); }
    if (this.theirs.size > KEPT) this.theirs = new Set([...this.theirs].slice(-KEPT));
  }
  doubtful(t) { return this.theirs.has(t.title) && !this.mine.find((m) => m.tab === t.key)?.titles?.has(t.title); }

  /** Closes just these, by their own close button; says of each what became of it. */
  shut({ windows = [], tabs = [] }) { return this.op("close_these", { windows, tabs }, 8000); }
  look(names = [], ms = LOOK_MS) { return this.op("opened", { tabs: [...new Set(names.filter(isBrowser))] }, ms); }

  add(entry) {
    const e = { ...entry, talk: this.talk(), at: this.now(), words: heardText() }, same = (m) => m.window === e.window && m.tab === e.tab && m.launched === e.launched;
    if (!this.mine.some(same)) this.mine = [...this.mine, e].slice(-KEPT);
  }

  /** The helper opened it with its own hands: { tab, in } or { window, tab }. */
  made(m, url = null) { if (m?.window) this.add({ window: m.window }); if (m?.tab) this.add({ tab: m.tab, in: m.in ?? m.window, ...(url && { url }) }); }

  /** The window of this browser that is in front of its others. */
  frontWindow(at, browser) { return at.windows.find((w) => w.seen && is(w, browser))?.id ?? null; }

  /** The tab of this conversation, in the browser's front window, that Jarvis opened for an address `fits` says yes to: { key, title, active }, or null. */
  async again(browser, fits) {
    const mine = this.mine.filter((m) => m.tab && m.url && m.talk === this.talk() && fits(m));
    if (!mine.length) return null;
    const at = await this.look([browser]);
    this.note(at);
    const front = at.windows.find((w) => w.seen && is(w, browser)), t = front && tabsOf(at, front.id).findLast((o) => mine.some((m) => m.tab === o.key));
    return t && !this.doubtful(t) ? t : null;
  }

  /** Whether what this browser shows was opened by Jarvis. In doubt it is the user's. */
  async ownInFront(browser) {
    const at = await this.look([browser]);
    this.note(at);
    const shown = at.windows.filter((w) => w.seen && is(w, browser));
    return shown.length > 0 && shown.every((w) => {
      const tab = tabsOf(at, w.id).find((t) => t.active);
      return tab ? this.mine.some((m) => m.tab === tab.key) && !this.doubtful(tab) : this.mine.some((m) => m.window === w.id && !m.tab && !m.shared);
    });
  }

  /** Does `job` and remembers what it opened. `names`: the apps it is about; `any`: it may open another; `slow`: its window may take a while. */
  async during({ names = [], any = false, slow = false }, job) {
    if (any || names.some(isBrowser)) await this.busy(); // pages that are still being read come and go by themselves
    const from = this.now(), before = await this.look(names).catch(() => null);
    if (before?.tabs) this.note(before);
    try { return await job(); } finally { if (before?.windows) { const seen = this.after(before, { names, any, from }, slow ? LATER : SOON).catch((e) => this.log(`opened: ${e.message}`)); this.late = Promise.all([this.late, seen]); if (names.some(isBrowser)) this.lateWeb = Promise.all([this.lateWeb, seen]); } }
  }

  async after(before, how, times) {
    let gone = 0;
    await this.busy();
    for (const ms of times) {
      await this.wait(ms - gone); gone = ms;
      const at = await this.look(how.names);
      if (this.hands.pressedAt >= how.from) return void this.log("opened: the user used the Mac meanwhile, so what came up counts as theirs");
      const f = fresh(before, at, how);
      for (const w of f.windows) this.add({ window: w.id });
      for (const t of f.tabs) this.add({ tab: t.key, in: t.window, titles: new Set([t.title]) });
      for (const b of f.apps) this.add({ launched: b });
      this.note(at);
    }
  }

  /** At the end of a task: closes the web pages this task opened since `from` only to read them. The page in front of a browser that is in front stays
   * (`shown`), and so does everything that was there before. `searches`: only pages with the results of a web search. Resolves to the names of what was closed. */
  async closeRead({ from = 0, shown = false, searches = false } = {}) {
    await this.busy();
    await Promise.race([this.lateWeb, this.wait(LATE_MS)]);
    const of = (m) => m.talk === this.talk() && m.at >= from, mine = this.mine.filter((m) => (m.tab || m.window) && of(m));
    if (!mine.length) return [];
    const first = await this.look([], CLOSE_LOOK_MS), browsers = first.apps.map((a) => a.name).filter(isBrowser), at = browsers.length ? await this.look(browsers, CLOSE_LOOK_MS) : first;
    this.note(at);
    const own = (t) => this.mine.some((m) => m.tab === t.key && of(m)) && !this.doubtful(t), stays = (t) => shown && t.active && at.windows.find((w) => w.id === t.window)?.bundle === at.front;
    const tabs = at.tabs.filter((t) => own(t) && !stays(t) && (!searches || A_SEARCH.test(t.title ?? "")));
    // A window of its own whose tabs all go is closed as a whole; the last tab of a window that was there before is never closed.
    // One with a single tab may show no row of tabs at all: then it goes when nobody else has put a tab into it.
    const all = (w) => { const row = tabsOf(at, w.id); return row.length ? row.every((t) => tabs.includes(t)) : !searches && !(shown && w.bundle === at.front); };
    const windows = at.windows.filter((w) => isBrowser(w.app) && this.mine.some((m) => m.window === w.id && !m.tab && !m.shared && of(m)) && all(w));
    const single = tabs.filter((t) => !windows.some((w) => w.id === t.window)), last = (t) => tabsOf(at, t.window).every((o) => single.includes(o)) && tabsOf(at, t.window)[0] === t;
    const go = single.filter((t) => !last(t));
    if (!windows.length && !go.length) return [];
    const { said = {} } = await this.op("close_these", { windows: windows.map((w) => w.id), tabs: go.map((t) => t.key) }, 8000), done = [...go, ...windows].filter((x) => /^(?:closed|gone)$/.test(said[x.key ?? x.id]));
    this.mine = this.mine.filter((m) => !done.some((x) => (m.tab ? x.key === m.tab || x.id === m.in : m.window === x.id)));
    this.log(`opened: ${done.length} page(s) that were only read are closed again`);
    return done.map(called);
  }

  /** Closes what this conversation opened (after a pause: the last one that opened something). Resolves to { closed: [names], left: [{ name, why }] }. */
  async close({ keep = [] } = {}) {
    await this.busy();
    await Promise.race([this.late, this.wait(LATE_MS)]);
    const talk = this.mine.some((m) => m.talk === this.talk()) ? this.talk() : this.mine.at(-1)?.talk;
    if (!this.mine.length) return { closed: [], left: [] };
    const first = await this.look(), browsers = first.apps.map((a) => a.name).filter(isBrowser), at = browsers.length ? await this.look(browsers) : first;
    this.note(at);
    const mine = this.mine.filter((m) => m.talk === talk), sure = mine.filter((m) => !m.tab || !at.tabs.some((t) => t.key === m.tab && this.doubtful(t)));
    const p = plan(sure, at, keep), closed = [], left = p.left.map((w) => ({ name: called(w), why: w.why }));
    // An app that Jarvis started, with nothing else open in it, is quit as a whole; Finder and the user's apps only lose the windows.
    for (const b of p.apps) {
      const name = at.apps.find((a) => a.id === b)?.name ?? b;
      if (this.hands.touched?.has(low(b)) || this.hands.touched?.has(low(name)) || !(await this.op("only_these", { app: b, windows: mine.filter((m) => m.window).map((m) => m.window) })).yes) continue;
      const r = await this.quit(b).catch(() => ({}));
      if (/^(?:quit|closing|not-running)$/.test(r.state)) { closed.push(name); p.windows = p.windows.filter((w) => w.bundle !== b); p.tabs = p.tabs.filter((t) => t.app !== name); } else await this.cancel(b).catch(() => {});
    }
    const { said = {} } = p.windows.length + p.tabs.length ? await this.op("close_these", { windows: p.windows.map((w) => w.id), tabs: p.tabs.map((t) => t.key) }, 15_000) : {};
    for (const x of [...p.tabs, ...p.windows]) {
      const s = said[x.key ?? x.id];
      if (s === "closed") closed.push(called(x)); else if (WHY[s]) { left.push({ name: called(x), why: WHY[s] }); if (s === "asks") await this.cancel(x.app).catch(() => {}); }
    }
    const open = new Set(left.map((l) => l.name)), over = [...p.tabs, ...p.windows].filter((x) => !open.has(called(x)));
    this.mine = this.mine.filter((m) => !(m.talk === talk && over.some((x) => (m.tab ? x.key === m.tab : m.window === x.id))));
    this.log(`opened: closed ${closed.length}${left.length ? `, left ${left.map((l) => `${l.name} (${l.why})`).join(", ")}` : ""}`);
    return { closed, left };
  }
}

const NOTHING = { during: (_how, job) => job(), made: () => {}, close: null };
/** The one list of the service, or a stand-in where there is no helper that can tell (another system, tests). */
export function openedOf(rt) {
  const x = rt?.executor;
  if (process.platform !== "darwin" || typeof x?.op !== "function" || typeof x.quit !== "function") return NOTHING;
  x.reuseOwnGame ??= (app, shown) => reuseOwnGame(app, shown, { log: (m) => rt.log?.(m) });
  return (rt.opened ??= (x.opened = new Opened({ op: (op, args, ms = 4000) => x.op(op, args, ms), talk: () => rt.talk?.() ?? null, quit: (app) => x.quit(app, 3000), cancel: (app) => cancelBox(x, app), busy: () => quietAgain(rt), log: (s) => rt.log?.(s) })));
}
export async function cancelBox(x, app) {
  const box = (await x.popups(app)).filter((p) => p.kind !== "banner").at(-1), no = box?.buttons?.find((b) => /^(?:cancel|annuler|cancelar|not now)$/i.test(b.trim()));
  if (no) await x.popupPress(box.app, box, no);
}

/** The apps a call is about, and whether it may open others. */
export function aboutCall(name, args = {}) {
  const steps = Array.isArray(args.steps) ? args.steps : [];
  const names = [args.app, ...steps.map((s) => s?.app), ...(args.url || args.search || name === "look_up" ? ["Safari"] : [])].filter((n) => typeof n === "string" && n);
  return { names, any: name !== "act" && name !== "open_app", slow: name !== "act" };
}

const OPENS_NOTHING = /^(?:play_game|save_pdf|two_windows|observe|reply|own|calculate|check_dates|remember|login|hand_to_user|sound_rule|system_popup|close_opened|which_ones|product_docs|forward_points|mark_screen|change_settings|resize_bar|place_bar)$/;
/** Typing, drawing, scrolling, looking and plain keys open nothing: such steps go without a look (some 20 ms). */
const PLAIN_KEY = /^(?:.|up|down|left|right|space|tab|escape|esc|backspace|delete|home|end|page ?(?:up|down))$/i;
const still = (s) => ["draw", "scroll", "read", "wait"].some((k) => k in s) || ("type" in s && !/\n/.test(String(s.type)) && !s.click && !s.press) || (typeof s.key === "string" && PLAIN_KEY.test(s.key));
const opensNothing = (name, args, more) => OPENS_NOTHING.test(name) || (name === "act" && !more && Array.isArray(args?.steps) && args.steps.length > 0 && args.steps.every((s) => s && typeof s === "object" && still(s)));
/** One call of a run, with an eye on what it opens. `more`: further steps are still being written. */
export const watched = (rt, name, args, job, more = false) => (opensNothing(name, args, more) ? job() : openedOf(rt).during(aboutCall(name, args), job));

export const CLOSE_OPENED_HELP = "Close in one go everything you opened in this conversation: windows, tabs, Finder windows and apps, and nothing of the user's. For \"close everything you opened\", always this and not one by one. What is not saved stays open and is named.";
export const CLOSE_OPENED_PROPERTIES = { keep: { type: "array", items: { type: "string" }, description: "apps or titles that stay open" } };

export const wantsClosed = (messages) => messages.some((m) => m.role === "user" && typeof m.content === "string" && /\b(?:clos\w*|quit|shut|tidy|clean|ferm\w*|cierr\w*|cerr\w*)\b/i.test(m.content));

export async function runCloseOpened({ keep = [] } = {}, { rt } = {}) {
  const book = openedOf(rt);
  if (!book.close) return { text: "error: Jarvis's helper is not running" };
  const { closed, left } = await book.close({ keep: [keep].flat().map(String) });
  const rest = left.length ? ` Still open: ${left.map((l) => `${l.name} (${l.why})`).join("; ")}.` : "";
  return { text: closed.length ? (closed.length > 2 ? `ok: Closed the ${closed.length} things I had opened.${rest}\nThese: ${list(closed)}` : `ok: closed ${list(closed)}.${rest}`) : `ok: nothing that I opened was left to close.${rest}` };
}
