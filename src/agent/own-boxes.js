// The questions of macOS that Jarvis brought up itself, answered at once and at any time: "“Jarvis” is requesting to bypass the system private
// window picker", "“Jarvis” wants access to control “Notes”". A task looks at pop-ups only after its own steps, so one that came between two
// tasks, or behind another window, stayed until the person pressed it (26 Dec 2026: 46 minutes). The look costs a few milliseconds: only the
// programs of macOS that ask such things are read, and only while one of them has a window. The rule is ownYes (rules/boxes.js).
import { isBusy, isWorkingIn } from "../rules/working.js";
import { ownYes } from "../rules/boxes.js";
import { decide, pressed } from "./popups.js";
import { logPopup } from "./popup-log.js";

const EVERY_MS = 1000, TRIES = 3, REST_MS = 60_000;

/** Looks once; answers what was pressed. `tried` keeps count of the boxes that did not go away. */
export async function answerOwn(x, tried = new Map(), { log = logPopup, now = Date.now } = {}) {
  const did = [];
  for (const p of await x.popups(undefined, { system: true })) {
    // Within a minute of a task a harmless notice it left behind is closed too.
    const own = ownYes(p, isWorkingIn), d = own ? { how: "auto", ...own } : isBusy() ? decide(p) : { how: "leave" };
    if (d.how !== "auto") continue;
    const t = tried.get(p.id);
    if (t && t.n >= TRIES && now() - t.at < REST_MS) continue;
    const how = await x.popupPress(p.app, p, d.button).then(pressed, (e) => e.message);
    if (how === "closed") tried.delete(p.id); else tried.set(p.id, { n: t && t.n < TRIES ? t.n + 1 : 1, at: now() });
    log(p, { ...d, result: how });
    did.push({ text: p.text, button: d.button, how });
  }
  return did;
}

/** Keeps looking until the answer is called. A hidden test copy does not: its boxes would be answered by the app that is installed. */
export function watchOwnBoxes(x, { every = EVERY_MS, log = () => {}, env = process.env } = {}) {
  if (typeof x?.popups !== "function" || typeof x.popupPress !== "function" || env.JARVIS_TEST_COPY === "1") return () => {};
  const tried = new Map();
  let timer, isOver = false;
  const look = async () => {
    try { for (const d of await answerOwn(x, tried)) log(`pop-up “${d.text.slice(0, 90)}”: pressed “${d.button}”, ${d.how}`); } catch (e) { log(`pop-ups: ${e.message}`); }
    if (!isOver) (timer = setTimeout(look, every)).unref?.();
  };
  (timer = setTimeout(look, every)).unref?.();
  return () => { isOver = true; clearTimeout(timer); };
}
