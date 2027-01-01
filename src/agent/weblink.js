// Opening a web address or a web search in a browser, and checking that the page came up.
// Chrome on macOS takes text typed into its address bar in the background, but a background Return
// there only reloads the current page (its omnibox offers no AXConfirm, and the SkyLight Return is
// taken as a reload), so a run answered "searched" over a bar that only held "Pinterest" (founder
// 2026-12-21). Safari's bar does submit in the background; Windows browsers are never driven at all
// (high risk). So open_app takes url or search and hands the address to the browser as a link click
// would (`open -g -a` on macOS, Start-Process on Windows). Chrome and Edge come to the front when
// they open a link from outside, so the loop runs this as a foreground action, like activate_app.
// The result says ok only once a window of that browser shows the page: a new title with the query
// (a search), or with the site's name or the site in the address bar (a url).
import { tabFor } from "./same-tab.js"; import { openAgain } from "./open-again.js";
import { searchInside } from "./live/own-search.js";
import { hands } from "../hands.js";
import { execFile } from "node:child_process";
import { platform } from "../platform/index.js";
import { appWindows } from "../wintitles.js";
import { knownHighRisk } from "../executor/highrisk.js";
import { browserAllowed, browserOf } from "../executor/browsers.js";
import { openBackground } from "../web-core/web-cdp.js";
import { barValue } from "./webcheck.js";

// A Chromium browser that is on and has its DevTools port open (web-cdp.js): the page opens in a background tab.
const backgroundTab = async (app, url) => {
  const hit = knownHighRisk(app), b = browserOf(hit);
  return b && b.id !== "safari" && b.id !== "firefox" && browserAllowed(hit) ? openBackground(b.id, url) : null;
};

const BROWSER = /chrome|chromium|safari|edge|msedge|firefox|brave|opera|vivaldi|arc\b|zen|browser|浏览器|瀏覽器/i;
export const isBrowser = (app) => BROWSER.test(String(app ?? ""));

// A new tab's own title: not a loaded page.
const BLANK = /^(new tab|untitled|about:blank|start page|favorites|新标签页|新分頁|新索引標籤|起始页|起始頁|個人收藏|个人收藏)?$/i;

// The search page of a query in this browser: Edge's own engine is Bing, every other browser's is Google.
export function searchUrl(app, query) {
  const q = encodeURIComponent(String(query).trim());
  return /edge/i.test(String(app)) ? `https://www.bing.com/search?q=${q}` : `https://www.google.com/search?q=${q}`;
}

// The address to open for {url, search}, or {error}. A bare host (pinterest.com) gets https://.
// Only http and https: a local file goes through file, and script or data URLs are refused.
export function webTarget(app, { url, search } = {}) {
  const u = typeof url === "string" ? url.trim() : "";
  const s = typeof search === "string" ? search.trim() : "";
  if (u && s) return { error: "give url or search, not both" };
  if (s) { const url = searchUrl(app, s); return { url, query: s, host: new URL(url).hostname }; }
  if (!u) return null;
  if (/\s/.test(u)) return { error: `"${u}" is not a web address: pass words to look up as search instead` };
  const full = /^[a-z][\w+.-]*:\/\//i.test(u) || /^(javascript|data|vbscript|about|mailto|file|blob):/i.test(u) ? u : `https://${u}`;
  let parsed;
  try { parsed = new URL(full); } catch { return { error: `"${u}" is not a web address` }; }
  if (!["http:", "https:"].includes(parsed.protocol)) return { error: `only http and https addresses open in a browser (got ${parsed.protocol})` };
  if (!parsed.hostname.includes(".") && parsed.hostname !== "localhost") return { error: `"${u}" is not a web address: pass words to look up as search instead` };
  return { url: parsed.href, host: parsed.hostname };
}

// The names a page of this host is known by: pinterest for www.pinterest.com.
const LABELS = (host) => String(host ?? "").toLowerCase().split(".").filter((l, i, all) => l !== "www" && i < all.length - 1 && l.length > 2);

