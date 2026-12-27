// An address that Jarvis opened a moment ago is not opened a second time: its tab comes to the front. "Google Maps at the Galata Bridge" stood in two
// tabs because Jarvis read something else in between and then wanted to end on the map (speak-more, 27 Dec 2026). Only a tab of Jarvis's own, of this
// conversation, in the window in front, and only while its name still says what the address is about; otherwise a new tab, as before.
import { readLine } from "../fast/slim.js";
import { heardText } from "../rules/index.js";

const FRESH = /\b(?:again|reload|refresh|twice|another|new tab|separate|fresh)\b/i, COMES_MS = 900, LOOK_MS = 60;
const plain = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const decoded = (u) => { try { return decodeURIComponent(String(u).replace(/\+/g, " ")); } catch { return String(u); } };
/** One and the same address, however it is written. */
export const samePage = (a, b) => { const k = (u) => plain(decoded(u)).replace(/^https?:\/\/(?:www\.)?/, "").replace(/#.*$/, "").replace(/\/$/, ""); return !!a && k(a) === k(b); };
/** The words an address is about: what it searches for, else the last part of its path. */
export function about(url) {
  try {
    const u = new URL(url), text = u.searchParams.get("q") ?? u.searchParams.get("query") ?? decoded(u.pathname).split("/").filter(Boolean).at(-1) ?? "";
    return plain(decoded(text)).match(/[\p{L}\p{N}]{4,}/gu) ?? [];
  } catch { return []; }
}
const names = (title, url) => { const t = plain(title), w = about(url); return w.length > 0 && w.filter((x) => t.includes(x)).length * 2 > w.length; };

/** Brings the tab with this address to the front: its title, or null when a new one is needed. */
export async function openAgain(x, app, url, { words = heardText(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  if (FRESH.test(words) || typeof x?.opened?.again !== "function" || typeof x.ax !== "function") return null;
  const tab = await x.opened.again(app, (m) => samePage(m.url, url)).catch(() => null);
  if (!tab || !names(tab.title, url)) return null;
  if (tab.active) return tab.title;
  const hits = String(await x.ax(app)).split("\n").map(readLine).filter((e) => e && /tab|radio/.test(e.role) && [e.name, e.value].includes(tab.title));
  if (hits.length !== 1) return null;
  await x.click(app, hits[0].n);
  for (const end = Date.now() + COMES_MS; Date.now() < end; await sleep(LOOK_MS)) if ((await x.page(app).catch(() => null))?.title === tab.title) return tab.title;
  return null;
}
