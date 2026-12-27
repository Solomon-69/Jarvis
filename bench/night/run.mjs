// The 30 fixed requests of the night of 27 December 2026, on a pretended Mac: how long Jarvis's Claude thinks, and whether it is right.
//   node bench/night/run.mjs <name> '<[{"label","model","effort","env"}]>' [rounds] [only,these]   -> bench/night/results/<name>.json
import { spawn } from "node:child_process"; import { createServer } from "node:http"; import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join, dirname } from "node:path"; import { fileURLToPath } from "node:url";
import { hiddenArgs, userLine, RENEW_TOKENS } from "../../src/channel/claude-hidden.js"; import { StepReader } from "../../src/fast/feed.js"; import { fastTools } from "../../src/fast/tools.js";
import { TASKS } from "../brains/tasks.js"; import { HARD } from "./hard.js"; import { Mac, NOW } from "./mac.js";

const [name, waysJson, rounds = "1", only = ""] = process.argv.slice(2), WAYS = JSON.parse(waysJson), LONGEST = 150_000;
const EASY = [
  { id: "dark", say: "Switch to dark mode please", check: (m) => (/dark/i.test(m.all) ? [] : ["dark"]) },
  { id: "capital", say: "What is the capital of Slovenia?", check: (m) => (/Ljubljana/i.test(m.said) ? [] : ["answer"]) },
  { id: "note", say: "Make a note that says the bins go out on Thursday", check: (m) => (/bins/i.test(m.notesText) ? [] : ["note"]) },
  { id: "timer", say: "Remind me tomorrow at nine to call the dentist", check: (m) => (m.reminders.some((r) => r.due_date === "2026-12-26" && /0?9:00/.test(r.due_time)) ? [] : ["reminder"]) },
  { id: "sum", say: "What is 17 percent of 2,340?", check: (m) => (/397[.,]8/.test(m.said) ? [] : ["answer"]) },
];
const middle = TASKS.map((t) => ({ ...t, check: (m) => t.check(m.w, m.said) }));
const ALL = [...EASY, ...middle, ...HARD].filter((t) => !only || only.split(",").includes(t.id));

