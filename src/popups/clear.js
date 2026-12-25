// Clears the pop-ups of the page a browser shows (page.js finds them): one after another, until the page is free. Runs by itself after Jarvis
// opens a page, and before an agent reads or uses one, so a cookie question is never what a task stops at.
import { logPopup } from "../agent/popup-log.js";
import { pageRead, wayOut } from "./page.js";

const ROUNDS = 6, EVERY_MS = 350;
const HOW = { refuse: "refused", save: "saved with everything off", options: "", close: "closed" };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Clears what is open now. `x`: the executor (ax, click). `quietMs`: how long to go on looking for one that comes late.
 * Returns { done: ["cookies …: refused"], stuck: what is still open, or null, read: whether the page could be read }.
 */
export async function clearPopups(x, app, { quietMs = 0, only = "", press = (index) => x.click(app, index), sleep = wait, now = Date.now, signal, log = () => {} } = {}) {
  const done = [], tried = [], end = now() + quietMs;
  let stuck = null, read = false, rounds = 0;
  while (!signal?.aborted) {
    const tree = await x.ax(app), way = wayOut(tree, { tried, only });
    read ||= pageRead(tree);
    stuck = way?.stuck ? way.about : null;
    if (way && !way.stuck && rounds < ROUNDS) {
      rounds++;
      tried.push(way.label);
      try { await press(way.index); } catch (e) { log(`popups: ${way.label}: ${e.message}`); }
      log(`popups: ${app}: "${way.about}" ${way.how} with "${way.label}"`);
      logPopup({ app, title: way.about, kind: "page" }, { how: "auto", button: way.label, why: "a pop-up of the page", result: HOW[way.how] || "its options opened" });
      if (HOW[way.how]) done.push(`${way.about}: ${HOW[way.how]}`);
      await sleep(EVERY_MS); // the page takes it away, or shows its next part
      continue;
    }
    if (rounds >= ROUNDS || now() >= end) break;
    await sleep(EVERY_MS);
  }
  return { done, stuck, read };
}
