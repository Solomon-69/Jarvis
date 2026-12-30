// Which wordings of the normal Mac actions (words.json) does Jarvis do at once, without the AI? node tools/instant/count.mjs [--all] [part of a name]
import { readFileSync } from "node:fs";
process.env.OPENSKYDIVE_INSTANT = "1";
const { openPlan } = await import("../../src/agent/instant.js"), { whichPlan } = await import("../../src/agent/which/plan.js"), { deskPlan } = await import("../../src/agent/desk/plan.js");
const W = JSON.parse(readFileSync(new URL("./words.json", import.meta.url))), all = process.argv.includes("--all"), only = process.argv.slice(2).find((a) => !a.startsWith("--"));
export const planOf = (s) => { const p = openPlan(s, {}); return whichPlan(s, p) ?? p ?? deskPlan(s); };
const say = (p) => p.rounds.flat().map((c) => `${c.name} ${JSON.stringify(c.args)}`).join(" ; ").slice(0, 130) || "(says)";
let good = 0, n = 0, whole = 0;
for (const [k, l] of Object.entries(W)) {
  if (only && !k.includes(only)) continue;
  const r = l.map((s) => [s, planOf(s)]), ok = r.filter(([, p]) => p).length; good += ok; n += l.length; whole += ok === l.length;
  if (ok < l.length || all) { console.log(`${ok}/${l.length} ${k}`); for (const [s, p] of r) if (all || !p) console.log(`     ${p ? "ok " : "-- "} ${s}${p && all ? `  => ${say(p)}` : ""}`); }
}
console.log(`${good} of ${n} wordings at once; ${whole} of ${Object.keys(W).length} actions in all five`);
