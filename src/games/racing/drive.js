// One practice drive: a plan (schedule.js) through a car that can be stepped a millisecond at a time (polytrack/physics.js, or the small track of the tests).
/** Drives `plan` from the memory `from` (at `begin` ms) until the finish, `limit` or `stop(state, ms)`. `every`: how often `look(state, ms)` is asked. */
export function drive(car, plan, { from, begin = 0, limit = 120_000, every = 0, look } = {}) {
  if (from) car.load(from);
  const keys = Object.keys(plan), lists = keys.map((k) => plan[k]), next = lists.map(() => 0), on = {};
  for (let k = 0; k < keys.length; k++) { while (next[k] < lists[k].length && lists[k][next[k]] < begin) next[k]++; on[keys[k]] = next[k] % 2 === 1; }
  let ms = begin;
  for (; ms < limit; ms++) {
    for (let k = 0; k < keys.length; k++) while (next[k] < lists[k].length && lists[k][next[k]] <= ms) { next[k]++; on[keys[k]] = next[k] % 2 === 1; }
    car.step(on);
    if (car.finished()) { ms++; break; }
    if (every && ms % every === 0 && look?.(car.state(), ms) === false) break;
  }
  return { ...car.state(), at: ms };
}
