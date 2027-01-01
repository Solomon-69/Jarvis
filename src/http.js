// The Jarvis app service: one local daemon that every agent connects to over MCP
// Streamable HTTP (http://127.0.0.1:<port>/mcp). Stateless per request; the Runtime (executor,
// vision provider, request queue) is shared, so agents never fight over the same window.
// The HUD drives the built-in agent through /agent, /agent/steer, /agent/stop and /events (SSE);
// an MCP agent that takes over its decisions attaches through /channel/* (agent/channel.js).
import { wakeReader } from "./drawing/board.js";
import { readFileSync, writeFileSync } from "node:fs";
import { CheckMac, checkRoute } from "./telemetry/check-mac.js";
import { skipAds } from "./popups/ads.js";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Runtime, VERSION } from "./tools.js";
import { RunManager } from "./agent/runs.js";
import { agentSettings, moveToSonnet } from "./agent/settings.js";
import { HiddenAgents } from "./channel/hidden.js";
import { HiddenClaude } from "./channel/claude-hidden.js";
import { Talker } from "./channel/claude-talker.js";
import { CHANGE_MS, CHANGE_PROMPT } from "./drawing/change.js";
import { DESIGN_MODEL, DESIGN_MS, DESIGN_PROMPT } from "./drawing/design.js";
import { PICK_MS, PICK_PROMPT } from "./drawing/pick.js";
import { STYLE_MS, STYLE_PROMPT } from "./drawing/style.js";
import { PLACE_MODEL, placePrompt } from "./agent/geoguessr/place.js";
import { CodexTalker, Talkers } from "./channel/codex-talker.js";
import { HiddenCodex } from "./channel/codex-hidden.js";
import { HiddenGemini } from "./channel/gemini-hidden.js";
import { agentRoute } from "./agent/http.js";
import { pointRoute } from "./point/http.js";
import { platform } from "./platform/index.js";
import { mcpLine } from "./mcplog.js";
import { modelStatus, noteClient } from "./status.js";
import { applyProxy } from "./net/proxy.js";
import { startTraces } from "./telemetry/wire.js";
import { skillsRoute } from "./agent/skills-http.js";
import { VoiceModels } from "./voice/models.js";
import { Brains } from "./brains/brains.js";
import { brainsRoute, pickedBrain, standIn } from "./brains/routes.js";
import { NaturalVoice } from "./voice/natural.js";
import { voiceRoute, voiceUpgrade } from "./voice/routes.js";
import { audioUpgrade } from "./agent/audio.js";
import { guidesRoute } from "./guides.js";
import { handRoute } from "./fast/server.js";
import { providersRoute } from "./provider-ops.js";
import { browserList } from "./executor/browsers.js";
import { keepLearning, learnNow } from "./maps/sweep.js";
import { osaStats } from "./osa/pool.js";
import { mcpBrowserAllowed } from "./executor/mcp-browser.js";
import { TokenStore, authenticateRequest, defaultTokensPath, httpErrorJson } from "./tokens.js";
import { setShortcutPort } from "./agent/shortcuts.js";
import { serviceHost, degradedReasons } from "./host.js";
import { hands } from "./hands.js";
import { helperStatus } from "./executor/native/launch-status.js";

const GENERIC_UA = /^(node|undici|curl|python|axios|got|fetch|mozilla)/i;
const SELF_CLIENT = /^jarvis$/i;

