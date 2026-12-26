// How much thinking does Claude need as Jarvis's brain? The same requests with less and with more of it, against a pretended Mac: nothing on
// the screen, no voice. Measures when the first step could begin, when everything was over, and whether it was right.
//   node bench/think/run.mjs [rounds]
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hiddenArgs, userLine } from "../../src/channel/claude-hidden.js";
import { StepReader } from "../../src/fast/feed.js";
import { fastTools } from "../../src/fast/tools.js";

const ROUNDS = Number(process.argv[2] ?? 2), MODEL = process.env.MODEL ?? "claude-sonnet-5-6", LONGEST = 90_000;
const WAYS = [["medium", "medium", {}], ["medium, no thinking between steps", "medium", { DISABLE_INTERLEAVED_THINKING: "1" }], ["low", "low", {}], ["low, no thinking between steps", "low", { DISABLE_INTERLEAVED_THINKING: "1" }]];
const NATIONS = { vancouver: 82, sochi: 88, pyeongchang: 92, beijing: 91 };
const FORM = { "First name": "Ada", "Last name": "Berger", City: "Lyon", Street: "Rue Bugeaud 12", Postcode: "69006", Phone: "0472000000", Job: "gardener", Employer: "City of Lyon", Pets: "two cats", Smoker: "no", "Move-in date": "1 March", Rent: "650" };
const form = (f) => `0 standard window Flat share questionnaire\n\t1 HTML content\n${Object.keys(FORM).map((k, i) => `\t\t${i + 2} text field Description: ${k}${f[k] ? `, Value: ${f[k]}` : ""}`).join("\n")}\n\t\t20 button Send`;
const all = (args) => JSON.stringify(args);
/** ask: what the user says; act(name, args, state): what the pretended Mac answers; right(state). */
const TASKS = {
  pages: { ask: "Open the Wikipedia pages of the Winter Olympics in Vancouver, Sochi, Pyeongchang and Beijing, each one in its own tab. Then write a note called Bench Olympics that says for each one how many nations took part.",
    act: (n, a, s) => { const t = all(a); if (/note/.test(n) || /Bench Olympics/.test(t)) { s.note = (s.note ?? "") + t; return "ok: the note is there"; } const at = Object.keys(NATIONS).filter((k) => new RegExp(k.replace("pyeongchang", "p.eongchang|2018"), "i").test(t) || t.includes({ vancouver: "2010", sochi: "2014", beijing: "2022" }[k] ?? "2018")); s.seen = [...new Set([...(s.seen ?? []), ...at])]; return `all ${a.steps?.length ?? 1} steps done\n${at.map((k) => `read: ${k} Winter Olympics, Nations: ${NATIONS[k]}, Events: 9${k.length}`).join("\n")}\nscreen of Safari now:\n0 standard window Winter Olympics\n\t1 HTML content\n\t\t2 text Nations ${NATIONS[at.at(-1)] ?? ""}`; },
    right: (s) => Object.values(NATIONS).every((v) => s.note?.includes(String(v))) },
  form: { ask: `Fill in this form for me: ${Object.entries(FORM).map(([k, v]) => `${k.toLowerCase()} ${v}`).join(", ")}. Don't send it.`, screen: () => form({}),
    act: (n, a, s) => { s.f ??= {}; for (const x of a.steps ?? []) if (x.type != null) { const k = Object.keys(FORM).find((f, i) => String(x.into ?? s.at ?? "").toLowerCase() === f.toLowerCase() || Number(x.into ?? s.at) === i + 2); if (k) s.f[k] = String(x.type); } else if (x.press != null) { s.at = x.press; if (/^send$/i.test(x.press) || x.press === 20) s.sent = true; } return `all ${a.steps?.length ?? 1} steps done\nscreen of Safari now:\n${form(s.f)}`; },
    right: (s) => !s.sent && Object.entries(FORM).every(([k, v]) => s.f?.[k]?.toLowerCase() === v.toLowerCase()) },
  table: { ask: "Make a table in Numbers called Bench planets with the four inner planets, how wide each is in kilometres and how many moons it has, and a row under it with all the moons together.",
    act: (n, a, s) => { s.t = (s.t ?? "") + all(a); return n === "act" || n === "observe" ? "all steps done\nscreen of Numbers now:\n0 standard window Bench planets" : "ok: the table is there, rows: Mercury, Venus, Earth, Mars, total"; },
    right: (s) => ["4,?87", "12,?10", "12,?7", "6,?7"].every((x) => new RegExp(x).test(s.t ?? "")) && /3|SUM/.test(s.t) },
  number: { ask: "Find the phone number of the Hotel Lutetia on its own website and put it at the end of my note Bench travel.",
    act: (n, a, s) => { const t = all(a); if (/note|Bench travel/i.test(n + t) && /4954/.test(t.replace(/\D/g, ""))) { s.done = true; return "ok: added"; } if (n === "notes") return "ok: Bench travel: Paris, 3 nights"; return `all ${a.steps?.length ?? 1} steps done\nscreen of Safari now:\n0 standard window Hotel Lutetia\n\t1 HTML content\n\t\t2 link Rooms\n\t\t3 link Contact\n\t\t4 text 45 Boulevard Raspail, Paris\n\t\t5 text +33 1 49 54 46 00`; },
    right: (s) => !!s.done },
  board: { ask: "Play this game of 2048 for me: make the next six moves you find best, then tell me the highest tile.", screen: (s) => `0 standard window 2048\n\t1 HTML content\n\t\t2 text Score 0\n\t\t3 text board, rows from the top: 2 0 0 2 / 0 4 0 0 / 2 0 8 0 / 4 2 2 16`,
    act: (n, a, s) => { s.keys = [...(s.keys ?? []), ...(a.steps ?? []).flatMap((x) => x.keys ? Array(x.repeat ?? 1).fill([x.keys].flat().join(" ").split(" ")).flat() : x.key ? Array(x.repeat ?? 1).fill(x.key) : [])]; return `all steps done\nscreen of Safari now:\n0 standard window 2048\n\t1 HTML content\n\t\t2 text Score ${4 * s.keys.length}\n\t\t3 text board, rows from the top: 0 0 0 2 / 0 0 4 4 / 0 2 8 4 / 2 4 4 16`; },
    right: (s) => (s.keys?.length ?? 0) >= 6 },
};

