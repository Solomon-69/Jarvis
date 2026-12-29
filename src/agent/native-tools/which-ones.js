// Keeps, closes, reloads or shows the tabs, windows and documents a sentence names (which/words.js), and looks before and after what is really
// open. Every name has to be found before anything is touched. What is not saved is saved first; what asks a question or stays open is an error,
// and the agent goes on from there.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fits, KNOWN, pick, things } from "../which/pick.js";
import { isBrowser } from "../weblink.js";
import { clearName, toDocuments } from "./close-all.js";
import { runInFront } from "./in-front.js";

const LOOK_MS = 1500, CLOSE_MS = 15_000, SEEN_MS = 900, AGAIN_MS = 60;
const low = (s) => String(s ?? "").toLowerCase();
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const list = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
const short = (t) => { const s = String(t).split(/\s+[-–—|·]\s+/)[0].trim() || String(t); return s.length > 40 ? `${s.slice(0, 38).trim()}…` : s; };
const named = (xs) => { const n = xs.map((x) => short(x.title)); return new Set(n).size === n.length ? n : xs.map((x) => String(x.title).slice(0, 60)); };
const kindWord = (step, app, n) => `${step.kind === "window" || !(isBrowser(app.name) || step.kind === "tab") ? (step.kind === "document" ? "document" : "window") : "tab"}${n === 1 ? "" : "s"}`;
class Unclear extends Error {}

/** What is open now, with the app a step is about: { at, app, front }. */
async function look(x, step) {
  const want = step.app === "browser" ? null : step.app, first = await x.op("opened", { tabs: [want ?? "Safari"] }, LOOK_MS);
  const running = first.apps.map((a) => ({ ...a, known: KNOWN[low(a.id)] })), inFront = running.find((a) => a.id === first.front);
  const browsers = running.filter((a) => a.known && isBrowser(a.known) && first.windows.some((w) => w.bundle === a.id && w.seen && w.title));
  let app = want ? running.find((a) => a.known === want) : step.app === "browser" ? null : inFront?.known ? inFront : null;
  if (want && !app) throw new Unclear(`${want} is not open`);
  const web = step.kind === "tab" || step.do !== "close";
  if (!app || (web && !want && !isBrowser(app.known) && !(await rows(x, app)))) {
    if (!inFront?.known && step.kind && step.kind !== "tab" && !step.app) throw new Unclear("that app closes its windows in its own way");
    app = browsers.length === 1 ? browsers[0] : browsers.find((b) => b.id === first.front);
    if (!app) throw new Unclear(browsers.length ? "several browsers are open" : "no browser is open");
  }
  return seen(x, { id: app.id, name: app.known }, first);
}
const rows = async (x, app) => (await x.op("opened", { tabs: [app.id] }, LOOK_MS)).tabs.some((t) => low(t.app) === low(app.name) || low(t.app) === low(app.known));
async function seen(x, app, first = null) {
  const [at, w] = await Promise.all([first?.asked?.some((a) => low(a) === low(app.id)) ? first : x.op("opened", { tabs: [app.id] }, LOOK_MS), x.op("window", { app: app.id }, LOOK_MS).catch(() => ({}))]);
  return { at, app, front: { id: w.windowId ?? null, titles: [w.title].flat().filter(Boolean) } };
}
const AGAIN_LOOK_MS = 700;
const open = (now, step) => things(now.at, now.app, step.kind, now.front);
const count = (xs, title) => xs.filter((t) => (t.title ?? t) === title).length; // the title of a page that stays may change meanwhile

/** Looks until `right(list)` holds, or the time is over. */
async function until(x, now, step, right, ms = SEEN_MS) {
  for (const end = Date.now() + ms; ;) {
    const next = await seen(x, now.app), xs = open(next, step);
    if (right(xs, next) || Date.now() > end) return { next, xs, ok: right(xs, next) };
    await pause(AGAIN_MS);
  }
}

