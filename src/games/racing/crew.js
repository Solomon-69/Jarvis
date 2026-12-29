// The work of one piece of a search (search.js), so that several threads can share it: tries the actions on every drive of a plan, tells what each is
// worth, and keeps the memory only of the plans that go on.
import { dice } from "./schedule.js";
import { DEAD, worth } from "./worth.js";

// "left" for the whole piece, "-left" a short tap, "~left" half of the piece.
export const ACTIONS = [["up"], ["up", "left"], ["up", "right"], ["up", "~left"], ["up", "~right"], ["up", "-left"], ["up", "-right"], ["down"], ["down", "left"], ["down", "right"], [], ["left"], ["right"]];
export const bare = (k) => k.replace(/^[-~]/, "");
export const shortOf = (k, o) => (k[0] === "-" ? o.tap : k[0] === "~" ? o.half : null);

/** One piece for one drive; each change comes late by its own number. To {done: ms or null}. */
function stretch(car, held, keys, o, random, begin) {
  const list = [...new Set([...held, ...keys.map(bare)])].map((name) => {
    const k = keys.find((x) => bare(x) === name), short = k && shortOf(k, o);
    return { name, on: held.includes(name), want: !!k, from: random() * o.late, off: short ? short + random() * o.late : Infinity };
  });
  const on = {};
  for (let t = 0; t < o.piece; t++) {
    for (const k of list) on[k.name] = t < k.from ? k.on : k.want && t < k.off;
    car.step(on);
    if (car.finished()) return begin + t + 1;
  }
  return null;
}
const rollOf = (o, ms, n, a, m) => dice(o.seed * 7919 + ms * 104729 + n * 1299709 + a * 15485863 + m * 32452843);

/** Drive number `i` of `node` through action `a`: {cost, at, done, pos, quat}. */
function one(car, line, node, n, a, i, job) {
  const { o, ms, zero, goal, checkpoint } = job, m = node.crew[i];
  if (m.done !== null) return { ...m, cost: m.done - goal };
  car.load(m.memory);
  const done = stretch(car, node.keys, ACTIONS[a], o, rollOf(o, ms, n, a, i), ms), s = car.state(), there = checkpoint !== null && s.checkpoint >= checkpoint ? ms + o.piece : done;
  const w = there !== null ? { cost: there - goal, at: m.at } : worth(line, s, ms + o.piece + zero, m.at, m.pos, o.near, o.more);
  return { cost: w.cost, at: w.at, done: there, pos: s.pos, quat: s.quat };
}

/** One action for the whole crew of a node; again when a drive used memory that no copy holds yet. Null when it is hopeless. */
function together(car, line, node, n, a, job, save) {
  for (;;) {
    const crew = [];
    let sum = 0, worst = -Infinity;
    for (let i = 0; i < node.crew.length && worst < DEAD; i++) {
      const r = one(car, line, node, n, a, i, job);
      sum += r.cost; worst = Math.max(worst, r.cost);
      crew.push({ at: r.at, done: r.done, pos: r.pos, quat: r.quat, ...(save && { memory: r.done !== null ? null : car.saveSmall() }) });
    }
    if (car.grown()) continue;
    if (worst >= DEAD) return null;
    const mean = sum / node.crew.length;
    return { n, a, cost: mean + job.o.spread * (worst - mean), crew };
  }
}

/** Every action for the nodes of `mine` ([[number, node], ...]): [{n, a, cost, crew}], the hopeless ones left out. */
export const evaluate = (car, line, mine, job) => mine.flatMap(([n, node]) => ACTIONS.map((_, a) => together(car, line, node, n, a, job)).filter(Boolean));

/** The memories after the chosen actions ([[number, node, action], ...]), driven once more. */
export const keep = (car, line, chosen, job) => chosen.map(([n, node, a]) => together(car, line, node, n, a, job, true).crew.map((m) => m.memory));