/** The pretended Mac: the same tools as the real one, answers out of the task. */
function pretend() {
  const at = { task: null, state: {} };
  const server = createServer(async (req, res) => {
    if (req.method !== "POST") return res.writeHead(405).end();
    let b = ""; for await (const c of req) b += c;
    const m = JSON.parse(b), send = (result) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
    if (m.id === undefined) return res.writeHead(202).end();
    if (m.method === "initialize") return send({ protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "bench", version: "1" } });
    if (m.method === "tools/list") return send({ tools: fastTools() });
    if (m.method !== "tools/call") return send({});
    const { name, arguments: a = {} } = m.params;
    const say = a.say ?? (name === "reply" ? a.text : null); if (say) at.state.said = say;
    const text = name === "reply" ? "Shown to the user." : name === "observe" && at.task.screen ? `screen of Safari now:\n${at.task.screen(at.state)}` : at.task.act(name, a, at.state);
    return send({ content: [{ type: "text", text: a.say && name !== "reply" ? `${text}\nShown to the user.` : text }] });
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ at, server, url: `http://127.0.0.1:${server.address().port}/hand` })));
}

async function way([label, effort, env]) {
  const mac = await pretend(), dir = mkdtempSync(join(tmpdir(), "think-")), config = join(dir, "mcp.json");
  writeFileSync(config, JSON.stringify({ mcpServers: { jarvis: { type: "http", url: mac.url, alwaysLoad: true } } }));
  const { ANTHROPIC_API_KEY: _k, ...clean } = process.env;
  const c = spawn("claude", hiddenArgs(config, { model: MODEL, effort }), { cwd: dir, env: { ...clean, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING: "1", DISABLE_AUTOUPDATER: "1", ...env }, stdio: ["pipe", "pipe", "ignore"] });
  let buf = "", on = () => {}; const rows = [];
  c.stdout.setEncoding("utf8").on("data", (d) => { buf += d; for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) { try { on(JSON.parse(buf.slice(0, i))); } catch { /* no line of ours */ } } });
  for (let r = 0; r < ROUNDS; r++) for (const [name, task] of Object.entries(TASKS)) {
    Object.assign(mac.at, { task, state: {} });
    const t0 = Date.now(), row = { way: label, name, first: null, calls: 0 };
    let reader = null;
    const begun = () => { row.first ??= Date.now() - t0; };
    await new Promise((ok) => {
      const late = setTimeout(() => { row.late = true; ok(); }, LONGEST);
      on = (e) => {
        const s = e.type === "stream_event" ? e.event : null;
        if (s?.type === "content_block_start" && s.content_block?.type === "tool_use") reader = /__act$/.test(s.content_block.name) ? new StepReader({ onStep: begun }) : null;
        if (s?.delta?.type === "input_json_delta" && reader) try { reader.push(s.delta.partial_json); } catch { reader = null; }
        if (e.type === "assistant") for (const b of e.message.content) if (b.type === "tool_use") { row.calls++; begun(); }
        if (e.type === "result") { Object.assign(row, { over: Date.now() - t0, tokens: e.usage?.output_tokens, right: task.right(mac.at.state) }); clearTimeout(late); ok(); }
      };
      c.stdin.write(userLine({ type: "task", run_id: `b${r}${name}`, text: `${task.ask}${task.screen ? `\n\n[In front: Safari]\n${task.screen({})}` : ""}` }));
    });
    rows.push(row);
    if (process.env.SHOW && !row.right) console.log(label, name, JSON.stringify(mac.at.state).slice(0, 500));
  }
  c.kill(); mac.server.close();
  return rows;
}

const rows = (await Promise.all(WAYS.map(way))).flat(), mid = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
for (const [label] of WAYS) {
  const mine = rows.filter((r) => r.way === label);
  console.log(`${label}: right ${mine.filter((r) => r.right).length}/${mine.length}, first step after ${(mid(mine.map((r) => r.first)) / 1000).toFixed(1)} s (middle), all over after ${(mid(mine.map((r) => r.over)) / 1000).toFixed(1)} s, calls ${mine.reduce((n, r) => n + r.calls, 0)}, words written ${mine.reduce((n, r) => n + (r.tokens ?? 0), 0)}`);
  for (const n of Object.keys(TASKS)) console.log(`   ${n}: ${mine.filter((r) => r.name === n).map((r) => `${r.right ? "right" : "WRONG"} ${(r.first / 1000).toFixed(1)}/${((r.over ?? LONGEST) / 1000).toFixed(1)} s`).join(", ")}`);
}
process.exit(0);
