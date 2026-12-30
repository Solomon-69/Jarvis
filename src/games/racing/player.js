// Plays a plan in the real window: the whole list of keys goes to the helper in one request (native HeldKeys.play), which presses them to the
// millisecond; meanwhile the picture is read for the clock, the checkpoint and the speed. No AI between two keys.
import { judge, look, readHud } from "./reader.js";
import { toPresses } from "./schedule.js";

const LEAD_MS = 900, READ_MS = 150, AFTER_MS = 2500, WAIT = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** One drive. `x`: NativeExecutor; `made`: {plan, keys: {up: "w", ..., restart: "t"}, expect, end}. To judge()'s answer with `seen` and `late_us`. */
export async function playOnce(x, app, made, { wait = WAIT, now = Date.now } = {}) {
  const presses = [{ key: made.keys.restart, at: 0, ms: 60 }, ...toPresses(made.plan, made.keys, made.end).map((p) => ({ ...p, at: p.at + LEAD_MS }))];
  const last = Math.max(...presses.map((p) => p.at + p.ms)), seen = [], begun = now();
  let over = false, late = null, bad = null;
  const keys = x.op("hold", { app, presses }, last + 30_000).then((r) => { late = r?.late_us ?? null; }, (e) => { bad = e; }).finally(() => { over = true; });
  while (!over && !bad) {
    await wait(READ_MS);
    if (now() - begun < LEAD_MS) continue; // the numbers of the drive before are still there
    const r = await look(x, app).catch(() => null), hud = r && readHud(r.text);
    if (hud?.ms != null) seen.push(hud);
  }
  await keys;
  if (bad) throw bad;
  for (const end = now() + AFTER_MS; now() < end;) { const r = await look(x, app).catch(() => null), hud = r && readHud(r.text); if (hud?.ms != null) seen.push(hud); await wait(READ_MS); }
  return { ...judge(seen, made.expect), seen, late_us: late };
}

/** Up to `tries` drives; stops at the first that arrives. */
export async function playUntil(x, app, made, { tries = 5, say = () => {}, ...o } = {}) {
  const all = [];
  for (let n = 1; n <= tries; n++) { const r = await playOnce(x, app, made, o); all.push(r); say(n, r); if (r.finished) break; }
  return all;
}

const RESET_MS = 60, LOOKS = 8, LOOK_MS = 120;
/** The surest way to the finish: leg by leg. After each leg the picture says whether the checkpoint was reached; if not, the car goes back to the
 * last one, where it always stands the same way, and the same leg is driven again. `made.legs`: [{plan, end, checkpoint}],
 * checkpoint null for the leg to the finish. The clock runs on meanwhile.
 * To {finished, ms, checkpoint, legs: [how many drives each took], late_us}. */
export async function playLegs(x, app, made, { tries = 12, wait = WAIT, say = () => {}, stop = () => false } = {}) {
  const took = [];
  let last = null, late = 0;
  const see = async () => { const r = await look(x, app).catch(() => null), hud = r && readHud(r.text); if (hud?.ms != null) last = hud; return hud; };
  for (const [i, first] of made.legs.entries()) {
    const final = first.checkpoint == null, lead = i === 0 ? LEAD_MS : RESET_MS;
    let there = false, n = 0;
    while (!there && n < tries && !stop()) {
      const leg = n % 2 ? made.others?.[i] ?? first : first; // a leg that failed is driven another way the next time, where there is one
      n++;
      const keys = toPresses(leg.plan, made.keys, leg.end).map((p) => ({ ...p, ms: final ? p.ms : Math.min(p.ms, Math.max(1, leg.end - p.at)), at: p.at + lead }));
      const presses = [{ key: i === 0 ? made.keys.restart : made.keys.reset, at: 0, ms: RESET_MS }, ...keys], end = Math.max(...presses.map((p) => p.at + p.ms));
      late = Math.max(late, (await x.op("hold", { app, presses }, end + 30_000))?.late_us ?? 0);
      let before = null, sure = 0; // a checkpoint counts when two pictures in a row show it: one was misread on 30 December, and a leg left out
      for (let k = 0; k < LOOKS && !there; k++) {
        const hud = await see();
        if (hud?.ms != null) { there = final ? hud.ms === before && hud.checkpoint === hud.of : (sure = (hud.checkpoint ?? -1) >= leg.checkpoint ? sure + 1 : 0) >= 2; before = hud.ms; }
        if (!there) await wait(LOOK_MS);
      }
      say(i + 1, n, there, last);
    }
    took.push(n);
    if (!there) return { finished: false, ms: last?.ms ?? null, checkpoint: last?.checkpoint ?? null, legs: took, late_us: late };
  }
  return { finished: true, ms: last.ms, checkpoint: last.checkpoint, legs: took, late_us: late };
}
