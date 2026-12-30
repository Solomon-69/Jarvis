// The channel hub: MCP agents that take the command bar's words (src/channel/bridge.js, one per
// Claude Code session started with `jarvis claude`) attach here, and the newest one decides.
//   GET  /channel/attach?client=<name/version>&bridge=<id>  SSE; each `data:` line is
//        {type: task|steer, run_id, thread_id?, text} for the agent. The newest attached bridge
//        receives; others stay idle. `bridge` is fixed for the life of one bridge process, so a
//        reattach of the same session keeps what it was told about each thread (sendTask).
//   GET  /channel/tools   the tools the bridge offers its agent (observe, act, act_together, open_app, open_settings, resize_bar, place_bar, change_settings, reply)
//   POST /channel/call    {name, arguments} -> MCP CallToolResult. reply {standby: true} waits for the
//        user's next words and returns them (standby.js). Calls are attributed to the
//        newest delegated run (reply names its run_id). Once that run has ended (stopped by the
//        user, or answered) its agent's calls are refused: a busy agent only learns about a stop
//        on its next tool result, and must not keep acting. With no delegated run at all, calls
//        run as plain MCP calls, except draw, which needs a command-bar task that asked for it.
// Like /agent, these drive the desktop: requests with an Origin header are refused.
// <logDir>/channel-alive is touched while a bridge is attached, so a restarted service knows one was
// live a moment ago and waits for it to reattach instead of handing the next task to its own planner.
import { statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDrawAction } from "../discovery/index.js";
import { lookupProductDocs } from "./product-docs.js"; import { DelegateRun } from "./delegate.js"; import { readAlong } from "./read-along.js"; import { resume } from "./resume.js";
import { CLIENT } from "./delegate-common.js";
import { togetherPlans, drawsIn, actTogether } from "./together.js"; import { withContext } from "./thread.js";
import { forwardPoints } from "../point/agent-tool.js";
import { markScreen } from "../point/mark.js";
import { runNativeTool } from "./native-tools/index.js";
import { taskText } from "./carry.js";
import { Standby, STANDBY_MS, channelTag } from "./standby.js";
import { CHANNEL_TOOLS, DIRECT } from "./channel-tools.js";
import { isFastTool } from "../fast/tools.js";
import { fastTask } from "../fast/brief.js";

export { CHANNEL_TOOLS, DIRECT };

const REATTACH_MS = 15000; // a bridge that just dropped (service or session restart) counts as attached
const BEAT_MS = 15000;
const WAIT_MS = 5000; // how long a delegated run waits for it to come back

const note = (t, isError = false) => ({ content: [{ type: "text", text: t }], ...(isError && { isError: true }) });
const json = (res, code, v) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(v)); };

const TOGETHER_MS = 600; // a new thought of the agent takes longer than this

export class Channel {
  constructor(rt, runs) {
    this.rt = rt;
    this.runs = runs; // RunManager: delegated runs live in runs.runs like built-in ones
    this.bridges = []; // newest last: {id, client, bridge, model?, write}
    this.selected = null; // explicitly chosen bridge id, else newest
    this.ids = 0;
    this.waiters = new Set();
    this.delivered = new Map(); // bridge id -> {thread, observations} last given to that agent
    this.standby = new Standby();
    this.alive = rt.cfg?.logDir ? join(rt.cfg.logDir, "channel-alive") : null;
    let touched = 0;
    try { touched = this.alive ? statSync(this.alive).mtimeMs : 0; } catch { /* never attached */ }
    this.lastDetach = Date.now() - touched < BEAT_MS + 5000 ? Date.now() : 0;
  }

  touch() { try { if (this.alive) writeFileSync(this.alive, new Date().toISOString()); } catch { /* best effort */ } }

  attached() {
    if (this.selected != null) {
      const b = this.bridges.find((x) => x.id === this.selected);
      if (b) return b;
      this.selected = null;
    }
    return this.bridges.at(-1) ?? null;
  }

