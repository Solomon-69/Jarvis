// A file is open when its window is there. "ok: Numbers opened the table" was said at once while a box stood in the way ("“Rivers Quiz” can't be
// opened right now", about a table of last time): the next step found no table and made a second one (27 Dec 2026).
import { basename } from "node:path";

const MOST = 3500, WITH_BOXES = 9000, EVERY = 150;
const CLOSES = /^(?:ok|okay|close|dismiss|fermer|cerrar|aceptar|schlie(?:ß|ss)en|d'accord|got it|continue|continuer)$/i;
const plain = (s) => String(s ?? "").normalize("NFC").toLowerCase();

/** The box only tells something (one button that closes it) and is not about this file: it can be pressed away. */
export const onlyTells = (box, name) => box.buttons?.length === 1 && CLOSES.test(box.buttons[0]) && !box.password && !plain(`${box.title ?? ""} ${box.text ?? ""}`).includes(plain(name));

/**
 * Waits until the window of `file` is up in `app`, and presses away boxes that only tell about other files.
 * { shown, told: [text], box: text of the box that stands in the way }
 */
export async function fileShown(x, app, file, { now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  if (typeof x?.popups !== "function" || typeof x.op !== "function") return { shown: false, told: [] };
  const name = basename(String(file)).replace(/\.[a-z0-9]{1,8}$/i, ""), told = [], from = now();
  while (now() - from < (told.length ? WITH_BOXES : MOST)) {
    const box = (await x.popups(app).catch(() => [])).filter((p) => p.kind !== "banner").at(-1);
    if (box && !onlyTells(box, name)) return { shown: false, told, box: `${`${box.title ?? ""} ${box.text ?? ""}`.trim().slice(0, 200)} [${(box.buttons ?? []).join(", ")}]` };
    if (box) {
      const how = await x.popupPress(app, box, box.buttons[0]).catch(() => null);
      if (how?.result === "closed") told.push(String(box.text ?? "").trim().slice(0, 120));
    } else if ([(await x.op("window", { app }).catch(() => null))?.title].flat().some((t) => plain(t).includes(plain(name)))) return { shown: true, told };
    await wait(EVERY);
  }
  return { shown: false, told };
}

/** What the result of opening the file says. */
export function shownWords(app, file, { shown, told, box }) {
  const name = basename(String(file)), before = told.length ? ` (closed first: ${told.join("; ")})` : "";
  if (box) return `error: ${app} was given ${name}, but a box stands in the way: ${box}. Answer it, then look whether the file is open; do not open or make it again${before}`;
  return `ok: ${app} ${shown ? "opened" : "is opening"} ${name}${shown ? "" : "; its window was not up yet"}${before}`;
}
