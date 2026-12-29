// A place in Maps before the ways to it: both are to be seen, so the ways are asked for once its card is there.
const STARTS_MS = 3500, SAME_MS = 900, EVERY_MS = 100;
/** The line of the card that shows one place in Maps, or "". */
export const cardOf = (ax) => String(ax).split("\n").find((l) => l.includes("PlaceHeaderView"))?.replace(/^\W*\d*\W*/, "") ?? "";
const WAYS = /WaypointNameText/;

/** Waits until Maps shows the card of the place it was just asked for; `before` is its window from before that. The same place asked for again has the same
 *  card: until 29 Dec 2026 a change was waited for that could not come, 3.5 s each time (Edinburgh Castle, three times on 28 Dec). */
export async function cardThere(look, before, { now = Date.now, pause = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const from = now(), old = cardOf(before), ways = WAYS.test(before);
  for (let t = 0; t < STARTS_MS; t = now() - from) {
    const ax = await look(), card = cardOf(ax);
    if (card && (card !== old || (ways && !WAYS.test(ax)) || now() - from >= SAME_MS)) return true;
    await pause(EVERY_MS);
  }
  return false;
}
