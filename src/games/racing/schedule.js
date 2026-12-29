// A drive as a list of key times in milliseconds, worked out before the start: {up: [0, 9353, 9537], right: [212, 235]}: each key goes down at the
// first number, up at the second, down at the third. The helper wants the same as presses: [{key, at, ms}] (native HeldKeys.play).
export const TAIL_MS = 1500; // a key that is still down at the end of the plan stays down this much longer, so that the car rolls over the line

const clean = (l) => { // in order; two changes at the same moment cancel each other
  const out = [];
  for (const t of [...l].map((n) => Math.max(0, Math.round(n))).sort((a, b) => a - b)) if (out.at(-1) === t) out.pop(); else out.push(t);
  return out;
};
/** The same plan with every list in order and without empty presses. */
export const tidy = (plan) => Object.fromEntries(Object.entries(plan).map(([k, l]) => [k, clean(l)]).filter(([, l]) => l.length));

/** The plan as presses for the helper. `names`: {up: "w", ...}. `end`: when the drive is over. */
export function toPresses(plan, names, end) {
  const out = [];
  for (const [key, l] of Object.entries(tidy(plan))) for (let i = 0; i < l.length; i += 2) {
    const from = l[i], to = l[i + 1] ?? Math.max(end + TAIL_MS, from + TAIL_MS);
    out.push({ key: names[key] ?? key, at: from, ms: to - from });
  }
  return out.sort((a, b) => a.at - b.at);
}

export function fromPresses(presses, names) {
  const back = new Map(Object.entries(names).map(([k, v]) => [v, k])), plan = {};
  for (const p of presses) (plan[back.get(p.key) ?? p.key] ??= []).push(p.at, p.at + p.ms);
  return tidy(plan);
}

/** Every change of a key as {at, key}, in order: the moments a search can move. */
export const changes = (plan) => Object.entries(plan).flatMap(([key, l]) => l.map((at, i) => ({ at, key, i }))).sort((a, b) => a.at - b.at);

/** The plan as it may arrive in the game: each change late by up to `late` ms, never out of order; the first key starts the clock, and a game that
 * starts it only with its next picture (`clock`: up to 17 ms) finds all the others that much too early. */
export function shaken(plan, late, random, { clock = 0 } = {}) {
  const first = Math.min(...Object.values(plan).map((l) => l[0] ?? Infinity)), early = random() * clock, out = {};
  for (const [key, l] of Object.entries(plan)) { let last = -1; out[key] = l.map((t) => (last = Math.max(last + 1, Math.round(t === first ? t : t - early + random() * late)))); }
  return out;
}

/** The same numbers every time, so that a test and a search can be repeated. */
export function dice(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