function uaToken(req) {
  const ua = String(req.headers?.["user-agent"] ?? "").trim();
  const token = ua.split(/[\s(]/)[0];
  return token && !GENERIC_UA.test(token) ? token.slice(0, 60) : null;
}

// Recover the MCP client name for a stateless HTTP request: explicit header/query, the session id
// issued on initialize, a non-generic User-Agent token, or the most recent initialize client.
export function resolveHttpClient(req, url, body, sessions, seen) {
  const msgs = Array.isArray(body) ? body : body ? [body] : [];
  const initName = msgs.find((m) => m?.method === "initialize")?.params?.clientInfo?.name;
  const header = req.headers["x-jarvis-client"] ?? url.searchParams.get("client");
  if (typeof header === "string" && header.trim()) return { client: header.trim().slice(0, 60), sessionId: null };
  if (initName) {
    const raw = String(initName).trim().slice(0, 60);
    const client = SELF_CLIENT.test(raw) ? (uaToken(req) ?? raw) : raw;
    const sid = randomUUID();
    sessions.set(sid, client);
    if (sessions.size > 200) sessions.delete(sessions.keys().next().value);
    return { client, sessionId: sid };
  }
  const sid = req.headers["mcp-session-id"];
  if (typeof sid === "string" && sessions.has(sid)) return { client: sessions.get(sid), sessionId: null };
  const token = uaToken(req);
  if (token) return { client: token, sessionId: null };
  return { client: seen.lastClient?.name ?? "unknown", sessionId: null };
}

// Exit status of a service whose port another program holds (ServiceSupervisor.swift portInUse).
export const PORT_IN_USE = 98;

// Enforce HTTP bearer auth and per-client token route scoping (docs/client-tokens.md).
export function authorizeHttp(req, res, url, { masterToken = null, store = null } = {}) {
  const auth = authenticateRequest(req, url, { masterToken, store });
  if (!auth.ok) {
    res.writeHead(auth.status, { "content-type": "application/json" });
    res.end(httpErrorJson(auth.code, auth.message));
    return null;
  }
  if (auth.kind === "client" && url.pathname !== "/mcp") {
    res.writeHead(403, { "content-type": "application/json" });
    res.end(httpErrorJson("token_scope_denied", "Client tokens may only access /mcp"));
    return null;
  }
  return auth;
}

export function serve({ port = 18950, host = "127.0.0.1", token = process.env.OPENSKYDIVE_TOKEN, tokensFile = defaultTokensPath() } = {}) {
  const rt = new Runtime(undefined, { desk: "front" }); // foreground requests hold the host-wide desk (desk.js)
  // The browser's route for our own HTTPS calls: a system proxy the browser follows (src/net/proxy.js).
  applyProxy().then((line) => rt.log(line));
  // Local run traces (docs/run-traces.md); runs is set below, before the first run.
  let runs = null;
  const traces = startTraces(rt, { version: VERSION, lookup: (id) => runs?.runs.get(id) });
  moveToSonnet(rt); // once per install (agent/settings.js)
  runs = new RunManager(rt);
  // The pictures found for earlier drawings, so that the same wish needs no new search after a restart.
  const picturesFile = join(platform.stateDir(), "drawing-pictures.json");
  rt.keptPictures = () => { try { const kept = JSON.parse(readFileSync(picturesFile, "utf8")); return kept.every((k) => typeof k[0] === "string" && Array.isArray(k[1])) ? kept : []; } catch { return []; } };
  rt.keepPictures = (kept) => { try { writeFileSync(picturesFile, JSON.stringify([...kept]), { mode: 0o600 }); } catch (e) { rt.log(`drawing: pictures not kept: ${e.message}`); } };
  const brains = new Brains({ dir: process.env.OPENSKYDIVE_BRAINS_DIR || join(platform.stateDir(), "brains"), log: (m) => rt.log(m) });
  runs.ready = pickedBrain(rt) ? brains.use(pickedBrain(rt)).catch(() => {}) : Promise.resolve(); // the model of this Mac loads with the service
  runs.ready.then(() => runs.warm({ up: !!pickedBrain(rt) }));
  runs.standIn = standIn(rt, runs, brains);
  const own = { channel: runs.channel, settings: () => agentSettings(rt), port: () => http.address()?.port ?? port, log: (m) => rt.log(m) };
  runs.agents = new HiddenAgents([new HiddenClaude(own), new HiddenCodex(own), new HiddenGemini(own)]);
  runs.claude = runs.agents.get("claude");
  // Answers questions while the other session works; ready from the first step of a task on.
  runs.talker = new Talkers(new Talker({ bin: () => (runs.claude.child ? runs.claude.bin() : null), env: () => runs.claude.childEnv(), dir: join(runs.claude.dir, "talk"), model: () => runs.claude.model(agentSettings(rt)), log: (m) => rt.log(m) }), new CodexTalker({ codex: runs.agents.get("codex"), log: (m) => rt.log(m) }));
  rt.changer = new Talker({ bin: () => (runs.claude.child ? runs.claude.bin() : null), env: () => runs.claude.childEnv(), dir: join(runs.claude.dir, "change"), model: () => PLACE_MODEL, prompt: CHANGE_PROMPT, fresh: 4, wait: CHANGE_MS, log: (m) => rt.log(m) }); // what is to be different in a drawing (drawing/change.js)
  rt.styler = new Talker({ bin: () => (runs.claude.child ? runs.claude.bin() : null), env: () => runs.claude.childEnv(), dir: join(runs.claude.dir, "style"), model: () => PLACE_MODEL, prompt: STYLE_PROMPT, fresh: 6, wait: STYLE_MS, log: (m) => rt.log(m) }); // the manner of a painter in numbers (drawing/style.js)
  rt.designer = new Talker({ bin: () => (runs.claude.child ? runs.claude.bin() : null), env: () => runs.claude.childEnv(), dir: join(runs.claude.dir, "design"), model: () => DESIGN_MODEL, prompt: DESIGN_PROMPT, fresh: 1, wait: DESIGN_MS, log: (m) => rt.log(m) }); // a picture of its own when none that was found is good enough (drawing/design.js)
  rt.picker = new Talker({ bin: () => (runs.claude.child ? runs.claude.bin() : null), env: () => runs.claude.childEnv(), dir: join(runs.claude.dir, "pick"), model: () => PLACE_MODEL, prompt: PICK_PROMPT, fresh: 4, wait: PICK_MS, log: (m) => rt.log(m) }); // which of the pictures that were found is the right one (drawing/pick.js)
  rt.placer = new Talker({ bin: () => (runs.claude.child ? runs.claude.bin() : null), env: () => runs.claude.childEnv(), dir: join(runs.claude.dir, "place"), model: () => PLACE_MODEL, prompt: () => placePrompt(), effort: "medium", fresh: 1, log: (m) => rt.log(m) }); // the first judgement of a GeoGuessr round (geoguessr/place.js)
  rt.talker = runs.talker; // the clock of a GeoGuessr round asks it for a place (geoguessr/clock.js)
  runs.subscribe((e) => { if (e.type === "tool" && e.state === "started") runs.talker.warm(); });
  rt.points.brain = () => runs.pointBrain(); // point shots sent to "the model" go to the planner (src/point/)
  skipAds(runs, rt.executor ?? rt.engine?.x, (m) => rt.log(m));
  if (traces) { rt.traces = traces; runs.subscribe((ev) => { if (ev.state !== "alive") traces.event(ev); }); }
  const voice = new VoiceModels({ dir: process.env.OPENSKYDIVE_VOICE_DIR || join(platform.stateDir(), "voice"), log: (m) => rt.log(m) });
  const check = new CheckMac({ rt, runs, voice, version: VERSION });
  rt.voice = voice; // hears the names on the screen (agent/native-tools/press-here.js)
  voice.natural = runs.lines.natural = new NaturalVoice({ voices: voice, log: (m) => rt.log(m) });
  const started = new Date().toISOString();
  serviceHost.state(); // read the parent while it lives (#224)
  // The app crashed or was forced to quit: nobody can see or stop a task any more, so it ends here.
  setInterval(() => { const run = runs.active; if (run && !run.result && serviceHost.state()?.gone) { rt.log("the app is gone: the task is stopped"); runs.stop(); } }, 1000).unref();
  const seen = {};
  const sessions = new Map();
  const tokenStore = new TokenStore(tokensFile, (m) => rt.log(m));

  const http = createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === "/health") {
      const ax = await platform.axTrusted();
      const host = serviceHost.state();
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ name: "jarvis", version: VERSION, started, pid: process.pid, host, degraded: degradedReasons({ host, ax, helper: helperStatus() }), provider: rt.cfg.provider.name, model: rt.cfg.provider.model,
        mcp_output_mode: rt.cfg.mcpOutputMode ?? "compatible",
        agent: { provider: rt.cfg.agent?.provider ?? rt.cfg.provider.name, active_run: runs.active && !runs.active.result ? runs.active.id : null },
        models: modelStatus(rt, seen, runs.channel), decider: runs.deciderInfo(), lanes: rt.lanes.detail(), ax_trusted: ax,
        osa: osaStats() }));
      return;
    }
    if (url.pathname === "/hand") return handRoute(req, res, runs.channel); // the session out of sight, by a key of its own
    const auth = authorizeHttp(req, res, url, { masterToken: token, store: tokenStore });
    if (!auth) return;
    if (url.pathname === "/shutdown" && req.method === "POST") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      setImmediate(stop);
      return;
    }
    if (url.pathname === "/hands" && req.method === "POST") { // the person touches the Mac, or has let go (src/hands.js)
      let sent = "";
      for await (const c of req) sent += c;
      let body = {};
      try { body = JSON.parse(sent); } catch { /* nothing said: let go */ }
      if (hands.on !== (body.on === true)) rt.log(`hands: ${body.on === true ? `theirs (${body.kind ?? "type"})` : "let go"}`);
      hands.set({ on: body.on === true, app: typeof body.app === "string" ? body.app : undefined, ...(typeof body.kind === "string" && { kind: body.kind }), ...(Array.isArray(body.front) && { front: body.front }) });
      res.writeHead(200, { "content-type": "application/json" });
      res.end('{"ok":true}');
      return;
    }
    if (url.pathname === "/skills" || url.pathname.startsWith("/skills/")) return skillsRoute(req, res, url);
    if (url.pathname === "/events" || url.pathname.startsWith("/agent")) return agentRoute(req, res, url, runs);
    if (url.pathname === "/point" || url.pathname.startsWith("/point/")) return pointRoute(req, res, url, rt.points);
    if (url.pathname.startsWith("/channel/")) return runs.channel.route(req, res, url);
    if (url.pathname === "/brains" || url.pathname.startsWith("/brains/")) return brainsRoute(req, res, url, brains, { rt, runs });
    if (url.pathname === "/check-mac") return checkRoute(req, res, check);
    if (url.pathname.startsWith("/voice/")) return voiceRoute(req, res, url, voice);
    if (url.pathname === "/guides" || url.pathname.startsWith("/guides/")) return guidesRoute(req, res, url);
    if (url.pathname === "/providers" || url.pathname.startsWith("/providers/")) return providersRoute(req, res, url, rt);
    // Settings › Browsers: the installed browsers and their switches, read only; only the app writes them (browsers.js).
    if (url.pathname === "/maps/learn" && req.method === "POST") return learnNow(rt, req, res); // tools/maps, and a check of what is known
    if (url.pathname === "/browsers" && req.method === "GET") { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ browsers: browserList(), mcp: mcpBrowserAllowed() })); return; }
    if (url.pathname !== "/mcp") { res.writeHead(404).end(); return; }
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : undefined;
      rt.log(mcpLine(req, body, auth.token));
      const resolved = resolveHttpClient(req, url, body, sessions, seen);
      const client = auth.token && resolved.client === "unknown" ? auth.token.name : resolved.client;
      const { sessionId } = resolved;
      noteClient(seen, body, client);
      if (req.method === "DELETE") rt.claude?.signedOff(client);
      if (sessionId) res.setHeader("mcp-session-id", sessionId);
      // The MCP session owns the element indices it read; without one, the token or client name does.
      const sid = req.headers["mcp-session-id"];
      const owner = typeof sid === "string" && sid ? `session:${sid}` : sessionId ? `session:${sessionId}` : auth.token ? `token:${auth.token.id}:${client}` : null;
      const server = rt.server(client, owner, auth.token);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => { transport.close(); server.close(); });
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e) {
      rt.log(`http error ${e.message}`);
      if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32603, message: e.message }, id: null }));
    }
  });

  http.on("upgrade", (req, socket) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const auth = authenticateRequest(req, url, { masterToken: token, store: tokenStore, allowQueryToken: true });
    if (!auth.ok) { socket.end("HTTP/1.1 401 Unauthorized\r\n\r\n"); return; }
    if (auth.kind === "client") { socket.end("HTTP/1.1 403 Forbidden\r\n\r\n"); return; }
    const log = (m) => rt.log(m);
    if (!voiceUpgrade(req, socket, url, voice, log) && !audioUpgrade(req, socket, url, runs, log)) socket.end("HTTP/1.1 404 Not Found\r\n\r\n");
  });
  // Another program on the port: say so and exit with PORT_IN_USE, so the app picks a free port
  // (ServiceSupervisor) instead of restarting into the same wall.
  http.on("error", (e) => {
    rt.log(e.code === "EADDRINUSE" ? `app: port ${port} is in use by another program` : `app: cannot listen: ${e.message}`);
    process.exit(e.code === "EADDRINUSE" ? PORT_IN_USE : 1);
  });
  http.listen(port, host, () => {
    setShortcutPort(http.address()?.port ?? port);
    rt.log(`app: listening on http://${host}:${port}/mcp`);
    runs.agents.sync();
    keepLearning(rt);
    wakeReader({ log: (m) => rt.log(m) });
  });
  const stop = async () => { voice.stop(); voice.natural.stop(); brains.stop(); runs.agents.stop(); runs.talker.stop(); rt.placer.stop(); rt.changer.stop(); rt.styler.stop(); rt.designer.stop(); rt.picker.stop(); runs.active?.stop(); http.close(); await rt.executor.close(); process.exit(0); };
  for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(sig, stop);
  return http;
}
