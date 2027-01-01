// A drag once more with the real mouse, when the one sent to the app alone did nothing. The line between two halves of a window (Chrome's split view,
// 1 January 2027) never took the first and moved at once with the second. Only when the strip the drag went along looks exactly as before, so nothing is
// dragged twice; the helper's pen does it (native Pen.swift): only on the app's own window, and it lets go when the person takes the mouse.
import { decodePng } from "./native/png.js";
import { hitAt } from "./canvas-click.js";

const WIDE = 320, MOVED = 1.2, BAND = 24, SETTLE_MS = 260, POINTS = 20;
const GOODS = /^AX(Row|Cell|Outline|Table|List|Image|TextArea|TextField)$/; // files, messages, text: a drag that showed nothing may still have copied something

/** The window as a small picture, or null. Does not change what coordinates are measured on. */
export async function look(x, app) {
  try {
    const r = await x.op("frame", { app, max_width: WIDE }, 3000), w = await x.op("window", { app }, 3000);
    return r?.png ? { ...decodePng(Buffer.from(r.png, "base64")), place: [w.windowId, w.x, w.y, w.width, w.height].join() } : null; // a window that was moved looks the same inside
  } catch { return null; }
}

/** Whether the strip from `from` to `to` (parts of the window, 0 to 1) differs: a film elsewhere in the window says nothing about the drag. Not known counts as changed. */
export function changed(a, b, from, to) {
  if (!a || !b || a.place !== b.place || a.width !== b.width || a.height !== b.height) return true;
  const c = a.data.length / (a.width * a.height), cut = (v, n) => Math.min(n - 1, Math.max(0, Math.round(v)));
  const span = (k, n, pad) => [cut(Math.min(from[k], to[k]) * n - pad, n), cut(Math.max(from[k], to[k]) * n + pad, n)];
  const [x0, x1] = span(0, a.width, BAND / 4), [y0, y1] = span(1, a.height, BAND);
  let sum = 0, n = 0;
  for (let y = y0; y <= y1; y++) for (let px = x0; px <= x1; px++) for (let k = 0; k < 3; k++) { const i = (y * a.width + px) * c + k; sum += Math.abs(a.data[i] - b.data[i]); n++; }
  return sum / n > MOVED;
}

const isGoods = (roles = []) => { const page = roles.indexOf("AXWebArea"); return (page < 0 ? roles : roles.slice(0, page)).some((r) => GOODS.test(r)); };

/** `before`: look() from just before the drag; `from`, `to`: pixels of the last screenshot. Returns whether the real mouse dragged too. */
export async function dragAgain(x, app, from, to, before, { hit = hitAt, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)) } = {}) {
  const size = x.lastSize(app), w = x.windows?.get(app);
  if (!before || !size || !w) return false;
  const part = (p) => [p[0] / size.width, p[1] / size.height];
  await wait(SETTLE_MS);
  if (changed(before, await look(x, app), part(from), part(to))) return false;
  const screen = (p) => { const [a, b] = part(p); return [w.x + a * w.width, w.y + b * w.height]; }, a = screen(from), b = screen(to);
  const at = await hit(app, a).catch(() => null);
  if (!at || isGoods(at.roles)) return false;
  const line = Array.from({ length: POINTS + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / POINTS, a[1] + (b[1] - a[1]) * i / POINTS]);
  const r = await x.client.call("draw", { app, lines: [line] }, { timeoutMs: 8000 });
  return !r.stopped;
}
