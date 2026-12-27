// {draw: [...]}: lines with the real mouse on a drawing canvas (executor/pen.js). Several of them in one plan share what was found once.
import { canvasOf, fitLines } from "./canvas.js";
import { smoothLines } from "./smooth.js";

const DREW_NOTHING = (app, n) => `posted ${n} stroke segment(s) with the real mouse, but nothing changed in ${app}'s window: no drawing tool was active. Choose the pen first and check it on a screenshot; when the drawing or markup button is not in the toolbar, the window is too narrow for it: open the toolbar's overflow pop-up at its right end, or use the app's menu bar`;

/** `once`: kept for one plan. The canvas is looked for before its first lines only: later the drawing itself is in the way, and what is
 * left empty beside it was taken for the canvas (a mountain drawn first, 27 Dec 2026). */
export async function drawLines(x, app, lines, { signal, once = {} } = {}) {
  if (!x.drawFront) throw new Error("drawing is not available in this Jarvis service; nothing was drawn");
  const [canvas, before] = await Promise.all([once.canvas !== undefined && once.app === app ? once.canvas : canvasOf(x, app), x.hash?.(app).catch(() => null)]);
  Object.assign(once, { app, canvas });
  const fit = fitLines(lines, canvas); // a figure past the canvas edge moves inside (canvas.js)
  const r = await x.drawFront(app, smoothLines(fit.lines), signal); // round curves (smooth.js)
  const n = typeof r === "number" ? r : r.segments;
  // Strokes with no drawing tool active (the pen not chosen, or its button hidden) change nothing.
  if (before != null && n > 0 && (await x.hash(app).catch(() => null)) === before) throw new Error(DREW_NOTHING(app, n));
  return `drew ${n} segment(s) with the real mouse${r.where ? ` (${r.where})` : ""}; ${app} was in front while drawing${fit.note ? `; ${fit.note}` : ""}`;
}
