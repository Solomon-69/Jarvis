// Finds the key times for a track, without the AI: many practice drives a millisecond at a time, always several at once whose keys come a little late,
// each differently. A plan is only as good as the worst of them, because on the screen no key arrives to the millisecond: the record runs copied
// exactly end beside the road as soon as one key is 1 ms late (29 Dec 2026, Summer 1 and Summer 2, 0 of 12).
import { ACTIONS, bare, evaluate, keep, shortOf } from "./crew.js";
import { drive } from "./drive.js";
import { dice, shaken, tidy } from "./schedule.js";

export const DEFAULTS = {
  piece: 120, // ms between two decisions
  half: 65, tap: 30, // ms of the two shorter presses
  late: 6, // ms a key may be late
  crew: 6, // drives at once
  beam: 14, // plans that go on
  settle: 200, // ms the car stands before the gas: the clock starts up to a frame after the first key, and then nothing moves yet
  spread: 1, // how much the worst drive counts beside the average
  near: 15, // how dear a metre beside the line is (worth.js)
  lose: 0, // drives of the crew that may end beside the road
  gone: 2000, // ms: when the best plan gets so much worse than it was, it hangs somewhere
  seed: 1,
};
// Measured on the real page (29 Dec 2026): eight keys of ten arrive within 2 to 6 ms of each other. A leg that ends beside the road is driven again (player.js).
const TRIES = [{ late: 4, beam: 16, lose: 1 }, { late: 3, seed: 2, beam: 20, lose: 2 }, { late: 3, seed: 3, beam: 26, lose: 3 }, { late: 2, seed: 4, beam: 30, lose: 4 }];
const RESET_MS = 60, STARTER = { key: "left", ms: 30 }; // a short turn of the wheels while the car stands: it starts the game's clock and nothing else

/** The line of a known run, from its states every `ms`. */
export function lineOf(car, plan, { from, limit, ms = 20 }) {
  const line = [];
  drive(car, plan, { from, limit, every: ms, look: (s) => { line.push(s); } });
  return line;
}

/** Does the work of a piece in this thread; team.js has the same with several. */
export const alone = (car, line) => ({ evaluate: async (beam, job) => evaluate(car, line, beam.map((n, i) => [i, n]), job), keep: async (chosen, job) => keep(car, line, chosen, job) });

/** The best plan from the memory `start`, where the car stands at the place `begin` of the line, to `checkpoint` (or the finish):
 * {plan, ends: [ms each drive needed]}, or {plan: null, at, reached} when no plan brings every drive there. `say(ms, best)` after each piece. */
export async function search(car, line, { start, begin = 0, checkpoint = null, limit, say, starter = false, team = alone(car, line), ...given }) {
  const o = { ...DEFAULTS, ...given }, zero = line[begin].ms;
  const goal = (checkpoint === null ? line.at(-1) : line.find((l) => l.checkpoint >= checkpoint)).ms - zero, most = limit ?? goal * 2 + 4000;
  let first;
  do { car.load(start); for (let i = 0; i < o.settle; i++) car.step({ [STARTER.key]: starter && i < STARTER.ms }); first = { memory: car.saveSmall(), at: begin, done: null, pos: car.state().pos }; } while (car.grown());
  let beam = [{ crew: Array(o.crew).fill(first), keys: [], steps: [] }], ms = o.settle, least = Infinity;
  for (; ms < most; ms += o.piece) {
    const job = { o, ms, zero, goal, checkpoint }, next = (await team.evaluate(beam, job)).sort((a, b) => a.cost - b.cost || a.n - b.n || a.a - b.a);
    if (!next.length) break;
    const chosen = apart(next, o.beam), memories = await team.keep(chosen.map((c) => [c.n, beam[c.n], c.a]), job);
    beam = chosen.map((c, i) => ({ cost: c.cost, crew: c.crew.map((m, k) => ({ ...m, memory: memories[i][k] })), keys: ACTIONS[c.a].filter((k) => bare(k) === k), steps: [...beam[c.n].steps, c.a] }));
    const over = beam.find((n) => finished(n, ms + o.piece, o.lose));
    if (over) return { plan: planOf(over.steps.map((a) => ACTIONS[a]), o, starter), ends: over.crew.filter((m) => m.done !== null).map((m) => m.done), lost: over.crew.filter((m) => m.done === null).length };
    say?.(ms + o.piece, beam[0]);
    least = Math.min(least, beam[0].cost);
    if (beam[0].cost > least + o.gone * (1 + 2 * o.lose)) break;
  }
  return { plan: null, at: ms, reached: beam[0].crew.map((m) => line[m.at].ms) };
}