  select(id) {
    if (id == null || id === "") { this.selected = null; return this.attached(); }
    const b = this.bridges.find((x) => x.id === Number(id));
    if (!b) throw new Error(`unknown bridge ${id}`);
    this.selected = b.id;
    return b;
  }

  bridgesInfo() {
    const active = this.attached();
    return this.bridges.map((b) => ({ id: b.id, client: b.client, ...(b.model && { model: b.model }), active: b === active }));
  }

  // Resolves with the attached bridge, or null after ms.
  waitAttach(ms = WAIT_MS) {
    if (this.attached()) return Promise.resolve(this.attached());
    return new Promise((ok) => {
      const done = (b) => { clearTimeout(t); this.waiters.delete(done); ok(b); };
      const t = setTimeout(() => done(null), ms);
      t.unref?.();
      this.waiters.add(done);
    });
  }

  // The last bridge dropped: a run goes on when one is back within WAIT_MS (a dropped stream takes about 0.5 s), in a new session if need be.
  async orphaned() {
    const run = this.runs.active;
    if (!(run instanceof DelegateRun) || run.result) return;
    const back = await this.waitAttach();
    if (run.result || (back && this.attached()?.bridge === run.bridge)) return; // the same session, which still has it
    if (!back || !(await resume(this, run, "a new session"))) run.finish(false, "The connection to the AI was lost before the task was finished.", "error");
  }

  /** The plan of the deciding agent is used up: its task ends with words that say so and what happens now. */
  spent(until) {
    const free = !!this.runs.standIn?.has();
    if (free) this.runs.ready = this.runs.standIn.start();
    const run = this.runs.active;
    if (!(run instanceof DelegateRun) || run.result) return;
    const at = new Date(until).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    run.finish(false, `Your plan is used up until ${at}. ${free ? "Until then I work with the free model on this Mac: say it again." : "Add the free model in Settings, under Model, to go on without it."}`, "error");
  }

  /** The plan has room again. */
  back() { this.runs.standIn?.end(); }

  label() {
    const b = this.attached();
    if (!b) return "MCP agent";
    return b.model ? `${b.client} (${b.model})` : b.client;
  }

  // To the agent: as the result of its standby reply when it waits, else pushed over the channel.
  send(msg) {
    const b = this.attached();
    if (!b) return false;
    const run = msg.type === "task" ? this.runs?.runs?.get?.(String(msg.run_id)) : null;
    if (run) run.reached = true;
    if (run?.inbox?.length) msg = { ...msg, text: `${msg.text}\n\nThe user went on speaking (the same request goes on):\n${run.takeInbox()}` };
    if (this.standby.offer(msg)) {
      this.rt.log?.(`channel -> standby ${msg.type} ${msg.run_id}`);
      return true;
    }
    b.write(msg);
    this.standby.pushed(msg);
    this.rt.log?.(`channel -> ${b.client} ${msg.type} ${msg.run_id}`);
    return true;
  }

