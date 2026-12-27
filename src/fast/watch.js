// Seeing and answering in one go: a pattern that lights up is pressed again in its order, and a signal is answered the moment it comes.
// Nothing is asked between seeing and pressing: Claude needs 1.6 s for a look, a board gives half a second.
import { Eyes } from "./eyes.js"; import { goalOf } from "./games/goal.js"; import { Keeper } from "./games/keeper.js";
const MOST_ROUNDS = 100, PATTERN_MS = 30_000, SIGNAL_MS = 20_000;
/** From one press of a pattern to the next. Many games take no press while the last one still glows, 0.2 s on memozor.com: red, red was pressed
 * 80 ms apart, the second one was not counted, and the game stood at "1/2" (27 Dec 2026, measured from the film). */
const BETWEEN_MS = 300;
const point = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite), area = (a) => Array.isArray(a) && a.length === 4 && a.every(Number.isFinite);
const say = (spots) => spots.map(([x, y]) => `[${x}, ${y}]`).join(" ");

/** {watch: [x, y, width, height]}: what lights up there, in its order. With press: the same spots are pressed at once; with times: round after round, until nothing lights up any more.
 * With until ("row 8", "level 8", "score 15"): until the page says that this is reached; a lost game is an error. `begin`: starts the game once the watching is ready;
 * `lightMs`: the first light has to come so soon, else the error is `dark`: nothing was pressed yet, and the game can be started again. */
export async function watch(x, app, step, { signal, on, begin = null, lightMs = 0 }) {
  if (typeof x.watch !== "function") throw new Error("watch is not available here: observe again and again");
  if (!area(step.watch)) throw new Error("watch needs an area of the last picture, for example {watch: [200, 150, 400, 400], press: true}");
  const goal = step.press ? goalOf(step.until) : null, more = goal || step.until !== undefined ? MOST_ROUNDS : 1;
  const rounds = step.press ? Math.min(Math.max(1, Number(step.times) || more), MOST_ROUNDS) : 1, eyes = new Eyes(x, app, signal), keeping = step.press && rounds > 1 && typeof x.ax === "function";
  let keeper = keeping ? new Keeper(x, app, goal) : null; // looks beside the watching that the game is still there
  const [left, top, width, height] = step.watch, inside = ([a, b]) => a >= left - 8 && b >= top - 8 && a <= left + width + 8 && b <= top + height + 8;
  await keeper?.begin().catch((e) => { if (goal) throw e; keeper = null; }); await begin?.();
  let last = [], pressed = 0, at = 0;
  for (let n = 1; n <= rounds; n++) {
    const so = n > 1 ? `${n - 1} rounds answered, the last one ${last.length} long` : "", before = so && `${so}; then `;
    const look = eyes.look({ area: step.watch, waitMs: PATTERN_MS, ...(n === 1 && lightMs && { firstMs: lightMs }), ...(n > 1 && { after: true, own: last.slice(-3).map(([a, b]) => [a, b]) }) }, so);
    const { r, over } = keeper && n > 1 ? await keeper.beside(look, last.length) : { r: await (keeper ? keeper.during(look) : look) };
    if (over) { if (over === "lost") throw keeper.lost(last.length); return keeper.met(last.length); }
    if (((keeper && goal) || lightMs) && !r.spots?.length) throw Object.assign(new Error(`${before}${r.other ? "the picture there became another one" : `nothing lit up within ${Math.round(r.ms / 1000)} s`}; ${keeper?.shows() ?? "the page is still there"}: look at it`), { dark: n === 1 });
    if (r.other) return `${before}the picture there became another one: look at it`;
    if (!r.spots?.length) return `${before}nothing lit up within ${Math.round(r.ms / 1000)} s`;
    last = r.spots;
    if (n === 1 && keeper && !begin && last.length > 2 && last.every(([a, b]) => Math.hypot(a - last[0][0], b - last[0][1]) < 8) && keeper.waits()) throw new Error(`only one thing pulses there, and ${keeper.waits()}: start the game first`);
    if (step.press && !last.every(inside)) throw new Error(`${before}something lit up outside the board: nothing was pressed there`);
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
