// How long Claude thinks between the answer of look_up and the table it writes, on saved real answers of the search (no screen, no internet).
//   node bench/night/think-table.mjs <cities.json> <name> '<[{"label","effort","env","from","to"}]>' [0,1,2]
// from/to: words of look_up's answer that are said differently in this way. cities.json: made by look-early.mjs of the training tools.
import { spawn } from "node:child_process"; import { createServer } from "node:http"; import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { dirname, join } from "node:path";
import { hiddenArgs, userLine } from "../../src/channel/claude-hidden.js"; import { fastTools } from "../../src/fast/tools.js"; import { Mac, NOW } from "./mac.js";
const [file, name, waysJson, only] = process.argv.slice(2), CITIES = JSON.parse(readFileSync(file, "utf8")).filter((_, i) => !only || only.split(",").includes(String(i))), LONGEST = 60_000;
const say = (p) => { const [a, b, c, d] = p.see; return `I'm going to ${p.city} for three days in May with ${p.who}. Please find out online when ${a}, ${b}, ${c} and ${d} are open, and what a ticket costs for an adult and for a child. Then make a page in TextEdit called ${p.city} with the children, with a table that has one row for each place: the opening hours, the two prices, and the day on which we go there. Nothing should be planned for a day on which it's closed, and never more than two places on one day. Write one sentence under the table that says which place we should book first. Save it in my documents.`; };
async function way({ label, model = "claude-sonnet-5-6", effort = "medium", env = {}, from, to, flip }) {
  const think = (n) => c.stdin.write(`${JSON.stringify({ type: "control_request", request_id: `t${Date.now()}`, request: { subtype: "set_max_thinking_tokens", max_thinking_tokens: n } })}\n`);
  let mac, city, looked = null, wrote = null, news = false, on = () => {};
  const server = createServer(async (req, res) => {
    if (req.method !== "POST") return res.writeHead(405).end();
    let b = ""; for await (const x of req) b += x;
    const m = JSON.parse(b), send = (result) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
    if (m.id === undefined) return res.writeHead(202).end();
    if (m.method === "initialize") return send({ protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "jarvis", version: "1" } });
    if (m.method === "tools/list") return send({ tools: fastTools() });
    if (m.method !== "tools/call") return send({});
    const a = m.params.arguments ?? {}, tool = m.params.name === "own" && a.args ? a.topic : m.params.name; let text;
    const looks = tool === "look_up" || (tool === "act" && (a.steps ?? []).some((x) => x?.look_up));
    if (looks && !looked) { mac.calls.push([tool, a]); text = from ? city.early.replace(from, to) : city.early; if (from && text === city.early) console.log(label, "from not found"); if (flip) { think(0); await new Promise((r) => setTimeout(r, 30)); } looked = Date.now(); }
    else { try { text = looks ? "error: nothing more was found" : mac.run(tool, a.args ?? a); } catch (e) { text = `error: ${e.message}`; } if (looked && !news && tool !== "reply") { news = true; if (flip) think(null); text = `${text.replace("\nShown to the user.", "")}\n\n${city.later}`; if (a.say) mac.said = ""; } }
    send({ content: [{ type: "text", text }] });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const dir = mkdtempSync(join(tmpdir(), "think-")), config = join(dir, "mcp.json"), rows = [];
  writeFileSync(config, JSON.stringify({ mcpServers: { jarvis: { type: "http", url: `http://127.0.0.1:${server.address().port}/hand`, alwaysLoad: true } } }));
  const { ANTHROPIC_API_KEY: _k, CLAUDECODE: _c, CLAUDE_CODE_CHILD_SESSION: _d, CLAUDE_CODE_SESSION_ID: _s, CLAUDE_CODE_ENTRYPOINT: _e, ...clean } = process.env;
  let buf = ""; const c = spawn("claude", hiddenArgs(config, { model, effort }), { cwd: dir, env: { ...clean, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING: "1", DISABLE_AUTOUPDATER: "1", ...env }, stdio: ["pipe", "pipe", "ignore"] });
  c.stdout.setEncoding("utf8").on("data", (d) => { buf += d; for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) { try { on(JSON.parse(buf.slice(0, i))); } catch { /* not a whole line */ } } });
  await new Promise((r) => setTimeout(r, 3500));
  for (city of CITIES) {
    mac = new Mac({}); looked = wrote = null; news = false; const t0 = Date.now(), row = { label, city: city.city, tokens: 0, waits: 0 };
    await new Promise((ok) => {
      const late = setTimeout(() => { row.late = true; ok(); }, LONGEST);
      on = (e) => { if (e.type === "control_response" && process.env.SHOW) console.log(label, JSON.stringify(e).slice(0, 300)); const s = e.type === "stream_event" ? e.event : null;
        if (s?.type === "message_start") { row.waits++; const u = s.message?.usage ?? {}; row.fresh = (row.fresh ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.input_tokens ?? 0); }
        if (s?.type === "content_block_start" && s.content_block?.type === "tool_use" && looked && !row.first) { row.first = Date.now() - looked; row.firstTool = s.content_block.name.replace(/.*__/, ""); }
        if (s?.type === "content_block_start" && s.content_block?.type === "tool_use" && looked && /textedit|document/.test(s.content_block.name)) row.write ??= Date.now() - looked;
        if (s?.type === "content_block_start" && s.content_block?.type === "thinking") row.thought = `${row.thought ?? ""}${!looked ? "b" : row.write == null ? "T" : "a"}`;
        if (s?.type === "message_delta") row.tokens += s.usage?.output_tokens ?? 0;
        if (e.type === "result") { clearTimeout(late); row.over = Date.now() - t0; row.after = Date.now() - looked; row.error = e.is_error ? String(e.result).slice(0, 200) : undefined; ok(); } };
      c.stdin.write(userLine({ type: "task", run_id: `t${city.city}`, text: `<screen app="com.apple.Safari">\n${mac.screen()}\n</screen>\n\nIt is ${NOW}.\n${say(city)}` }));
    });
    row.calls = mac.calls.filter(([, a]) => !JSON.stringify(a).includes("look_up")); row.said = mac.said; rows.push(row);
  }
  c.kill(); server.close(); return rows;
}
const rows = (await Promise.all(JSON.parse(waysJson).map(way))).flat(); writeFileSync(join(dirname(file), `${name}.json`), JSON.stringify(rows, null, 1));
const row_ = (r) => r.thought ?? "never"; // b before look_up, T before the table, a after it
const S = (x) => (x == null ? "  - " : (x / 1000).toFixed(1).padStart(4));
for (const r of rows) console.log(r.label.padEnd(10), r.city.padEnd(10), "first", S(r.first), r.firstTool, "| write", S(r.write), "| all after look_up", S(r.after), "| waits", r.waits, "| tokens", r.tokens, "| thought", row_(r), "| not from the cache", r.fresh, r.late ? "LATE" : "", r.error ?? "");
process.exit(0);
