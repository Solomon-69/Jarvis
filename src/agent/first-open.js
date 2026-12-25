// The first opening of an app the person asked for. macOS shows its box once: "“Memo” is an app downloaded from the Internet. Are you sure
// you want to open it?". Asking Jarvis to download an app from GitHub is the yes to it (Solomon 2026-12-25), so from that moment the box is
// answered with Open, whoever does the downloading and even when the task ends first. Only macOS's own box, only for an app named in the
// person's words, and only when it says that Apple's check found nothing. Every other box stays with the rules of popups.js.
import { rulesOf, withRules } from "../rules/index.js";
import { logPopup } from "./popup-log.js";

const ASKED = /\b(?:download|install|reinstall|get|t[ée]l[ée]charg\w*|install\w*|descarg\w*)\b[\s\S]*\bgit ?hub\b|\bgit ?hub\b[\s\S]*\b(?:download|install|reinstall|t[ée]l[ée]charg\w*|descarg\w*)\b/i;
const BOX = /^“?([^”"]+)”? is an app downloaded from the Internet\b[\s\S]*\bnone was detected/i;
const WATCH_MS = 180_000, EVERY_MS = 200;
const nap = (ms) => new Promise((k) => setTimeout(k, ms).unref?.());

/** Is this the box of an app named in `said`? The words of the box count only when macOS itself shows it. */
export function firstOpenBox(p, said) {
  if (p.password || p.kind !== "system" || p.signer !== "apple" || !p.buttons?.includes("Open")) return false;
  const name = BOX.exec(String(p.text).replace(/^["“]+/, "“"))?.[1]?.trim().toLowerCase();
  return !!name && name.length > 1 && ` ${String(said).toLowerCase().replace(/[^\p{L}\d]+/gu, " ")} `.includes(` ${name.replace(/[^\p{L}\d]+/gu, " ").trim()} `);
}

const watching = new Map(); // the words -> the watch, one for each request
/** Begins the watch when `said` asks for an app from GitHub; resolves to true once a box was answered. null: nothing asked. */
export function watchFirstOpen(said, x, { log, ms = WATCH_MS, every = EVERY_MS } = {}) {
  if (!ASKED.test(String(said)) || typeof x?.popups !== "function") return null;
  if (watching.has(said)) return watching.get(said);
  const go = (async () => {
    for (const end = Date.now() + ms; Date.now() < end; await nap(every)) {
      const box = (await x.popups()).find((p) => firstOpenBox(p, said));
      if (!box) continue;
      const r = await withRules(rulesOf([said]), () => x.popupPress(box.app, box, "Open")).catch((e) => ({ result: e.message }));
      logPopup(box, { how: "auto", button: "Open", why: "the person asked for this app from GitHub", result: r?.result });
      if (r?.result === "closed") return true;
    }
    return false;
  })().catch((e) => { log?.(`first opening: ${e.message}`); return false; }).finally(() => watching.delete(said));
  watching.set(said, go);
  return go;
}
