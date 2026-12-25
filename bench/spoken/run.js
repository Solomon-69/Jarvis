// The same spoken tasks for every brain, for the blue pointer on and off, and for another app with the same service (OpenSkydive).
// Each sentence is sent word by word, as the app does while a person talks (`--gap` ms a word), then whole. Counted from the last word: the
// first step anyone can see, the end, and whether the result is really there: files, and windows read through the helper, never the answer
// alone. Everything is made in a folder of its own, which is emptied before every task.
//   node bench/spoken/run.js [--port 18950] [--name "Sonnet 5.6"] [--rounds 2] [--set skills] [--wording 1] [--only trip,boats] [--out results.jsonl]
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { TASKS as EVERYDAY } from "./everyday.js";
import { DIR, sh, wait } from "./scene.js";
import { TASKS as SKILLS, tidy } from "./skills.js";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const PORT = arg("port", "18950"), NAME = arg("name", "Jarvis"), ROUNDS = Number(arg("rounds", 1)), GAP = Number(arg("gap", 330)), ONLY = arg("only", "")?.split(",").filter(Boolean), OUT = arg("out", "");
const TASKS = arg("set", "everyday") === "skills" ? SKILLS : EVERYDAY, WORDING = Number(arg("wording", 0));
const LIMIT = 75_000, BASE = `http://127.0.0.1:${PORT}`;
const post = (p, b) => fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json()).catch(() => ({}));
async function run(id) {
  const t = TASKS[id];
  rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true });
  await t.set(); await wait(300);
  const stop = new AbortController(), seen = { first: null, tools: 0 };
  const events = await fetch(`${BASE}/events`, { signal: stop.signal });
  const said = [t.say].flat()[WORDING] ?? [t.say].flat()[0], words = said.split(" "), take = `t${Date.now()}`;
  for (let i = 1; i <= words.length; i++) { await post("/agent/early", { take, text: words.slice(0, i).join(" ") }); await wait(GAP); }
  const t0 = Date.now();
  let id_ = null, held = [];
  const end = (async () => {
    let b = "";
    for await (const c of events.body.pipeThrough(new TextDecoderStream())) {
      b += c; const parts = b.split("\n\n"); b = parts.pop();
      for (const x of parts) {
        let e; try { e = JSON.parse(x.split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).join("")); } catch { continue; }
        if (id_ === null) { held.push([e, Date.now()]); continue; }
        for (const [h, at] of [...held.splice(0), [e, Date.now()]]) {
          if (h.run_id !== id_) continue;
          if (h.type === "tool" && h.state === "started") { seen.tools++; seen.first ??= at - t0; }
          if (h.type === "final") return { text: String(h.text ?? ""), ok: h.ok, ms: at - t0 };
        }
      }
    }
  })().catch(() => null);
  id_ = (await post("/agent", { instruction: said, take, thread: "new" })).run_id ?? "";
  if (t.then) wait(t.then.after).then(() => post("/agent/steer", { run_id: id_, text: t.then.say }));
  const e = await Promise.race([end, wait(LIMIT).then(() => null)]);
  stop.abort();
  if (!e) await post("/agent/stop", {});
  await wait(400);
  const right = await Promise.resolve(t.right(e?.text ?? "")).catch(() => false);
  await tidy();
  return { name: NAME, task: id, right: !!right, first_ms: seen.first, ms: e?.ms ?? LIMIT, tools: seen.tools, text: (e?.text ?? "not finished").slice(0, 160) };
}