  // Send a run's task. The thread's memory goes with it unless this bridge was already given this
  // thread with these observations; a fresh thread says that earlier tasks are not part of it.
  async sendTask(run, fresh) {
    const b = this.attached();
    if (!b) return false;
    const t = run.thread; run.bridge = b.bridge;
    const instruction = withContext(run.instruction, run.context) + (run.again ?? "");
    if (!t) return this.send({ type: "task", run_id: run.id, text: instruction });
    const d = this.delivered.get(b.bridge);
    const known = !!d && d.thread === t.id && d.observations === t.observations;
    // Runs the service handled without the agent (thread.localNotes, filled by the resident fast path).
    const local = Array.isArray(t.localNotes) ? t.localNotes.splice(0) : [];
    const done = local.length ? `Done by the command bar without you since your last task (the app changed):\n${local.map((n) => `- ${n}`).join("\n")}\n\n` : "";
    const text = done + taskText({ thread: t, instruction, fresh, known, end: run.runStart });
    this.delivered.set(b.bridge, { thread: t.id, observations: t.observations });
    if (this.delivered.size > 50) this.delivered.delete(this.delivered.keys().next().value);
    this.rt.log?.(`channel thread ${t.id} -> ${b.bridge}: ${fresh ? "new" : known ? "continuing" : "memory sent"}`);
    if (!b.view) return this.send({ type: "task", run_id: run.id, thread_id: t.id, text });
    const whole = await fastTask(run, b.view, known && !done ? instruction : text); // with what is on the screen, already read
    if (run.result) return true; // stopped meanwhile
    if (this.attached() === b) return this.send({ type: "task", run_id: run.id, thread_id: t.id, text: whole });
    if (!this.attached()) await this.waitAttach(); // the session was renewed while the screen was read: the next one is there in half a second (c4, 28 Dec 2026: "no agent is connected")
    return run.result ? true : this.sendTask(run, fresh);
  }

  // agent.decider: "auto" (default) delegates when an agent is attached, or when the built-in planner
  // is a local model that is not running (nothing to install: reach.js); "mcp" always, "local" never.
  // An explicit provider in the request picks the built-in planner.
  delegates(settings, provider) {
    const d = settings.decider ?? "auto";
    if (provider || d === "local") return false;
    if (d === "mcp") return true;
    if (this.runs?.standIn?.on) return false; // the free model stands in, also while it still loads (runs.js waits for it)
    return !!this.attached() || Date.now() - this.lastDetach < REATTACH_MS || this.runs?.plannerUsable?.(settings) === false;
  }

  run(opts) { return new DelegateRun({ ...opts, hub: this, rt: this.rt }); }