// Windows: the main window titles of a browser's processes (the image name: Edge is msedge).
export const winImage = (app) => {
  const a = String(app).toLowerCase().replace(/\.exe$/, "");
  if (/edge/.test(a)) return "msedge";
  if (/chrome|谷歌/.test(a)) return "chrome";
  if (/firefox|火狐/.test(a)) return "firefox";
  return a.split(/[\\/]/).pop().replace(/\s+/g, "");
};
export function winTitles(app, run = execFile) {
  // A Chinese system writes PowerShell output in its OEM code page (936): ask for UTF-8, or Chinese titles arrive garbled.
  const ps = `[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-Process -Name '${winImage(app).replaceAll("'", "''")}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle } | ForEach-Object { $_.MainWindowTitle }`;
  return new Promise((ok) => run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { timeout: 8000, windowsHide: true },
    (e, out) => ok(e ? [] : String(out).split(/\r?\n/).map((t) => t.trim()).filter(Boolean))));
}

// The titles of the browser's windows (macOS: every titled window; Windows: each process's main window).
export async function browserTitles(app, os = platform.name) {
  if (os === "win32") return winTitles(app);
  return (await appWindows(app)).map((w) => w.title);
}

// The page title that shows the address was opened, or null: a title that is not a blank tab and
// shows more often than before (the same page may already be open in another tab). A search page
// must also hold the query; a site's page must name the site, unless the address bar (bar, read
// on macOS) shows its host. When that bar shows the address itself (the host, and the query of a
// search), a matching title counts even if it was there before: opening a search that a window
// already shows adds a tab of the same title, so no title is new.
const SUFFIX = /\s*[-–—]\s*(google chrome|safari|microsoft.? edge|mozilla firefox|brave)\s*$/i;
export function landedTitle(before, after, { query, host, bar, moved = false } = {}) {
  const count = (list, t) => list.filter((x) => x === t).length;
  const squash = (s) => s.toLowerCase().replace(/[\s\p{P}]+/gu, "");
  // A results page is titled with the query (Google: "Pinterest - Google 搜索", Bing: "Pinterest - 搜索");
  // one the title cannot spell (an unusual query) still names the engine.
  const b = String(bar ?? "").toLowerCase();
  const barHost = !!host && b.includes(host.replace(/^www\./, ""));
  const barShows = barHost && (!query || squash(decodeURIComponent(b.replace(/\+/g, " "))).includes(squash(query)));
  // A title that names what was opened: the query of a search, the site's name of a url.
  const names = (t) => (query ? squash(t).includes(squash(query)) : LABELS(host).some((l) => squash(t).includes(l)));
  const site = (t) => !host || query || LABELS(host).some((l) => squash(t).includes(l)) || barHost;
  const shows = (t) => (!query || squash(t).includes(squash(query)) || /google|bing|搜索|搜尋|search/i.test(t.replace(SUFFIX, ""))) && site(t);
  // A tab still loading is titled with its address (google.com/search?q=Pinterest): not a page yet.
  const loading = (t) => /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(:\d+)?([/?#]\S*)?$/i.test(t.replace(SUFFIX, "").trim());
  return after.find((t) => !BLANK.test(t.replace(SUFFIX, "").trim()) && !loading(t) && shows(t) && (((barShows || moved) && names(t)) || count(after, t) > count(before, t))) ?? null;
}

// Whether a poll caught the browser opening a page: a title that was not there before and is a tab still
// loading (titled with its address), a blank new tab, or one naming what was opened. Windows has no address
// bar to read, and a second tab of a search a window already shows ends with the same title: the loading
// title in between is the only sign the page came up again.
export function movedTitles(before, after, { query, host } = {}) {
  const squash = (s) => s.toLowerCase().replace(/[\s\p{P}]+/gu, "");
  const seen = new Set(before);
  return after.some((t) => {
    if (seen.has(t)) return false;
    const bare = t.replace(SUFFIX, "").trim();
    return BLANK.test(bare) || /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(:\d+)?([/?#]\S*)?$/i.test(bare) ||
      (query ? squash(t).includes(squash(query)) : LABELS(host).some((l) => squash(t).includes(l)));
  });
}

const STAYS_MS = 1000;
const newTitle = (before, after) => after.find((t) => { const bare = t.replace(SUFFIX, "").trim(); return bare && !before.includes(t) && !BLANK.test(bare) && !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+(:\d+)?([/?#]\S*)?$/i.test(bare); }) ?? null;

// Waits until the browser shows the page: {title} once it does, {title: null, titles} after timeoutMs.
export async function awaitPage(app, before, { query, host, bar = async () => null, timeoutMs = 15000, every = 200, titles = browserTitles, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const end = now() + timeoutMs;
  let after = [];
  let moved = false, fresh = null, since = 0;
  for (;;) {
    after = await titles(app);
    moved ||= movedTitles(before, after, { query, host });
    const title = landedTitle(before, after, { query, host, moved, bar: host ? await bar(app).catch(() => null) : null });
    if (title) return { title };
    // A page need not be named after its address (neal.fun shows "The Deep Sea"), and an address may lead to another site: a name that is
    // new since the page was asked for, and stays, is that page. Waiting for the address's own name took the whole 15 s, then said it failed.
    const own = query ? null : newTitle(before, after);
    if (own !== fresh) { fresh = own; since = now(); }
    if (own && now() - since >= STAYS_MS) return { title: own };
    if (now() >= end) return { title: null, titles: after };
    await sleep(every);
  }
}

const label = (u) => { try { return new URL(u).host.replace(/^www\./, "").split(".").slice(0, -1); } catch { return []; } };
/** The same site, whatever its country or language: m.youtube.com for youtube.com, amazon.fr for amazon.com. */
export const related = (a, b) => { const x = label(a), y = label(b); return x.some((w) => w.length > 1 && y.includes(w)); };

/** A search that leads straight to an article: "volcanoes" ends on "Volcano - Wikipedia", and the second time that page is there already. */
export const sentOn = (query, title) => String(query ?? "").toLowerCase().match(/[\p{L}\d]{4,}/gu)?.some((w) => String(title ?? "").toLowerCase().split(/[^\p{L}\d]+/u).some((t) => t.length > 3 && (t.startsWith(w.slice(0, Math.max(4, w.length - 3)))))) ?? false;

// The page as the browser itself has it (the helper's page op: address, name, loaded), asked for every 50 ms: far cheaper than reading the
// window, so the task goes on as soon as the page is there. Null after timeoutMs, or when nothing can be read. {file: true} when the page
// from before simply stays, loaded, for three seconds: an address that gives a file (…/export/pdf) shows no page (26 Dec 2026: 12 s of waiting).
const NO_PAGE_MS = 3000, FILE = /(?:[/?&=.])(?:export|download|dl)(?:[/?&=]|$)|\.(?:pdf|zip|dmg|pkg|csv|xlsx?|docx?|pptx?|key|numbers|pages|mp[34]|mov|wav|png|jpe?g|epub|ics)(?:[?#]|$)/i; // a slow page also leaves the old one standing for a while
export async function awaitLoaded(app, was, target, { page, signal = null, timeoutMs = 9000, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const t0 = now(), same = (u) => u.replace(/\/$/, "") === target.url.replace(/\/$/, ""), host = (u) => { try { return new URL(u).host; } catch { return ""; } }, at = (u) => host(u) === host(target.url);
  let since = null, still = null;
  while (now() - t0 < timeoutMs && !signal?.aborted) {
    const p = await page(app).catch(() => null), url = p?.url ?? "";
    const fresh = /^(?:https?|file):/.test(url) && (url !== was || (same(url) && now() - t0 > 700) || (!at(url) && related(url, target.url) && now() - t0 > 2500) || (at(url) && sentOn(target.query, p.title) && now() - t0 > 1500)); // or sent on to where it was: amazon.com to amazon.fr
    if (was && url === was && p.loaded && FILE.test(target.url)) { still ??= now(); if (now() - still > NO_PAGE_MS) return { file: true }; } else still = null;
    if (!fresh || !p.title) since = null;
    else {
      since ??= now();
      if (p.loaded || now() - since > 600) return { title: p.title }; // a page whose advertisements still load can be used already
    }
    await sleep(50);
  }
  return null;
}


// A Safari that has been open for days can stop taking addresses from other apps: nothing happened, and it was found out after 24 s.
// So an address that changed nothing within a second is typed by hand, in a new tab, and that browser is typed to at once for a while.
const deaf = new Map(), DEAF_MS = 15 * 60_000, now = () => Date.now();
async function stood(page, app, was, target) {
  if (was.replace(/\/$/, "") === target.url.replace(/\/$/, "")) return false;
  for (const end = now() + 1000; now() < end; await new Promise((r) => setTimeout(r, 60))) {
    const p = await page(app).catch(() => null);
    if ((p?.url ?? "") !== was) return false;
  }
  return true;
}
export async function typeAddress(x, app, url, { newTab = true } = {}) {
  const show = !hands.apart; // while the user works somewhere else, the browser stays behind
  if (!newTab && show && await searchInside(x, app, url)) return; // a second search on a site: in its own bar, as a person does it
  if (await x.go?.(app, url, { newTab, show })) return;
  if (typeof x.go === "function") { // the page was in the middle of something, and its address field gone for a moment
    for (const ms of [200, 500, 900]) {
      await new Promise((r) => setTimeout(r, ms));
      if (await x.go(app, url, { newTab, show }) || (!newTab && await x.go(app, url, { newTab: true, show }))) return;
    }
    return; // never letter by letter: a slow browser mixes its own suggestions in ("en.wikipedia.orgikipedia.org"). Whoever waits for the page says it is not there
  }
  await x.key(app, newTab ? "cmd+t" : "cmd+l");
  await x.type(app, url);
  await x.key(app, "forwarddelete"); // what the browser added from its history
  await x.key(app, "return");
}

// Opens target ({url, query, host} from webTarget) in the browser app and waits for its page.
// x: the executor (its ax reads the address bar on macOS), or null.
// The tool's answer: "ok: …" only when a window shows the page, else "error: …" saying what the browser shows.
export async function openWeb(app, target, { open = platform.openApp, os = platform.name, titles = browserTitles, x = null, timeoutMs, signal = null, background = backgroundTab } = {}) {
  const bg = await background(app, target.url).catch(() => null);
  if (bg) return `ok: ${app} opened ${target.query ? `the search for "${target.query}"` : target.url} (${target.url}) in a background tab (no focus taken); the page is "${bg.title}"`;
  const quick = os === "darwin" && typeof x?.page === "function" ? (a) => x.page(a) : null;
  const there = quick ? await openAgain(x, app, target.url).catch(() => null) : null;
  if (there) return `ok: ${target.query ? `the search for "${target.query}"` : target.url} was open already: its tab is in front again in ${app}, with the page "${there}"`;
  // An empty tab in front stays where it is: reading and closing Safari's start page took 2.5 s of every opening.
  const was = quick ? (await quick(app).catch(() => null))?.url ?? "" : "";
  const names = titles(app, os).catch(() => []), before = quick ? null : await names; // only the slower way needs them
  const tab = quick && typeof x.go === "function" ? await tabFor(x, app, target.url) : "new"; // a second search on a site stays in its tab
  const typed = quick && typeof x.go === "function" && (was || (await names).length) ? () => typeAddress(x, app, target.url, { newTab: tab === "new" }) : null;
  if (typed && tab === "same") await typed();
  else if (typed && now() - (deaf.get(app) ?? 0) < DEAF_MS) await typed();
  else {
    await open(os === "win32" ? winImage(app) : app, { url: target.url });
    if (typed && await stood(quick, app, was, target)) { deaf.set(app, now()); await typed(); }
  }
  const bar = async (a) => (os === "darwin" && x?.ax ? barValue(await x.ax(a)) : null);
  const page = (quick && await awaitLoaded(app, was, target, { page: quick, signal, ...(timeoutMs && { timeoutMs }) })) || await awaitPage(app, before ?? await names, { query: target.query, host: target.host, bar, timeoutMs: timeoutMs ?? (quick ? 2500 : undefined), titles: (a) => titles(a, os) });
  const what = target.query ? `the search for "${target.query}"` : target.url;
  if (page.file) return `error: ${target.url} opened no page in ${app}: the one from before is still there. An address that gives a file only downloads it: look for it in the Downloads folder. If it was meant to be a page, the address is wrong.`;
  if (page.title) return `ok: ${app} opened ${what} (${target.url}); its window now shows the page "${page.title}"`;
  const shown = page.titles?.length ? page.titles.map((t) => `"${t}"`).join(", ") : "no titled window";
  return `error: ${app} was asked to open ${target.url}, but no page for it appeared (its windows show ${shown}). ` +
    "Do not say it is open: check the app name and the address, then try once more or say what went wrong.";
}
