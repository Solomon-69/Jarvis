// Brings an app up while the sentence goes on. It is open once it is in front; its window is not read (Chess took 8 s for that).
import { homedir } from "node:os";
import { join } from "node:path";
import { frontApp } from "../../executor/pen.js";
import { hands, openBehind } from "../../hands.js";
import { whichBrowser } from "../browser.js";
import { exec } from "../native-tools/sh.js";
import { tidyOf } from "../tidy.js";

const UP_MS = 6000, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const bare = (s) => String(s ?? "").toLowerCase().replace(/\.app$/, "").replace(/[^\p{L}\p{N}]/gu, "");

export async function runShowApp({ app, behind = false } = {}, { rt, front = frontApp, open = openChecked, busy = hands } = {}) {
  const name = app === "browser" ? (await whichBrowser("open_app")).app : String(app ?? ""), x = rt?.engine?.x;
  if (!name) return { text: "error: app is required" };
  if (behind) busy = { apart: true }; // launched already, and nothing taken from the front
  try {
    const before = await front().catch(() => null), is = (f) => bare(f?.name) === bare(name) || String(f?.bundle ?? "").toLowerCase() === name.toLowerCase();
    if (is(before) && behind) return { app: name, text: `ok: ${name} is open` };
    if (is(before) && await x?.raise?.(name).catch(() => false)) return { app: name, text: `ok: ${name} is open` };
    await open(name, { front: !busy.apart });
    if (!busy.apart) tidyOf(rt).opened(name); else hands.unseen?.worked({ app: name });
    if (busy.apart) return { app: name, text: `ok: ${name} is open behind what you are doing` };
    let now = null;
    for (const end = Date.now() + UP_MS; Date.now() < end; await wait(50)) { now = await front().catch(() => null); if (is(now) || (now?.bundle && now.bundle !== before?.bundle)) return { app: name, text: `ok: ${name} is open` }; }
    return { text: `error: ${name} was opened, but it did not come to the front` };
  } catch (e) { return { text: `error: ${e.message}` }; }
}

// tools.js reads the list of tools this file is in, so it is asked for only when it is needed.
const openChecked = async (...a) => (await import("../tools.js")).openApp(...a);

/** A folder of the user in Finder, or a place on the map of Maps. */
export async function runShowPlace({ folder, map } = {}, { rt } = {}) {
  const target = folder === "Applications" ? "/Applications" : folder ? join(homedir(), folder) : `maps://?q=${encodeURIComponent(String(map ?? ""))}`;
  try { await exec("/usr/bin/open", openBehind([target]), { timeout: 6000 }); tidyOf(rt).opened(folder ? "Finder" : "Maps"); return { app: folder ? "Finder" : "Maps", text: folder ? `ok: the ${folder} folder is open` : `ok: Maps shows ${map}` }; } catch (e) { return { text: `error: ${e.message}` }; }
}