/** The same task through the installed app's own ears: a recording made here (never played) goes in where the microphone's sound would. */
async function hear(id) {
  const t = TASKS[id], said = join("/tmp", `jarvis-spoken-${process.pid}`), LEAD = 16_000;
  await sh("/usr/bin/say", ["-v", VOICE, "-r", "175", "-o", `${said}.aiff`, `Hey Jarvis, ${[t.say].flat()[WORDING]}.`]);
  await sh("/opt/homebrew/bin/ffmpeg", ["-v", "error", "-y", "-i", `${said}.aiff`, "-af", "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse", "-ar", "16000", "-ac", "1", `${said}-bare.wav`]);
  const long = Number((await sh("/opt/homebrew/bin/ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", `${said}-bare.wav`])).stdout) * 1000;
  await sh("/opt/homebrew/bin/ffmpeg", ["-v", "error", "-y", "-i", `${said}-bare.wav`, "-af", `adelay=${LEAD},apad=pad_dur=100`, "-ar", "16000", "-ac", "1", `${said}.wav`]);
  await sh("/usr/bin/pkill", ["-x", "Jarvis"]).catch(() => {}); await wait(1500);
  rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true });
  await t.set(); rmSync(`${said}.log`, { force: true });
  await sh("/usr/bin/open", ["-g", "-a", "/Applications/Jarvis.app", "--env", `OPENSKYDIVE_MIC_FILE=${said}.wav`, "--env", `OPENSKYDIVE_VOICE_LOG=${said}.log`]);
  const from = Date.now();
  let res = null;
  while (!res && Date.now() - from < 14_000) { res = await fetch(`${BASE}/events`).catch(() => null); if (!res) await wait(150); }
  const seen = []; let last = Date.now();
  (async () => { let b = ""; for await (const c of res.body.pipeThrough(new TextDecoderStream())) { b += c; const p = b.split("\n\n"); b = p.pop(); for (const x of p) { try { const e = JSON.parse(x.split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).join("")); seen.push({ e, at: Date.now() }); last = Date.now(); } catch { /* a comment line */ } } } })().catch(() => {});
  // The recording starts with the app's microphone; the app writes down when.
  let began = null;
  while (began === null && Date.now() - from < 20_000) { const m = /mic file ([\d.]+)/.exec(existsSync(`${said}.log`) ? readFileSync(`${said}.log`, "utf8") : ""); if (m) began = Number(m[1]) * 1000; else await wait(100); }
  const t0 = (began ?? from) + LEAD + long, over = () => seen.some((s) => s.e.type === "final" && s.at > t0 - 200) && Date.now() - last > 3500;
  while (Date.now() < t0 + LIMIT && !over()) await wait(200);
  const starts = seen.filter((s) => s.e.type === "tool" && s.e.state === "started" && s.at > t0 - long), end = seen.filter((s) => s.e.type === "final").at(-1);
  const answer = seen.filter((s) => s.e.type === "final").map((s) => s.e.text).join(" ");
  const right = await Promise.resolve(t.right(answer)).catch(() => false);
  return { name: `${NAME} (spoken)`, task: id, right: !!right, first_ms: starts.length ? starts[0].at - t0 : null, ms: end ? end.at - t0 : LIMIT, tools: starts.length, text: String(end?.e.text ?? "not finished").slice(0, 160) };
}

const SPOKEN = process.argv.includes("--spoken"), VOICE = arg("voice", "Samantha");
const ids = ONLY?.length ? ONLY : Object.keys(TASKS), rows = [];
for (let r = 0; r < ROUNDS; r++) for (const id of ids) {
  const row = await (SPOKEN ? hear : run)(id); rows.push(row);
  if (OUT) appendFileSync(OUT, JSON.stringify(row) + "\n");
  console.log(`${row.right ? "right" : "WRONG"} ${id.padEnd(9)} first ${((row.first_ms ?? NaN) / 1000).toFixed(1)} s  end ${(row.ms / 1000).toFixed(1)} s  ${row.tools} steps  ${row.text.slice(0, 110).replace(/\n/g, " ")}`);
}
const mid = (a) => a.filter((v) => v !== null).sort((x, y) => x - y)[Math.floor(a.length / 2)];
console.log(`${NAME}: ${rows.filter((r) => r.right).length} of ${rows.length} right, first step ${(mid(rows.map((r) => r.first_ms)) / 1000).toFixed(1)} s, end ${(mid(rows.map((r) => r.ms)) / 1000).toFixed(1)} s (middle value)`);
if (SPOKEN) { await sh("/usr/bin/pkill", ["-x", "Jarvis"]).catch(() => {}); await wait(1500); await sh("/usr/bin/open", ["-g", "-a", "/Applications/Jarvis.app"]); } // its real microphone again
process.exit(0);
