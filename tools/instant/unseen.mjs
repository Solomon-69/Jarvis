// The fair count: wordings nobody had in front of them while writing the patterns. node tools/instant/unseen.mjs <file with { actions, other }>
import { readFileSync } from "node:fs";
process.env.OPENSKYDIVE_INSTANT = "1";
const { openPlan } = await import("../../src/agent/instant.js"), { whichPlan } = await import("../../src/agent/which/plan.js"), { deskPlan } = await import("../../src/agent/desk/plan.js");
const planOf = (s) => { const p = openPlan(s, {}); return whichPlan(s, p) ?? p ?? deskPlan(s); }, say = (p) => p.rounds.flat().map((c) => `${c.name} ${JSON.stringify(c.args)}`).join(" ; ").slice(0, 110) || "(says)";
const { actions, other } = JSON.parse(readFileSync(process.argv[2])); let ok = 0, n = 0;
for (const [k, l] of Object.entries(actions)) for (const s of l) { const p = planOf(s); n++; ok += !!p; console.log(p ? "ok" : "--", `[${k}]`, s, p ? `=> ${say(p)}` : ""); }
const hit = other.map((s) => [s, planOf(s)]).filter(([, p]) => p); for (const [s, p] of hit) console.log("OTHER", s, `=> ${say(p)}`);
console.log(`${ok} of ${n} unseen wordings at once; ${hit.length} of ${other.length} other sentences set something off`);
