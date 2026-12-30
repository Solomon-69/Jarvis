// One clean run: the whole track in one go, and at the first mistake the whole race from the start (Solomon, 30 December 2026). A reset to the last
// checkpoint lets the clock run on, so such a run is never fast; a race started again costs nothing. A key late by 1 ms is enough to lose the line, so most
// tries end after a few seconds: they have to end at once, and only a run that fits the plan all the way goes over the line.
import { look, readHud } from "./reader.js";
import { toPresses } from "./schedule.js";

// The game's clock starts with the picture after the first key, up to 75 ms late in the rehearsal, and then every later key is that much too early for the plan. So a short
// tap to the side starts the clock while the car stands, and the plan follows whole.
const TAP_MS = 5, GAP_MS = 90, NEAR_MS = 30;
const LEAD_MS = 500, READ_MS = 60, SLACK_MS = 400, TOLERANCE_KMH = 5, TWICE = 2, ROLL_MS = 2500, LIMIT_MS = 5 * 60_000, WAIT = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Does this picture fit the plan? The clock and the speed stand in the same picture, so the speed of a clean run fits to about 1 km/h. */
export function fits(hud, expect) {
  return [0, -NEAR_MS / 2, -NEAR_MS].some((d) => at({ ...hud, ms: hud.ms + d }, expect));
}
function at(hud, expect) {
  const i = expect.findLastIndex((e) => e.ms <= hud.ms), a = expect[Math.max(0, i)], b = expect[i + 1] ?? a, part = b.ms > a.ms ? Math.min(1, Math.max(0, (hud.ms - a.ms) / (b.ms - a.ms))) : 0;
  if (hud.kmh != null && Math.abs(hud.kmh - (a.kmh + (b.kmh - a.kmh) * part)) > TOLERANCE_KMH + Math.abs(b.kmh - a.kmh)) return false;
  const due = expect.findLast((e) => e.ms <= hud.ms - SLACK_MS)?.checkpoint ?? 0;
  return hud.checkpoint == null || hud.checkpoint >= due;
}

/** Drives until one run is clean. `x`: NativeExecutor or the rehearsal's; `made`: {plan, keys, end, expect}. To {finished, ms, tries, lost: [clock at which each try left the plan], late_us}. */
export async function playClean(x, app, made, { limitMs = LIMIT_MS, tries = Infinity, wait = WAIT, now = Date.now, say = () => {}, stop = () => false } = {}) {
  const presses = [{ key: made.keys.restart, at: 0, ms: 60 }, { key: made.keys.left, at: LEAD_MS, ms: TAP_MS }, ...toPresses(made.plan, made.keys, made.end).map((p) => ({ ...p, at: p.at + LEAD_MS + GAP_MS }))], until = now() + limitMs, lost = [];
  let late = 0, n = 0;
  while (n < tries && now() < until && !stop()) {
    n++;
    const begun = now(); let over = false, bad = null, off = 0, from = null, last = null, still = 0;
    const keys = x.op("hold", { app, presses }, made.end + 30_000).then((r) => { late = Math.max(late, r?.late_us ?? 0); }, (e) => { bad = e; }).finally(() => { over = true; });
    const see = async () => { const r = await look(x, app).catch(() => null), hud = r && readHud(r.text); return hud?.ms != null && hud.ms <= now() - begun - LEAD_MS + SLACK_MS ? hud : null; }; // a later clock is still the try before
    while (off < TWICE && !stop()) {
      await wait(READ_MS);
      const hud = await see();
      if (bad) throw bad;
      if (hud) {
        still = last && hud.ms === last.ms && hud.ms > 0 ? still + 1 : 0; last = hud;
        if (still >= TWICE && hud.of && hud.checkpoint === hud.of) { await x.op("keyup", { app }); await keys; return { finished: true, ms: hud.ms, tries: n, lost, late_us: late }; }
        if (still === 0 && hud.ms > 0) { if (fits(hud, made.expect)) { off = 0; from = null; } else { off++; from ??= hud.ms; } }
      }
      if (over && now() - begun > LEAD_MS + made.end + ROLL_MS) break;
    }
    await x.op("keyup", { app }); await keys; // the keys end at once, not with the list
    if (bad) throw bad;
    lost.push(from ?? last?.ms ?? 0); say(n, lost.at(-1));
  }
  return { finished: false, ms: null, tries: n, lost, late_us: late };
}
