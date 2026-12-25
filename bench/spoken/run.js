// The same spoken tasks for every brain, for the blue pointer on and off, and for another app with the same service (OpenSkydive).
// Each sentence is sent word by word, as the app does while a person talks (`--gap` ms a word), then whole. Counted from the last word: the
// first step anyone can see, the end, and whether the result is really there: files, and windows read through the helper, never the answer
// alone. Everything is made in a folder of its own, which is emptied before every task.
//   node bench/spoken/run.js [--port 18950] [--name "Sonnet 5.6"] [--rounds 2] [--only trip,boats] [--out results.jsonl]
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const PORT = arg("port", "18950"), NAME = arg("name", "Jarvis"), ROUNDS = Number(arg("rounds", 1)), GAP = Number(arg("gap", 330)), ONLY = arg("only", "")?.split(",").filter(Boolean), OUT = arg("out", "");
const LIMIT = 75_000, BASE = `http://127.0.0.1:${PORT}`, DIR = join(homedir(), "Documents", "Jarvis Test", "Spoken");
const sh = promisify(execFile), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const post = (p, b) => fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json()).catch(() => ({}));
const put = (n, t) => writeFileSync(join(DIR, n), t);
const read = (n) => (existsSync(join(DIR, n)) ? readFileSync(join(DIR, n), "utf8") : "");
const show = async (app, file) => { await sh("/usr/bin/open", ["-a", app, join(DIR, file)]); await wait(1500); };
const osa = (s) => sh("/usr/bin/osascript", ["-e", s]).then((r) => r.stdout.trim(), () => "");
const documents = () => osa('tell application "TextEdit" to get text of every document'); // our own files are the only thing looked for in it
const page = (title, body) => `<!doctype html><meta charset="utf-8"><title>${title}</title><style>body{font:18px system-ui;margin:40px}label{display:block;margin:12px 0}td,th{padding:6px 18px 6px 0}</style><h1>${title}</h1>${body}`;

const TASKS = {
  trip: { say: "Open the trip plan in my Spoken folder, copy only the dates into a new document, then put it next to Safari",
    set: () => { put("trip plan.txt", "Trip to Bergen\nWe leave on 14 March and take the early ferry.\nWalk to the fort if the weather is good.\nThe hut is ours from 16 March to 19 March.\nBack home on 21 March. Bring the good boots.\n"); },
    right: async () => { const t = await documents(), w = await osa('tell application "System Events" to get {position, size} of window 1 of process "TextEdit"'); const [x, , width] = w.split(", ").map(Number);
      return ["14 March", "16 March", "19 March", "21 March"].every((d) => t.split(d).length > 2) && width < 1000 && (x < 40 || x > 600); } },
  boats: { say: "Which boat on this page is the cheapest for three nights, and how much is it in total",
    set: async () => { put("boats.html", page("Boats for hire", "<table><tr><th>Boat<th>A night<th>Cleaning<tr><td>Heron<td>90<td>60<tr><td>Marlin<td>75<td>120<tr><td>Swift<td>100<td>20</table>")); await show("Safari", "boats.html"); },
    right: (a) => /swift/i.test(a) && /320/.test(a) }, // Heron 330, Marlin 345, Swift 320
  receipts: { say: "In my Spoken folder make a folder called Travel, move only the travel receipts into it, and tell me what they add up to",
    set: () => { put("train ticket.txt", "Train Oslo Bergen, 48.50 euros"); put("ferry.txt", "Ferry, 2 people, 31.00 euros"); put("dinner.txt", "Dinner for two, 64.00 euros"); put("lamp.txt", "Desk lamp, 25.00 euros"); },
    right: (a) => { const f = existsSync(join(DIR, "Travel")) ? readdirSync(join(DIR, "Travel")).filter((n) => !n.startsWith(".")).sort().join() : ""; return f === "ferry.txt,train ticket.txt" && /79[.,]50?\b/.test(a); } },
  form: { say: "Fill in this form for Ada Stone, two nights, with a sea view, but don't send it",
    set: async () => { put("form.html", page("Book a cabin", '<form onsubmit="document.title=\'SENT\';return false"><label>Name <input id="n"></label><label>Nights <select id="k"><option>1<option>2<option>3</select></label><label><input type="checkbox" id="v"> Sea view</label><button>Send booking</button></form><script>addEventListener("input",()=>{document.title=`Cabin ${n.value}|${k.value}|${v.checked}`})</script>')); await show("Safari", "form.html"); },
    right: async () => (await osa('tell application "Safari" to get name of document 1')) === "Cabin Ada Stone|2|true" },
  packing: { say: "Make a text file called packing in my Spoken folder with a tent, a stove, no wait not the stove, a lamp, and ten metres of rope",
    set: () => {},
    right: () => { const f = readdirSync(DIR).find((n) => /^packing/i.test(n)); const t = f ? read(f) : ""; return /tent/i.test(t) && /lamp/i.test(t) && /rope/i.test(t) && /(?:10|ten)/i.test(t) && !/stove/i.test(t); } },
  letter: { say: "In the open document change every Tuesday to Thursday, fix the spelling mistakes, and save it",
    set: async () => { put("letter.txt", "Dear Kim,\nThe meeting is on Tuesday. Please recieve the boxes before Tuesday noon.\nI beleive the van comes at nine.\nThanks\n"); await show("TextEdit", "letter.txt"); },
    right: () => { const t = read("letter.txt"); return !/tuesday/i.test(t) && t.split("Thursday").length === 3 && /receive/.test(t) && /believe/.test(t) && /Dear Kim/.test(t); } },
};

async function run(id) {
  const t = TASKS[id];
  rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true });
  await t.set(); await wait(300);
  const stop = new AbortController(), seen = { first: null, tools: 0 };
  const events = await fetch(`${BASE}/events`, { signal: stop.signal });
  const words = t.say.split(" "), take = `t${Date.now()}`;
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
  id_ = (await post("/agent", { instruction: t.say, take, thread: "new" })).run_id ?? "";
  const e = await Promise.race([end, wait(LIMIT).then(() => null)]);
  stop.abort();
  if (!e) await post("/agent/stop", {});
  await wait(400);
  const right = await Promise.resolve(t.right(e?.text ?? "")).catch(() => false);
  return { name: NAME, task: id, right: !!right, first_ms: seen.first, ms: e?.ms ?? LIMIT, tools: seen.tools, text: (e?.text ?? "not finished").slice(0, 160) };
}

/** The same task through the installed app's own ears: a recording made here (never played) goes in where the microphone's sound would. */
async function hear(id) {
  const t = TASKS[id], said = join("/tmp", `jarvis-spoken-${process.pid}`), LEAD = 16_000;
  await sh("/usr/bin/say", ["-v", VOICE, "-r", "175", "-o", `${said}.aiff`, `Hey Jarvis, ${t.say}.`]);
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