async function way({ label, model = "claude-sonnet-5-6", effort = "medium", env = {}, drop = [] }) {
  let mac = null, c = null, on = () => {};
  const server = createServer(async (req, res) => {
    if (req.method !== "POST") return res.writeHead(405).end();
    let b = ""; for await (const x of req) b += x;
    const m = JSON.parse(b), send = (result) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
    if (m.id === undefined) return res.writeHead(202).end();
    if (m.method === "initialize") return send({ protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "jarvis", version: "1" } });
    if (m.method === "tools/list") return send({ tools: fastTools().filter((t) => !drop.includes(t.name)) });
    if (m.method !== "tools/call") return send({});
    let text; try { text = mac.run(m.params.name, m.params.arguments ?? {}); } catch (e) { text = `error: ${e.message}`; }
    send({ content: [{ type: "text", text }] });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const dir = mkdtempSync(join(tmpdir(), "night-")), config = join(dir, "mcp.json");
  writeFileSync(config, JSON.stringify({ mcpServers: { jarvis: { type: "http", url: `http://127.0.0.1:${server.address().port}/hand`, alwaysLoad: true } } }));
  const { ANTHROPIC_API_KEY: _k, CLAUDECODE: _c, CLAUDE_CODE_CHILD_SESSION: _d, CLAUDE_CODE_SESSION_ID: _s, CLAUDE_CODE_ENTRYPOINT: _e, ...clean } = process.env;
  const start = async () => { c?.kill(); let buf = ""; c = spawn("claude", hiddenArgs(config, { model, effort }), { cwd: dir, env: { ...clean, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING: "1", DISABLE_AUTOUPDATER: "1", ...env }, stdio: ["pipe", "pipe", "pipe"] });
    c.stderr.on("data", (d) => { if (process.env.SHOW) console.log(label, String(d).slice(0, 300)); });
    c.stdout.setEncoding("utf8").on("data", (d) => { buf += d; for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) { try { on(JSON.parse(buf.slice(0, i))); } catch (e) { if (!(e instanceof SyntaxError)) console.log(e.message); } } });
    await new Promise((r) => setTimeout(r, 3500)); };
  await start(); const rows = [];
  for (let r = 0; r < +rounds; r++) for (const t of ALL) {
    mac = new Mac(t); const t0 = Date.now(), row = { label, id: t.id, round: r, word: null, act: null, waits: [], steps: 0, read: 0, kept: 0, wrote: 0 }; let reader = null, asked = Date.now(), waiting = true;
    const begun = () => { row.act ??= Date.now() - t0; };
    const screen = `<screen app="com.apple.Safari">\n${mac.screen()}\n</screen>`;
    await new Promise((ok) => {
      const late = setTimeout(() => { row.late = true; ok(); }, LONGEST);
      on = (e) => { const s = e.type === "stream_event" ? e.event : null;
        if (s?.type === "message_start") { waiting = true; row.steps++; const u = s.message?.usage ?? {}; row.kept += u.cache_read_input_tokens ?? 0; row.read += (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0); }
        if (s?.type === "content_block_start" && s.content_block?.type === "thinking") row.thought = (row.thought ?? 0) + 1;
        if (s?.type === "content_block_delta" && (s.delta.type === "text_delta" || s.delta.type === "input_json_delta") && waiting) { waiting = false; row.word ??= Date.now() - t0; row.waits.push(Date.now() - asked); }
        if (s?.type === "content_block_start" && s.content_block?.type === "tool_use") reader = /__act$/.test(s.content_block.name) ? new StepReader({ onStep: begun }) : null;
        if (s?.delta?.type === "input_json_delta" && reader) try { reader.push(s.delta.partial_json); } catch { reader = null; }
        if (s?.type === "message_delta") row.wrote += s.usage?.output_tokens ?? 0;
        if (e.type === "assistant" && e.message.content.some((b) => b.type === "tool_use")) begun();
        if (e.type === "user") asked = Date.now();
        if (e.type === "result") { clearTimeout(late); row.over = Date.now() - t0; row.cost = e.total_cost_usd; if (e.is_error) row.error = String(e.result).slice(0, 200); else if (!mac.said) mac.said = String(e.result ?? ""); ok(); } };
      c.stdin.write(userLine({ type: "task", run_id: `n${r}${t.id}`, text: `${screen}\n\nIt is ${NOW}.\n${t.say}` }));
    });
    let wrong; try { wrong = t.check(mac, mac.said); } catch (e) { wrong = [e.message]; }
    row.right = !wrong.length && !row.late && !row.error; row.wrong = wrong; if (!row.right || process.env.KEEP) row.calls = JSON.stringify(mac.calls).slice(0, 2500); rows.push(row);
    if (process.env.SHOW) console.log(label, t.id, row.right ? "right" : `WRONG ${wrong.join(", ")} ${row.error ?? ""}`, row.steps, "steps", row.word, row.act, row.over);
    if (row.late || row.read / Math.max(1, row.steps) > RENEW_TOKENS) await start();
  }
  c.kill(); server.close(); return rows;
}
const q = (a, f) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * f))] : 0; }, S = (x) => (x / 1000).toFixed(1);
const rows = (await Promise.all(WAYS.map(way))).flat(), out = join(dirname(fileURLToPath(import.meta.url)), "results"); mkdirSync(out, { recursive: true }); writeFileSync(join(out, `${name}.json`), JSON.stringify(rows));
for (const { label } of WAYS) { const m = rows.filter((r) => r.label === label), f = (k) => [0.5, 0.9, 0.99].map((x) => S(q(m.map((r) => (r.over == null && k === "over" ? LONGEST : r[k])), x))).join("/"), sum = (k) => m.reduce((n, r) => n + (r[k] ?? 0), 0);
  console.log(`${label}: right ${m.filter((r) => r.right).length}/${m.length} | end ${f("over")} s | first word ${f("word")} | first action ${f("act")} | all ${S(sum("over"))} s | steps ${sum("steps")} (${q(m.map((r) => r.steps), 0.5)}/${q(m.map((r) => r.steps), 0.9)}) | wait per step ${S(q(m.flatMap((r) => r.waits), 0.5))}/${S(q(m.flatMap((r) => r.waits), 0.9))} | read per step ${Math.round(sum("read") / sum("steps"))}, kept ${Math.round((100 * sum("kept")) / sum("read"))} % | written ${sum("wrote")} | thought in ${sum("thought")}`);
  console.log(`   wrong: ${m.filter((r) => !r.right).map((r) => `${r.id} (${r.wrong.join(", ")}${r.error ? ` ${r.error}` : ""}${r.late ? " late" : ""})`).join("; ") || "none"}`); }
process.exit(0);
