// Which plan arrived how often on this Mac: a way that failed is not the first choice again, the one that arrives most often is (30 December 2026).
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const MOST = 40; // so that what was long ago does not outweigh today
const id = (plan) => createHash("sha1").update(JSON.stringify(plan)).digest("hex").slice(0, 10);

/** The memory player.js playLegs asks. `made`: {name, legs, others}; `file`: JSON {"<track> <leg> <plan>": {tried, arrived}}. A broken file counts as empty. */
export function openWays(file, made) {
  let all = {};
  try { all = JSON.parse(readFileSync(file, "utf8")) ?? {}; } catch { /* none yet */ }
  const keyOf = (i, k) => `${made.name} ${i + 1} ${id([made.legs[i], ...[made.others?.[i] ?? []].flat()][k].plan)}`;
  return {
    get: (i, k) => all[keyOf(i, k)] ?? null,
    note(i, k, there) {
      const was = all[keyOf(i, k)] ?? { tried: 0, arrived: 0 }, less = was.tried >= MOST ? 0.5 : 1;
      all = { ...all, [keyOf(i, k)]: { tried: was.tried * less + 1, arrived: was.arrived * less + (there ? 1 : 0) } };
      try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(all)); } catch { /* it drives without a memory too */ }
    },
  };
}
