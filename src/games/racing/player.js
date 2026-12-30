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

const START_MS = 100; // the game's clock begins about this much after the first key, and later on a busy Mac: in the first leg its clock counts, not ours
const END_MS = 500, APART_MS = 1200, BACK = 3; // so near the end of a leg nothing is judged: a car slows at the checkpoint too; two resets close together begin the whole race again
const RESET_MS = 60, AFTER_LEG_MS = 1500, LOOK_MS = 60, STILL_KMH = 8, GOING_KMH = 40, OFF_KMH = 30, NEAR_MS = 300, TWICE = 2;
/** Has the car left the plan, `ms` after its leg began? `expect`: [[ms, km/h], ...] of the practice drive. Standing where it should drive counts, and so
 * does a speed far from every speed of the plan around that moment. Null when there is nothing to compare. */
export function crashed(kmh, ms, expect) {
  const near = kmh == null ? [] : (expect ?? []).filter(([t]) => Math.abs(t - ms) <= NEAR_MS).map(([, v]) => v);
  if (!near.length) return null;
  return (kmh < STILL_KMH && Math.min(...near) > GOING_KMH) || Math.min(...near.map((v) => Math.abs(v - kmh))) > OFF_KMH;
}

/** Which way through leg `i` next: one that has not failed in this race yet, and among those the one that arrived most often on this Mac. */
function pick(ways, i, failed, memo) {
  const worth = (k) => { const { tried = 0, arrived = 0 } = memo?.get(i, k) ?? {}; return (arrived + 1) / (tried + 1.5) - (failed[k] ?? 0); };
  return ways.map((_, k) => k).sort((a, b) => worth(b) - worth(a) || a - b)[0];
}

/** The surest way to the finish: leg by leg. After each leg the picture says whether the checkpoint was reached; if not, the car goes back to the
 * last one, where it always stands the same way, and the leg is driven another way. It is looked at all the time: after a crash the keys end at once
 * (30 December 2026: the car stood at the wall up to 9 s, because the list of keys ran to its end). `made.legs`: [{plan, end, checkpoint, expect}],
 * checkpoint null for the leg to the finish; `made.others`: for each leg one more plan or a list of them. `memo`: {get(leg, way), note(leg, way, arrived)}.
 * The clock runs on meanwhile. To {finished, ms, checkpoint, legs: [how many drives each took], crashes, late_us}. */
export async function playLegs(x, app, made, { tries = 12, wait = WAIT, now = Date.now, say = () => {}, stop = () => false, memo = null, onCrash = null } = {}) {
  const took = [];
  let last = null, late = 0, crashes = 0;
  const see = async () => { const r = await look(x, app).catch(() => null), hud = r && readHud(r.text); if (hud?.ms != null) last = hud; return hud; };
  let resetAt = -Infinity, back = 0;
  for (let i = 0; i < made.legs.length; i++) {
    const first = made.legs[i];
    const final = first.checkpoint == null, lead = i === 0 ? LEAD_MS : RESET_MS, ways = [first, ...[made.others?.[i] ?? []].flat()], failed = {};
    let there = false, n = 0;
    while (!there && n < tries && !stop()) {
      const way = pick(ways, i, failed, memo), leg = ways[way];
      n++;
      if (i > 0) await wait(Math.max(0, resetAt + APART_MS - now()));
      resetAt = now();
      const keys = toPresses(leg.plan, made.keys, leg.end).map((p) => ({ ...p, ms: final ? p.ms : Math.min(p.ms, Math.max(1, leg.end - p.at)), at: p.at + lead }));
      const presses = [{ key: i === 0 ? made.keys.restart : made.keys.reset, at: 0, ms: RESET_MS }, ...keys], end = Math.max(...presses.map((p) => p.at + p.ms)), begun = now();
      let over = false, bad = null, before = null, sure = 0, off = 0, shown = last?.ms ?? null;
      const sent = x.op("hold", { app, presses, beat: lead }, end + 30_000).then((r) => { late = Math.max(late, r?.late_us ?? 0); }, (e) => { bad = e; }).finally(() => { over = true; });
      // a checkpoint counts when two pictures in a row show it: one was misread on 30 December, and a leg left out
      for (let ended = null; !there && !bad && !stop() && (ended === null || now() - ended < AFTER_LEG_MS); ended ??= over ? now() : null) {
        await wait(LOOK_MS);
        if (!over && now() - begun < lead) continue; // the picture still shows the drive before
        const hud = await see();
        if (hud?.ms != null) { there = final ? hud.ms === before && hud.checkpoint === hud.of : (sure = (hud.checkpoint ?? -1) >= leg.checkpoint ? sure + 1 : 0) >= TWICE; before = hud.ms; }
        const fresh = hud?.ms != null && hud.ms !== shown; shown = hud?.ms ?? shown; if (!fresh && !there) continue; // the same picture twice says nothing
        const gone = there || sure || now() - begun - lead > (leg.expect?.at(-1)?.[0] ?? leg.end) - END_MS ? hud?.kmh != null && hud.kmh < STILL_KMH && !!leg.expect :
          crashed(hud?.kmh, i === 0 && hud?.ms != null ? Math.min(hud.ms + START_MS, now() - begun - lead) : now() - begun - lead, leg.expect);
        if (gone !== null) off = gone ? off + 1 : 0;
        if (off >= TWICE) { crashes++; onCrash?.({ leg: i + 1, at: now() - begun - lead, hud, expect: leg.expect.filter(([t]) => Math.abs(t - (now() - begun - lead)) <= NEAR_MS).map(([, v]) => v) }); break; }
      }
      if (!over) await x.op("keyup", { app });
      await sent;
      if (bad) throw bad;
      if (!there) failed[way] = (failed[way] ?? 0) + 1;
      if (there || !stop()) memo?.note(i, way, there);
      say(i + 1, n, there, last, way);
      if (!there && last?.checkpoint != null && last.checkpoint < i && last.checkpoint < (made.legs[i - 1].checkpoint ?? i)) break; // the whole race has begun again: drive from where the car stands
    }
    took[i] = (took[i] ?? 0) + n;
    if (!there && n < tries && !stop() && back++ < BACK) { i = last.checkpoint - 1; continue; }
    if (!there) return { finished: false, ms: last?.ms ?? null, checkpoint: last?.checkpoint ?? null, legs: took, crashes, late_us: late };
  }
  return { finished: true, ms: last.ms, checkpoint: last.checkpoint, legs: took, crashes, late_us: late };
}