  async route(req, res, url) {
    if (req.headers.origin) return json(res, 403, { error: "browser requests are not accepted" });
    if (req.method === "GET" && url.pathname === "/channel/attach") return this.attach(req, res, url);
    if (req.method === "GET" && url.pathname === "/channel/tools") return json(res, 200, { tools: CHANNEL_TOOLS });
    if (req.method === "POST" && url.pathname === "/channel/call") {
      if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) return json(res, 415, { error: "content-type must be application/json" });
      const chunks = [];
      for await (const c of req) chunks.push(c);
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return json(res, 400, { error: "body is not JSON" }); }
      const ctl = new AbortController(); // a standby reply stops waiting when its caller goes away
      res.on("close", () => { if (!res.writableFinished) ctl.abort(); });
      return json(res, 200, await this.call(String(body.name ?? ""), body.arguments ?? {}, ctl.signal));
    }
    return json(res, 404, { error: "not found" });
  }

  attach(req, res, url) {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive", "x-accel-buffering": "no" });
    res.write(": jarvis channel\n\n");
    const id = ++this.ids;
    const model = (url.searchParams.get("model") || "").trim().slice(0, 60);
    const leave = this.join({ id, client: url.searchParams.get("client") || "MCP agent", bridge: url.searchParams.get("bridge") || `attach-${id}`,
      model, write: (m) => res.write(`data: ${JSON.stringify(m)}\n\n`) });
    const beat = setInterval(() => { res.write(": ping\n\n"); this.touch(); }, BEAT_MS).unref();
    req.on("close", () => { clearInterval(beat); leave(); });
  }

  // An agent that takes tasks: over the stream above, or inside this process (claude-hidden.js). Returns how it leaves.
  // view: what this session has been told of the screen (src/fast/view.js); such a session has the short tools.
  join({ id = ++this.ids, client, bridge, model, write, view, alive, net, stopTurn, owesReading }) {
    const b = { id, client: client.slice(0, 60), bridge: bridge.slice(0, 80), ...(model && { model }), write, view, alive, net, stopTurn, owesReading };
    this.bridges.push(b);
    this.rt.log?.(`channel attach ${b.id} ${b.client}`);
    for (const w of [...this.waiters]) w(b);
    this.touch();
    return () => {
      this.bridges = this.bridges.filter((x) => x !== b);
      if (!this.bridges.length) {
        this.lastDetach = Date.now();
        this.orphaned();
      }
      this.rt.log?.(`channel detach ${b.id} ${b.client}`);
    };
  }

  reader() { return readAlong(this); } // an act the agent is writing just now, and what was done of one that was cut off
  async cutOff(told = false) { return (await this.runs?.active?.cutOff?.(told)) ?? ""; }

  // One call from the agent. Words pushed after its last tool result are queued in its session and
  // arrive with this result: a call planned without them is not run.
  async call(name, args, signal, options) {
    // Calls written together come one right after the other. The first of them was not run because the user spoke, the rest were, and with them a "done"
    // that had been written before: one letter of three was missing (thanks, 27 Dec 2026).
    if (Date.now() - (this.answeredAt ?? 0) > TOGETHER_MS) this.leftOut = null;
    try { return await this.callOne(name, args, signal, options); } finally { this.answeredAt = Date.now(); }
  }

  async callOne(name, args, signal, { fast = false } = {}) {
    if (fast ? !isFastTool(name) : !CHANNEL_TOOLS.some((t) => t.name === name)) return note(`unknown tool ${name}`, true);
    const unseen = this.standby.unseen(args, this.runs.active?.id);
    if (unseen?.type === "steer" && !(name === "act" && this.runs.active?.live)) {
      this.standby.returned();
      if (name !== "reply") this.leftOut = name;
      const run = this.runs.runs.get(String(unseen.run_id));
      if (name === "reply" && args.text) run?.emit?.({ type: "text", delta: String(args.text) });
      return note(`not ${name === "reply" ? "shown as final" : "run"}: the user spoke after your last tool result. Their words reach you with this result ` +
        `as a channel message (run_id ${unseen.run_id}); follow them${name === "reply" ? ", then reply again" : ""}.`, true);
    }
    if (name === "reply" && this.leftOut && args.done !== false) {
      const missing = this.leftOut;
      this.leftOut = null;
      return note(`not shown: your call of ${missing} just before was NOT run, because the user spoke. Do it now, unless their words changed it, then reply again.`, true);
    }
    const view = fast ? this.attached()?.view ?? null : null;
    if (view && name === "reply") args = { ...args, standby: true };
    const result = await this.dispatch(name, args, view);
    this.standby.returned();
    const standby = args.standby === true || args.standby === "true"; // an agent with an older tool schema sends a string
    const answered = result.said || (name === "reply" && standby && !result.isError && result.content?.[0]?.text === "Shown to the user.");
    if (!answered || unseen) return result;
    // A long history makes each step slower: the turn ends here, and the session starts afresh before the next task.
    if (view?.long || view?.turns) return note("Shown to the user. End your turn now, with no words.");
    const next = await this.standby.wait(STANDBY_MS, signal);
    this.standby.returned();
    if (!next) return note(`Shown to the user. Standby ended: no new command-bar words in ${Math.round(STANDBY_MS / 1000)} s. End your turn; the next task arrives as a channel message.`);
    return note(`Shown to the user. The user spoke again while you stood by; handle it like a channel message:\n${channelTag(next)}`);
  }

  /** The agent ended its turn with plain words while its task is still open: they are its reply. What it must hear back, or null. */
  async plainEnd(text) {
    const run = this.runs.active instanceof DelegateRun ? this.runs.active : null;
    if (!run || run.result || run.stopped) return null;
    if (!run.reached) return null; // Claude's last words about the task before: the new one has not even reached it ("show me the way in Maps" was answered with "the page is saved", c2, 28 Dec 2026)
    run.plainEnds = (run.plainEnds ?? 0) + 1;
    if (!text) return run.plainEnds > 2 ? (run.finish(false, "Claude stopped before the task was done.", "error"), null) : "The task is still open: go on with it, or end it with reply.";
    const r = await this.dispatch("reply", { text, done: true }, this.attached()?.view ?? null);
    if (!r?.isError) return null;
    if (run.plainEnds > 2) { run.finish(false, text, "error"); return null; }
    return r.content?.[0]?.text ?? "The task is still open: go on with it, or end it with reply.";
  }

  async dispatch(name, args, view = null) {
    const active = this.runs.active instanceof DelegateRun ? this.runs.active : null;
    const run = name === "reply" ? this.runs.runs.get(String(args.run_id ?? "")) ?? active : active;
    if (run instanceof DelegateRun && run.result && name !== "reply") {
      return { content: [{ type: "text", text: run.stopped ? "The user stopped this task. Do not continue it and do not call more tools for it."
        : "This command-bar task has ended. Do not act further; wait for the next task." }], isError: true };
    }
    if (run instanceof DelegateRun && this.attached()?.owesReading?.()) return note("The user stopped the task this call belongs to. It was not run. Their next words follow.", true);
    if (run instanceof DelegateRun) return run.call(name, args, view);
    if (view) return note("No task is open now: end your turn with no words.", true);
    if ((name === "act" && Array.isArray(args.steps) && args.steps.some((s) => s && "draw" in s)) || isDrawAction(name, args)) {
      return { content: [{ type: "text", text: "not run: draw needs a command-bar task that asked for a drawing." }], isError: true };
    }
    if (name === "act_together") {
      const t = togetherPlans(args);
      if (t.error || drawsIn(t.plans)) return { content: [{ type: "text", text: t.error ? `error: ${t.error}` : "not run: draw needs a command-bar task that asked for a drawing." }], isError: true };
      return actTogether(t.plans, (plan) => this.rt.call("act", plan, CLIENT));
    }
    if (name === "reply") return this.lostReply(args);
    if (name === "open_app") return this.run({ id: "direct", instruction: "", emit: () => {} }).open(args);
    if (name === "open_settings") return this.run({ id: "direct", instruction: "", emit: () => {} }).settings();
    if (name === "resize_bar") return this.run({ id: "direct", instruction: "", emit: () => {} }).resize(args);
    if (name === "place_bar") return this.run({ id: "direct", instruction: "", emit: () => {} }).place(args);
    if (name === "change_settings") return this.run({ id: "direct", instruction: "", emit: () => {} }).changeSettings(args);
    if (name === "product_docs") { const s = lookupProductDocs(args); return note(s, s.startsWith("error")); }
    if (name === "forward_points") { const s = await forwardPoints(this.rt.points, args); return note(s, s.startsWith("error")); }
    if (name === "mark_screen") { const s = await markScreen({ args, emit: (e) => this.runs?.publish?.({ ...e, t: Date.now() }), points: this.rt.points }); return note(s, s.startsWith("error")); }
    if (DIRECT.has(name)) { const r = await runNativeTool(name, args, { rt: this.rt }); return note(r.text, r.text.startsWith("error")); }
    return this.rt.call(name, args, CLIENT);
  }

  // A reply for a run this service does not know: the service restarted while the agent worked on it.
  // The command bar reconnects its event stream within seconds and still waits for that run_id, so
  // the answer goes out as the run's final event; it is not standby, which needs a known run.
  lostReply(args) {
    const id = String(args.run_id ?? "");
    const answer = String(args.text ?? "");
    if (!id || !answer) return note("No such command-bar task; nothing was shown.", true);
    this.runs.publish({ type: "final", run_id: id, ok: true, text: answer, turns: 0, tool_calls: 0, ms: 0, t: Date.now() });
    this.runs.publish({ type: "status", run_id: id, state: "done", t: Date.now() });
    this.rt.log?.(`channel reply for unknown run ${id} sent to the command bar (service restarted during it)`);
    return note("Sent to the command bar. This service restarted during the task, so it was lost here; the command bar shows the answer if it still waits for it.");
  }
}
