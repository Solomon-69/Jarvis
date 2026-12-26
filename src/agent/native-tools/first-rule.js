// first_rule: the first step of a rule the user set ("every time I go on Wikipedia, first go to Contents"), done by Jarvis itself as soon
// as the page or app is there. Only a plain press of something by its name, or an address; anything else is an error and goes to the agent.
import { whichBrowser } from "../browser.js";
import { openWeb, typeAddress, webTarget } from "../weblink.js";
import { controls } from "./press-named.js";
import { learnPlace, placeOfRule } from "../rule-places.js";

const PRESS = /^(?:(?:always|first)\s+)*(?:go|jump|switch|head|move|get|navigate|take me|bring me)(?: straight| directly)?(?: (?:to|into|onto|on))+\s+(.+)$|^(?:click|press|tap|open|show|select|choose|visit)(?: me)?(?: up| on)?\s+(.+)$/i;
const TAIL = /\s+(?:section|page|tab|link|button|category|menu|part|view|area|folder)$/i;
const FAST = 120, LOAD_MS = 6000, MOVED_MS = 2500, AGAIN_MS = 1500, MENU_MS = 900;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sameUrl = (a, b) => !!a && a.replace(/[#?].*$|\/$/g, "") === b.replace(/[#?].*$|\/$/g, "");
const plain = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** "go to the Contents page" -> "contents"; null when it is more than one press. */
export function pressName(act) {
  const t = String(act).trim(), m = PRESS.exec(t), name = m && (m[1] ?? m[2]).replace(/^(?:the|my)\s+/i, "").replace(TAIL, "").replace(/["“”]/g, "").trim();
  return !name || name.split(" ").length > 6 || /\b(?:and|then|for|with|new)\b/i.test(name) ? null : name;
}

/** The control meant by the name: called exactly so, else the shortest name that begins with it. The first of several alike (a page has them twice, top and bottom). */
export function pickRule(ax, name) {
  const want = plain(name), all = controls(ax).filter((c) => !c.disabled && c.role !== "menu item").map((c) => ({ ...c, said: c.names.map(plain) }));
  const one = (t) => t.replace(/(\p{L}{3,})s\b/gu, "$1"); // "click download" was the start of "downloads"
  const exact = all.find((c) => c.said.includes(want)) ?? all.find((c) => c.said.some((n) => one(n) === one(want)));
  return exact ?? all.filter((c) => c.said.some((n) => n.startsWith(`${want} `) && n.length < want.length + 24)).sort((a, b) => a.said[0].length - b.said[0].length)[0] ?? null;
}

/** The button that unfolds a site's own menu. */
export const pickMenu = (ax) => controls(ax).find((c) => !c.disabled && !/^(?:link|menu item)$/.test(c.role) && c.names.some((n) => /^(?:main |site |navigation |open |open the )?(?:menu|navigation|main menu)$/i.test(plain(n)))) ?? null;

export async function runFirstRule({ act, place, app, site, kept } = {}, { rt, agent, signal } = {}) {
  const engine = rt?.engine, x = engine?.x, address = /\b(?:https?:\/\/|www\.)[^\s)]+/i.exec(String(act ?? ""))?.[0]?.replace(/[.,;]+$/, "");
  try {
    const where = site ? (await whichBrowser("open_app")).app : app;
    if (address && where) {
      const page = site ? await x?.page?.(where).catch(() => null) : null;
      if (page?.title && x.go) { await typeAddress(x, where, address, { newTab: false }); return { app: where, text: `ok: at ${address.replace(/^https?:\/\//, "")}` }; }
      const said = await openWeb(where, webTarget(where, { url: address }), { x });
      return { app: where, text: /^ok/.test(said) ? `ok: at ${address.replace(/^https?:\/\//, "")}` : said };
    }
    const name = pressName(act);
    if (!name || !where || typeof x?.ax !== "function") return { text: `error: the rule for ${place} is more than one press` };
    const known = kept && site && typeof x.go === "function" ? placeOfRule(place, act) : null;
    if (known) {
      await typeAddress(x, where, known, { newTab: false });
      for (const end = Date.now() + LOAD_MS; Date.now() < end && !signal?.aborted; await wait(FAST)) if (sameUrl((await x.page?.(where).catch(() => null))?.url, known)) return { app: where, text: `ok: at ${name}` };
      learnPlace(place, act, null); // moved, or no connection: looked for as the first time
    }
    let hit = null, ax = "";
    let menu = site ? Date.now() + MENU_MS : Infinity;
    for (const end = Date.now() + LOAD_MS; !hit && Date.now() < end && !signal?.aborted; await wait(FAST)) {
      ax = await x.ax(where).catch(() => "");
      hit = pickRule(ax, name);
      if (hit || Date.now() < menu) continue;
      const fold = pickMenu(ax); // Wikipedia's Contents is folded away behind "Main menu"
      if (fold && (await x.page?.(where).catch(() => null))?.loaded !== false) { menu = Infinity; await engine.plan({ app: where, steps: [{ click: fold.index }] }, { signal, onStep: (s) => agent?.onStep?.(s) }); }
    }
    if (!hit) return { text: `error: nothing called “${name}” came up on ${place}` };
    const was = await x.page?.(where).catch(() => null);
    const press = async (c) => { const r = await engine.plan({ app: where, steps: [{ click: c.index }] }, { signal, onStep: (s) => agent?.onStep?.(s) }); return r?.ok === false ? `error: ${r.failed?.error ?? "the press did not go through"}` : ""; };
    let bad = await press(hit), again = hit.role === "link" ? Date.now() + AGAIN_MS : Infinity;
    if (bad) return { text: bad };
    // Believed only when the page or the window is another one now.
    for (const end = Date.now() + MOVED_MS + AGAIN_MS; Date.now() < end; await wait(FAST)) {
      const now = await x.page?.(where).catch(() => null);
      if (now?.url && was?.url ? now.url !== was.url : (await x.ax(where).catch(() => ax)) !== ax) { if (kept && site && now?.url && now.url !== was?.url) learnPlace(place, act, now.url); return { app: where, text: `ok: at ${name}` }; }
      if (Date.now() < again || signal?.aborted) continue; // a page that was still being built swallowed the press on its link: once more
      again = Infinity;
      const link = pickRule(await x.ax(where).catch(() => ""), name);
      if (link && (bad = await press(link))) return { text: bad };
    }
    return { text: `error: “${name}” was pressed on ${place}, but the screen did not change` };
  } catch (e) { return { text: `error: ${e.message}` }; }
}
