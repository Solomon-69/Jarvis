// node bench/night/table.mjs <prefix> …: one line for each way, from all result files whose name begins with a prefix.
import { readFileSync, readdirSync } from "node:fs"; import { join, dirname } from "node:path"; import { fileURLToPath } from "node:url";
const dir = join(dirname(fileURLToPath(import.meta.url)), "results"), want = process.argv.slice(2), LONGEST = 150_000;
const rows = readdirSync(dir).filter((f) => f.endsWith(".json") && want.some((w) => f.startsWith(w))).flatMap((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));
const q = (a, f) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * f))] : 0; }, S = (x) => (x / 1000).toFixed(1);
for (const label of [...new Set(rows.map((r) => r.label))]) {
  const m = rows.filter((r) => r.label === label), sum = (k) => m.reduce((n, r) => n + (r[k] ?? 0), 0), waits = m.flatMap((r) => r.waits);
  const p = (k) => [0.5, 0.9, 0.99].map((x) => S(q(m.map((r) => (r.over == null && k === "over" ? LONGEST : r[k])), x))).join("/");
  console.log(`${label.padEnd(22)} right ${m.filter((r) => r.right).length}/${m.length} | end ${p("over")} | word ${p("word")} | act ${p("act")} | all ${S(sum("over"))} s | steps ${sum("steps")} (${q(m.map((r) => r.steps), 0.5)}/${q(m.map((r) => r.steps), 0.9)}) | wait/step ${[0.5, 0.9, 0.99].map((x) => S(q(waits, x))).join("/")} | read/step ${Math.round(sum("read") / Math.max(1, sum("steps")))} kept ${Math.round((100 * sum("kept")) / Math.max(1, sum("read")))} % | written ${sum("wrote")}`);
  console.log(`   wrong: ${m.filter((r) => !r.right).map((r) => `${r.id} (${r.wrong.join(", ")}${r.error ? ` ${r.error.slice(0, 120)}` : ""}${r.late ? " late" : ""})`).join("; ") || "none"}`);
}