/** Is every drive of this plan there? Those that `lose` allows may be beside the road, or hang somewhere while the others have long arrived. */
const WAIT_MS = 600;
function finished(node, ms, lose) {
  const there = node.crew.filter((m) => m.done !== null), open = node.crew.length - there.length;
  return there.length > 0 && open <= lose && (node.crew.every((m) => m.done !== null || m.lost) || ms > Math.max(...there.map((m) => m.done)) + WAIT_MS);
}

/** The best plans of a sorted list, but only one for each place on the road and direction: the cheapest ones are all alike, and when a wall comes the
 * whole list hangs in it. */
function apart(nodes, many) {
  const seen = new Set(), out = [], mean = (n, k) => n.crew.reduce((s, m) => s + (m[k] ?? 0), 0) / n.crew.length;
  for (const n of nodes) {
    const mark = `${Math.round(mean(n, "side") / 0.7)} ${Math.round(mean(n, "drift") / 0.35)} ${n.crew[0].at >> 2} ${n.crew.filter((m) => m.done !== null).length}`;
    if (!seen.has(mark)) { seen.add(mark); out.push(n); }
    if (out.length >= many) break;
  }
  return out;
}

/** A plan for the whole track in legs: after each checkpoint the car goes back to it with the game's own key and stands still there, so what the keys
 * were late by until then is wiped out. Slower than one drive in one go, but it arrives. `tries`: [settings that a harder leg gets one after the other];
 * `have`: legs of an earlier search, `done(legs)` after each new one. */
export async function searchLegs(car, line, { start, say, have = [], done, tries = TRIES, ...o }) {
  const last = Math.max(...line.map((l) => l.checkpoint)), legs = [], plan = {};
  let memory = start, at = 0;
  for (let c = 0; c <= last; c++) {
    const begin = line.findIndex((l) => l.checkpoint >= c), checkpoint = c < last ? c + 1 : null;
    let leg = have[c] ?? null, used = { ...DEFAULTS, ...o };
    for (const t of leg ? [] : tries) { used = { ...DEFAULTS, ...o, ...t }; leg = await search(car, line, { ...used, start: memory, begin, checkpoint, starter: c === 0, say: (ms, b) => say?.(c, ms, b) }); if (leg.plan) break; }
    legs.push({ from: at, checkpoint, ...leg, ...(!have[c] && { settings: used }) });
    if (!leg.plan) return { plan: tidy(plan), legs, arrived: false, open: c };
    const end = leg.end ?? Math.max(...leg.ends) + (checkpoint === null ? 0 : 2 * used.piece);
    legs.at(-1).end = end;
    done?.(legs);
    for (const [k, l] of Object.entries(leg.plan)) { // what is still down is let go at the end of the leg
      const some = l.filter((t) => t < end);
      (plan[k] ??= []).push(...some.map((t) => t + at), ...(checkpoint !== null && some.length % 2 ? [end + at] : []));
    }
    if (checkpoint === null) break;
    (plan.reset ??= []).push(at + end, at + end + RESET_MS);
    for (let n = 0; ; n++) { // the place after the reset, from a drive that reached the checkpoint: not every one does, and the others go back one too far
      if (n > 60) return { plan: tidy(plan), legs, arrived: false, open: c };
      drive(car, shaken(leg.plan, used.late, dice(n), { clock: 0 }), { from: memory, limit: end });
      const there = car.state().checkpoint >= checkpoint;
      for (let i = 0; i < RESET_MS; i++) car.step({ reset: true });
      if (!car.grown() && there) break;
    }
    memory = car.saveSmall();
    at += end + RESET_MS;
  }
  return { plan: tidy(plan), legs, arrived: true };
}

/** The pieces as key times. */
export function planOf(steps, o, starter = false) {
  const plan = starter ? { [STARTER.key]: [0, STARTER.ms] } : {}, on = {};
  const set = (k, want, t) => { if (!!on[k] !== want) { (plan[k] ??= []).push(t); on[k] = want; } };
  steps.forEach((keys, i) => {
    const t = o.settle + i * o.piece;
    for (const k of new Set([...Object.keys(on), ...keys.map(bare)])) set(k, keys.some((x) => bare(x) === k), t);
    for (const k of keys) if (shortOf(k, o)) set(bare(k), false, t + shortOf(k, o));
  });
  return plan;
}
