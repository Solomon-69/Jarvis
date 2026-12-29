// Along the road of a round. A press of the arrow goes about ten metres and takes 0.4 s, and presses in between are lost; a click on the road far ahead
// goes some eighty metres in 0.8 s (both measured, 29 Dec 2026: "drive 30 moves" cost 18 of the round's 170 seconds). So long ways are clicked and
// the rest is pressed; where a click finds no road (a bend, a crest), the arrows do it. The keys only work once the picture has been touched.
import { decodePng } from "../../executor/native/png.js";

const PRESS_MS = 420, HOP_MS = 780, HOP = 8, FAR_AHEAD = 0.58, HALF = 1.5, MOVED = 9, SIDE = 160;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** The street picture as a few grey points, to see whether it changed. */
export async function glance(x, app) {
  const shot = await x.capture(app, false, SIDE), im = decodePng(shot.png), c = im.data.length / (im.width * im.height), out = [];
  for (let y = Math.round(im.height * 0.25); y < im.height * 0.75; y += 2) for (let px = 12; px < im.width * 0.72; px += 2) { const i = (y * im.width + px) * c; out.push((im.data[i] + im.data[i + 1] + im.data[i + 2]) / 3); }
  return out;
}
export const differs = (a, b) => a.reduce((n, v, i) => n + Math.abs(v - (b[i] ?? 0)), 0) / Math.max(1, a.length) > MOVED;

/** `times` moves of about ten metres. `turnBy(thirds)` turns the view; `seen(n)` is told after each stretch. */
export async function driveAlong(x, app, times, { back = false, turnBy, stop = () => {}, seen = async () => {} } = {}) {
  const hops = Math.floor(times / HOP), about = back && hops > 0; // backwards by clicks means looking there
  if (about) await turnBy(HALF);
  let gone = 0;
  const press = async (n) => { for (let i = 0; i < n; i++) { stop(); await x.key(app, back && !about ? "down" : "up"); await sleep(PRESS_MS); } gone += n; };
  if (hops) {
    let was = await glance(x, app).catch(() => null);
    for (let i = 0; i < hops; i++) {
      stop();
      const w = await x.windowFrame(app);
      await x.clickPoint(app, [w.x + w.width / 2, w.y + w.height * FAR_AHEAD]);
      await sleep(HOP_MS);
      const now = await glance(x, app).catch(() => null);
      if (was && now && !differs(was, now)) await press(HOP); else gone += HOP;
      was = now;
      if (i < hops - 1 || times % HOP) await seen(gone);
    }
  }
  await press(times - hops * HOP);
  if (about) await turnBy(-HALF);
}
