// Seeing and answering in one go: a pattern that lights up is pressed again in its order, and a signal is answered the moment it comes.
// Nothing is asked between seeing and pressing: Claude needs 1.6 s for a look, a board gives half a second.
import { Eyes } from "./eyes.js";
const MOST_ROUNDS = 100, PATTERN_MS = 30_000, SIGNAL_MS = 20_000;
/** From one press of a pattern to the next. Many games take no press while the last one still glows, 0.2 s on memozor.com: red, red was pressed
 * 80 ms apart, the second one was not counted, and the game stood at "1/2" (27 Dec 2026, measured from the film). */
const BETWEEN_MS = 300;
const point = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite), area = (a) => Array.isArray(a) && a.length === 4 && a.every(Number.isFinite);
const say = (spots) => spots.map(([x, y]) => `[${x}, ${y}]`).join(" ");

/** {watch: [x, y, width, height]}: what lights up there, in its order. With press: the same spots are pressed at once; with times: round after round, until nothing lights up any more. */
export async function watch(x, app, step, { signal, on }) {
  if (typeof x.watch !== "function") throw new Error("watch is not available here: observe again and again");
  if (!area(step.watch)) throw new Error("watch needs an area of the last picture, for example {watch: [200, 150, 400, 400], press: true}");
  const rounds = step.press ? Math.min(Math.max(1, Number(step.times) || 1), MOST_ROUNDS) : 1, eyes = new Eyes(x, app, signal);
  let last = [], pressed = 0, at = 0;
  for (let n = 1; n <= rounds; n++) {
    const so = n > 1 ? `${n - 1} rounds answered, the last one ${last.length} long` : "", before = so && `${so}; then `;
    const r = await eyes.look({ area: step.watch, waitMs: PATTERN_MS, ...(n > 1 && { after: true, own: last.slice(-3).map(([a, b]) => [a, b]) }) }, so);
    if (r.other) return `${before}the picture there became another one: look at it`;
    if (!r.spots?.length) return `${before}nothing lit up within ${Math.round(r.ms / 1000)} s`;
    last = r.spots;
    if (!step.press) return `lit up, in this order: ${say(last)}`;
    for (const [k, [px, py]] of last.entries()) {
      if (k) await new Promise((r) => setTimeout(r, Math.max(0, at + BETWEEN_MS - Date.now())));
      at = Date.now();
      await eyes.press([px, py], on, null, so); pressed++;
    }
  }
  return `${rounds === 1 ? "" : `${rounds} rounds, ${pressed} presses; the last one: `}lit up and pressed in this order: ${say(last)}`;
}

/** {when: [x, y]}: waits until that place looks different, and presses it at that moment (or `press`, another place or name). */
export async function when(x, app, step, { signal, target, on }) {
  if (typeof x.watch !== "function") throw new Error("when is not available here: wait and look again");
  if (!point(step.when)) throw new Error("when needs a point of the last picture, for example {when: [640, 400]}");
  const eyes = new Eyes(x, app, signal), other = step.press !== undefined && step.press !== true;
  const at = !other ? step.when : point(step.press) ? step.press : await target(step.press); // looked up before, so that nothing is lost at the signal
  const r = await eyes.look({ target: step.when, waitMs: Math.min(Number(step.seconds) * 1000 || SIGNAL_MS, 60_000) });
  if (!r.came) throw new Error(`that place looked the same for ${Math.round(r.ms / 1000)} s: nothing was pressed`);
  await eyes.press(at, on, step.press, "", true); // at a signal every moment counts
  return `it changed after ${(r.ms / 1000).toFixed(1)} s and was pressed at once`;
}
