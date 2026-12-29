// For a game whose physics nobody can run beforehand: better from try to try, without the AI. The best plan stays; the next try changes it around the
// place where it failed, the more the longer nothing helped. `run(plan)`: one drive in the window, to {progress, lostAt, finished, ms}.
import { changes, dice, tidy } from "./schedule.js";

export const better = (a, b) => !b || (a.finished !== b.finished ? a.finished : a.finished ? a.ms <= b.ms : a.progress >= b.progress); // the same is good enough to go on from: so it wanders over what makes no difference
const BEFORE = 1400, AFTER = 300, STEPS = [20, 40, 80, 160, 320];

/** A plan that differs from `plan` only shortly before `at` (after a finish: anywhere): a press moved, longer, shorter, new or gone. */
export function changed(plan, at, random, { keys = ["left", "right", "down", "up"], bold = 0, end = at } = {}) {
  const next = Object.fromEntries(Object.entries(plan).map(([k, l]) => [k, [...l]])), pick = (l) => l[Math.floor(random() * l.length)];
  for (let n = 0; n <= Math.floor(random() * (1 + Math.min(3, bold / 6))); n++) {
    const from = Math.max(0, at - BEFORE * (1 + bold / 10)), to = Math.min(end, at + AFTER), near = changes(next).filter((c) => c.at >= from && c.at <= to && c.at > 0);
    const step = pick(STEPS.slice(0, 3 + Math.min(2, Math.floor(bold / 5)))) * (random() < 0.5 ? -1 : 1), what = random();
    if (near.length && what < 0.55) { const c = pick(near); next[c.key][c.i] += step; } // one end of a press
    else if (near.length && what < 0.7) { const c = pick(near), first = c.i - (c.i % 2); next[c.key][first] += step; if (next[c.key][first + 1] !== undefined) next[c.key][first + 1] += step; }
    else if (near.length && what < 0.78) { const c = pick(near), first = c.i - (c.i % 2); if (next[c.key][first + 1] !== undefined) next[c.key].splice(first, 2); }
    else { const k = pick(keys), t = from + random() * (to - from); (next[k] ??= []).push(t, t + Math.abs(step) + 20); }
  }
  return tidy(next);
}

/** Up to `tries` drives, or until `enough(best)`. To {plan, best, tries, history}. */
export async function improve(run, plan, { tries = 60, seed = 1, enough = () => false, keys, say = () => {} } = {}) {
  const random = dice(seed), history = [];
  let best = null, bestPlan = tidy(plan), since = 0;
  for (let n = 0; n < tries; n++) {
    const next = best ? changed(bestPlan, best.finished ? random() * best.ms : best.lostAt ?? best.ms, random, { keys, bold: since, end: best.ms }) : bestPlan, r = await run(next);
    history.push(r);
    const gain = !best || r.finished !== best.finished || (r.finished ? r.ms < best.ms : r.progress > best.progress);
    if (better(r, best)) { best = r; bestPlan = next; }
    if (gain && best === r) { since = 0; say(n + 1, r); } else since++;
    if (enough(best)) return { plan: bestPlan, best, tries: n + 1, history };
  }
  return { plan: bestPlan, best, tries, history };
}
