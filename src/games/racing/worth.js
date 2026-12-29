// How good is the place of a car, held against the line of a known run?
export const DEAD = 1e6;
const FAST = 60; // more than `more` times as fast as a careful known run is a gain now and the ditch in the next bend; a record run needs no such limit
const WIDE = 12, DEEP = 25;
const LOST = 30, SPEED = 6, OFF = 15, TURN = 500, NOSE = 400; // metres from the line; ms for each km/h too slow, for metres off the line squared, for a radian

const far = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
/** How far along the line this place is, looked for near the last one. */
export function along(line, pos, was, { back = 10, ahead = 60 } = {}) {
  let best = was, d = Infinity;
  for (let i = Math.max(0, was - back); i < Math.min(line.length, was + ahead); i++) { const e = far(line[i].pos, pos); if (e < d) { d = e; best = i; } }
  return { at: best, off: Math.sqrt(d) };
}

/** What a car at this place is worth, in ms against the known run; lower is better. `prev`: where it was a piece ago. `side`: metres beside
 * the line, below zero on the left. */
export function worth(line, s, ms, was, prev, near = OFF, more = 1.15) {
  const { at, off } = along(line, s.pos, was), here = line[at], next = line[Math.min(line.length - 1, at + 3)];
  if (s.out || off > LOST || s.checkpoint < (line[Math.max(0, at - 25)]?.checkpoint ?? 0)) return { cost: DEAD, at };
  const going = s.pos.map((x, i) => x - prev[i]), road = next.pos.map((x, i) => x - here.pos[i]), a = Math.hypot(...going), b = Math.hypot(...road);
  const turn = a > 0.05 && b > 0.05 ? Math.acos(Math.max(-1, Math.min(1, going.reduce((n, x, i) => n + x * road[i], 0) / (a * b)))) : 0;
  const nose = s.quat && here.quat ? 2 * Math.acos(Math.min(1, Math.abs(s.quat.reduce((n, x, i) => n + x * here.quat[i], 0)))) : 0;
  const side = b > 0.05 ? ((s.pos[0] - here.pos[0]) * road[2] - (s.pos[2] - here.pos[2]) * road[0]) / b : 0, deep = Math.abs(s.pos[1] - here.pos[1]); // a slower jump flies lower and is no fault
  const beside = b > 0.05 ? Math.min(Math.abs(side), WIDE) : off;
  return { cost: ms - here.ms + Math.max(0, here.kmh - s.kmh) * SPEED + (more ? Math.max(0, s.kmh - here.kmh * more - 5) * FAST : 0) + beside ** 2 * near + deep * DEEP + turn * TURN + nose * NOSE, at, side };
}