/** A document with changes: saved where it is, or, a new one, under a clear name in Documents. True when it is safe to close. */
async function save(x, hands, app, item, files) {
  if (item.window) {
    if ((await x.op("window", { app: app.id }, LOOK_MS)).windowId !== item.window) await x.op("menu", { app: app.id, path: ["Window", item.title] }, 3000).catch(() => null);
    if ((await x.op("window", { app: app.id }, LOOK_MS)).windowId !== item.window) return false;
    await hands.key(app.id, "cmd+s");
  }
  const dir = join(homedir(), "Documents"), name = clearName(app.name, dir, new Date(), existsSync);
  for (let i = 0; i < 4; i++) {
    const r = await x.op("save_sheet", { app: app.id, name }, 6000).catch(() => ({}));
    if (r.sheet) { if (r.saved) files.push(await toDocuments({ id: app.id, name: app.name }, r.name, r.place)); return !!r.saved; }
    await pause(100);
  }
  return !!item.window; // no question came: the file was there already
}

async function close(x, hands, first, step, files) {
  // While a page loads anew Safari may tell of no other tab for a moment: "nothing else was open" is said only when a later look agrees (29 Dec 2026).
  const none = (at) => { const p = pick(step, open(at, step), at.front.id); return !p.why && !p.hit.length; };
  const now = none(first) ? (await until(x, first, step, (_, next) => !none(next), AGAIN_LOOK_MS)).next : first;
  const all = open(now, step), p = pick(step, all, now.front.id), { app } = now;
  if (p.why) throw new Unclear(p.why);
  if (!p.hit.length) return `Nothing else was open.`;
  const web = isBrowser(app.name), whole = web && !p.stay.length && step.kind !== "window", left = all.filter((t) => !p.hit.includes(t)).map((t) => t.title);
  // From the right end of the row: a browser may give the place of a closed tab to the next one, and with it the number it is known by.
  const gone = whole ? [...new Set(p.hit.map((h) => h.in))].map((id) => ({ window: id })) : [...p.hit].reverse();
  const beside = low(app.id) === "com.apple.safari" && p.current?.tab && p.hit.length > 1 && p.stay.length === 1 && p.stay[0] === p.current && p.from.every((t) => t.in === p.current.in && p.current.in === now.front.id);
  const said = beside && await x.op("menu", { app: app.id, path: ["File", "Close Other Tabs"] }, 3000).then(() => true, () => false) ? {}
    : (await x.op("close_these", { windows: gone.filter((g) => g.window).map((g) => g.window), tabs: gone.filter((g) => g.key).map((g) => g.key) }, CLOSE_MS)).said ?? {};
  if (!web) for (const g of p.hit) {
    const s = said[g.key ?? g.window];
    if (s !== "unsaved" && s !== "asks") continue;
    if (!(await save(x, hands, app, g, files))) throw new Unclear(`“${g.title}” has changes that could not be saved, so it is still open`);
    if (g.window) await x.op("close_these", { windows: [g.window], tabs: [] }, CLOSE_MS);
  }
  const { xs, ok } = await until(x, now, step, (n) => n.length === left.length && p.hit.every((h) => count(n, h.title) === count(left, h.title)));
  if (!ok) {
    const lost = xs.length < left.length ? left.filter((t) => !xs.some((n) => n.title === t)) : [], stays = p.hit.filter((h) => xs.some((n) => n.title === h.title));
    throw new Unclear(lost.length ? `${list(lost.map(short))} is no longer open, and was to stay` : stays.length ? `${list(named(stays))} did not close` : "it is not certain what closed");
  }
  const what = p.stay.length || step.names ? `Closed ${p.hit.length < 4 ? list(named(p.hit)) : `${p.hit.length} ${kindWord(step, app, p.hit.length)}`}.` : `Closed all the ${app.name} ${kindWord(step, app, 2)}.`;
  const rest = p.stay.filter((s) => p.from.includes(s)), more = all.length - p.from.length;
  return `${what}${rest.length && rest.length < 4 ? ` ${list(named(rest))} ${rest.length > 1 ? "are" : "is"} still open.` : ""}${more ? ` ${more} in another window ${more > 1 ? "stay" : "stays"} open too.` : ""}`;
}

