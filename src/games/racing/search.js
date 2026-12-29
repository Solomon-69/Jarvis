// Finds the key times for a track, without the AI: many practice drives a millisecond at a time, always several at once whose keys come a little late,
// each differently. A plan is only as good as the worst of them, because on the screen no key arrives to the millisecond: the record runs copied
// exactly end beside the road as soon as one key is 1 ms late (29 Dec 2026, Summer 1 and Summer 2, 0 of 12).
import { ACTIONS, bare, evaluate, keep, shortOf } from "./crew.js";
import { drive } from "./drive.js";
import { tidy } from "./schedule.js";

export const DEFAULTS = {
  piece: 120, // ms between two decisions
  half: 65, tap: 30, // ms of the two shorter presses
  late: 6, // ms a key may be late
  crew: 6, // drives at once
  beam: 14, // plans that go on
  settle: 200, // ms the car stands before the gas: the clock starts up to a frame after the first key, and then nothing moves yet
  spread: 1, // how much the worst drive counts beside the average
  near: 15, // how dear a metre beside the line is (worth.js)
  gone: 2000, // ms: when the best plan gets so much worse than it was, it hangs somewhere
  seed: 1,
};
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
    if (beam[0].crew.every((m) => m.done !== null)) return { plan: planOf(beam[0].steps.map((a) => ACTIONS[a]), o, starter), ends: beam[0].crew.map((m) => m.done) };
    say?.(ms + o.piece, beam[0]);
    least = Math.min(least, beam[0].cost);
    if (beam[0].cost > least + o.gone) break;
  }
  return { plan: null, at: ms, reached: beam[0].crew.map((m) => line[m.at].ms) };
}

/** The best plans of a sorted list, without those whose cars stand at nearly the same place in nearly the same direction. */
function apart(nodes, many) {
  const seen = new Set(), out = [];
  for (const n of nodes) {
    const mark = n.crew.slice(0, 2).map((m) => [...m.pos.map((x) => Math.round(x * 2)), ...(m.quat ?? []).map((x) => Math.round(x * 100))].join()).join("|") + ACTIONS[n.a].filter((k) => bare(k) === k);
    if (!seen.has(mark)) { seen.add(mark); out.push(n); }
    if (out.length >= many) break;
  }
  return out;
}

/** A plan for the whole track in legs: after each checkpoint the car goes back to it with the game's own key and stands still there, so what the keys
 * were late by until then is wiped out. Slower than one drive in one go, but it arrives. `tries`: [settings that a harder leg gets one after the other]. */
export async function searchLegs(car, line, { start, say, tries = [{}, { seed: 2, spread: 2, near: 30 }, { seed: 3, beam: 24, spread: 2, near: 30, piece: 100 }, { seed: 4, beam: 30, crew: 8, spread: 3, near: 60 }], ...o }) {
  const last = Math.max(...line.map((l) => l.checkpoint)), legs = [], plan = {};
  let memory = start, at = 0;
  for (let c = 0; c <= last; c++) {
    const begin = line.findIndex((l) => l.checkpoint >= c), checkpoint = c < last ? c + 1 : null;
    let leg = null, used;
    for (const t of tries) { used = { ...DEFAULTS, ...o, ...t }; leg = await search(car, line, { ...used, start: memory, begin, checkpoint, starter: c === 0, say: (ms, b) => say?.(c, ms, b) }); if (leg.plan) break; }
    legs.push({ from: at, ...leg });
    if (!leg.plan) return { plan: tidy(plan), legs, arrived: false, open: c };
    const end = Math.max(...leg.ends) + (checkpoint === null ? 0 : 2 * used.piece);
    for (const [k, l] of Object.entries(leg.plan)) { // what is still down is let go at the end of the leg
      const some = l.filter((t) => t < end);
      (plan[k] ??= []).push(...some.map((t) => t + at), ...(checkpoint !== null && some.length % 2 ? [end + at] : []));
    }
    if (checkpoint === null) break;
    (plan.reset ??= []).push(at + end, at + end + RESET_MS);
    do { drive(car, leg.plan, { from: memory, limit: end }); for (let i = 0; i < RESET_MS; i++) car.step({ reset: true }); } while (car.grown());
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
