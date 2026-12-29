// What a drive should show on its clock, checkpoint and speed, from the practice physics.
import { drive } from "./drive.js";

/** [{ms, checkpoint, kmh}] every 50 ms of the game's clock, and when the drive ends. */
export function expected(car, plan, { from, limit }) {
  const expect = [], end = drive(car, plan, { from, limit, every: 50, look: (s) => { expect.push({ ms: s.ms, checkpoint: s.checkpoint, kmh: Math.round(Math.abs(s.kmh)) }); } });
  return { expect, end: end.finish ?? end.at, finished: end.finish !== null };
}