/** Brings one tab of the browser to the front, and looks that it is there. */
async function show(rt, x, now, item) {
  if (item.in === now.front.id && open(now, { kind: "tab" }).some((t) => t.active && t.in === item.in && t.title === item.title)) return;
  if (item.in !== now.front.id) throw new Unclear("it is in another window");
  const r = await runInFront({ action: "tab", name: item.title, app: now.app.id }, { rt });
  if (/^error/.test(r.text)) throw new Unclear(r.text.replace(/^error:\s*/, ""));
  const { ok } = await until(x, now, { kind: "tab" }, (xs) => xs.some((t) => t.active && t.in === item.in && t.title === item.title));
  if (!ok) throw new Unclear(`${short(item.title)} did not come to the front`);
}
async function doStep(rt, x, step, files, seenNow) {
  const hands = rt.engine.x, now = seenNow ?? await look(x, step);
  if (step.do === "close") return close(x, hands, now, step, files);
  if (!isBrowser(now.app.name)) throw new Unclear("that works in a browser only");
  const p = pick(step, open(now, step), now.front.id);
  if (p.why) throw new Unclear(p.why);
  if (step.do === "show") {
    await show(rt, x, now, p.hit[0]);
    if (now.at.front !== now.app.id) await hands.raise?.(now.app.name);
    return `The ${short(p.hit[0].title)} tab is in front.`;
  }
  for (const item of p.hit) { await show(rt, x, await seen(x, now.app), item); await hands.key(now.app.id, "cmd+r"); }
  if (p.hit.length > 1 && p.current) await show(rt, x, await seen(x, now.app), p.current).catch(() => {});
  return step.self ? "Reloaded." : `Reloaded ${p.hit.length < 4 ? list(named(p.hit)) : `${p.hit.length} tabs`}.`;
}

export async function runWhichOnes({ steps = [], bare = false, else: other = null } = {}, ctx = {}) {
  const { rt } = ctx, x = rt?.executor, done = [], files = [];
  if (typeof x?.op !== "function" || typeof rt.engine?.x?.key !== "function") return { text: "error: Jarvis's helper is not running" };
  const before = async () => { const { runNativeTool } = await import("./index.js"); return runNativeTool(other.name, other.args, ctx); };
  let app = null, first = null;
  try {
    // First everything is looked for, then the first thing is done. A name alone may be an app that is on: that is what it meant before.
    for (const s of steps) {
      const now = await look(x, s), p = pick(s, open(now, s), now.front.id), said = [...(s.names ?? []), ...(s.except ?? [])];
      const on = bare ? said.filter((n) => now.at.apps.some((a) => fits(n, a.name) === 2)) : [];
      if (on.length && !p.why && on.some((n) => open(now, s).some((t) => fits(n, t.title) === 2))) return { text: "error: a tab or window and an app of that name are both open" };
      if (on.length) throw new Unclear("an app of that name is open");
      if (p.why && !(p.why.startsWith("nothing of that kind") && done.length)) throw new Unclear(p.why);
      app = now.app.id; first ??= now;
    }
  } catch (e) {
    if (!(e instanceof Unclear)) return { text: `error: ${e.message}` };
    return other ? before() : { text: `error: ${e.message}` };
  }
  try { for (const s of steps) { ctx.signal?.throwIfAborted?.(); done.push(await doStep(rt, x, s, files, s === steps[0] ? first : null)); } } catch (e) {
    return { app, text: `error: ${e.message}${done.length ? ` (done already: ${done.join(" ")})` : ""}` };
  }
  const here = files.filter((f) => !f.place), there = files.filter((f) => f.place);
  return { app, text: `ok: ${done.join(" ")}${here.length ? ` Saved in Documents: ${list(here.map((f) => f.file))}.` : ""}${there.map((f) => ` ${f.file} is saved in ${f.place}.`).join("")}` };
}
