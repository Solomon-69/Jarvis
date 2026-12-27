// Says a sentence again as the recogniser wrote it down, with its real timing, to the parts that work while the user speaks (src/agent/live/),
// and tells what was opened when, what the agent was sent, and what is open at the end. Nothing real is touched: the clock is a fake one.
//   node test/speak-replay.js [test/fixtures/speak-japan.json] [--off search,parts,claude,correct]
// A new recording from the app's own log: node test/speak-replay.js --log app.log --from 1798363155 --to 1798363193 --out test/fixtures/x.json
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Ahead } from "../src/agent/live/ahead.js";
import { placesIn } from "../src/agent/live/places.js";
import { Live } from "../src/agent/live/live.js";
import { planPart } from "../src/agent/live/plan.js";
import { instantPlan } from "../src/agent/instant.js";

const APPS = ["Safari", "Notes", "Chess", "Maps", "Calculator", "TextEdit"], find = (n) => APPS.find((a) => a.toLowerCase() === String(n).toLowerCase().trim()) ?? null;
const plan = (t, at) => planPart(t, at, { plan: (x) => instantPlan(x, { find, os: "darwin" }) });
const tick = () => new Promise((r) => setImmediate(r));

/** The lines of the app's log ("1798363166.870 heard …") as [ms, words], the last one said to its end. */
export function fromLog(text, from, to) {
  const rows = text.split("\n").map((l) => /^(\d+\.\d+) heard (.*)$/.exec(l)).filter((m) => m && +m[1] >= from && +m[1] <= to && m[2].trim());
  return rows.map((m) => [Math.round((+m[1] - +rows[0][1]) * 1000), m[2].trim()]).filter((r, i, all) => !i || r[1] !== all[i - 1][1]);
}

/** Plays [ms, words, { quiet }] and returns { did: [{ at, call | undo | agent | told }], open, end }. `agentMs`: how long the agent needs to begin. */
export async function replay(steps, { off = [], endAfter = 50, slowMs = 150, readMs = 2000, understandMs = 0, make = null } = {}) {
  let now = 0;
  const timers = [], did = [], tabs = [];
  const clock = { setTimeout: (fn, ms = 0) => { const t = { at: now + ms, fn, unref() {} }; timers.push(t); return t; }, clearTimeout: (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); } };
  const settle = async () => { for (let i = 0; i < 12; i++) await tick(); };
  const to = async (ms) => { for (;;) { const t = timers.filter((x) => x.at <= ms).sort((a, b) => a.at - b.at)[0]; if (!t) break; now = Math.max(now, t.at); timers.splice(timers.indexOf(t), 1); t.fn(); await settle(); } now = Math.max(now, ms); };
  const act = async (calls, words) => {
    await new Promise((ok) => clock.setTimeout(ok, slowMs));
    did.push({ at: now, words, calls });
    for (const c of calls) if (c.args?.url) tabs.push(c.args.url);
    return { ok: true, text: `did ${words}`, undo: async () => { did.push({ at: now, undo: words }); for (const c of calls) { const i = tabs.indexOf(c.args?.url); if (i >= 0) tabs.splice(i, 1); } return { ok: true }; } };
  };
  const agent = (words, context) => {
    let read = now + readMs; // so long the agent is at each message
    const run = { result: null, unread: () => now < read, id: "r", stats: { tool_calls: 0 }, steer: (text) => did.push({ at: now, told: text }), partial: (text, o = {}) => { read = now + readMs; did.push({ at: now, partial: text, ...o }); return true; }, turn() { did.push({ at: now, turn: true }); }, stop() { did.push({ at: now, stopped: true }); } };
    did.push({ at: now, agent: words, context });
    return run;
  };
  const understand = understandMs ? { known: new Map(), peek(w) { return this.known.get(w); }, read(w) { return new Promise((ok) => clock.setTimeout(() => { this.known.set(w, null); ok({ parts: [] }); }, understandMs)); } } : null;
  const ahead = off.includes("search") ? null : new Ahead({ ...(!off.includes("places") && { places: (text) => placesIn(text, planPart) }), act, now: () => now, timers: clock });
  const live = new Live({ plan, act, agent, ahead, understand, now: () => now, timers: clock, ...make?.({ now: () => now, timers: clock, off }) });
  for (const [ms, text, o = {}] of steps) { await to(ms); live.heard("t", text, o); await settle(); }
  const last = steps.at(-1)[0];
  await to(last + endAfter);
  const take = live.takes.get("t"), end = live.settle(steps.at(-1)[1]);
  await settle(); await to(last + 6000); await settle();
  return { did, tabs, end, last, take, live, note: end?.note?.() ?? take?.agentNote ?? "" };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : null; };
  if (arg("log")) {
    const steps = fromLog(readFileSync(arg("log"), "utf8"), +arg("from"), +arg("to"));
    writeFileSync(arg("out"), `[\n${steps.map((s) => JSON.stringify(s)).join(",\n")}\n]\n`);
    console.log(`${steps.length} readings`);
  } else {
    const file = process.argv[2]?.endsWith(".json") ? process.argv[2] : fileURLToPath(new URL("fixtures/speak-japan.json", import.meta.url));
    const steps = JSON.parse(readFileSync(file, "utf8")), r = await replay(steps, { off: (arg("off") ?? "").split(",").filter(Boolean), understandMs: 800 });
    const said = steps.find(([, t]) => /euro to yen rate/i.test(t))?.[0] ?? 0, s = (ms) => (ms / 1000).toFixed(2);
    for (const d of r.did) console.log(`${s(d.at).padStart(6)} s  ${d.undo ? `closes ${d.undo}` : d.agent ? `the agent begins: ${d.agent}` : d.told ? `told: ${d.told}` : d.partial !== undefined ? `partial${d.final ? " (final)" : ""}: ${d.partial}` : d.turn ? "the agent is broken off" : d.stopped ? "the agent is stopped" : `${d.calls.map((c) => c.name).join(", ")}: ${d.words}`}`);
    const first = r.did.find((d) => d.calls), sent = r.did.filter((d) => d.agent || d.told || d.partial !== undefined);
    console.log(`\nsentence over at ${s(r.last)} s; "euro to yen rate" at ${s(said)} s; first search ${first ? `${s(first.at - said)} s after it, ${s(r.last - first.at)} s before the end` : "none"}; ${sent.length} messages to the agent, the first ${sent[0] ? `${s(sent[0].at)} s in` : "never"}\nopen at the end:\n${r.tabs.map((t) => `  ${decodeURIComponent(new URL(t).searchParams.get("q") ?? t)}`).join("\n")}`);
  }
}
