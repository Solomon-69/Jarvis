// One agent run: plan with a streaming brain, execute each tool call as soon as it is complete,
// feed results back, repeat until the model answers without a tool call. Interrupts:
//   steer(text)  aborts the model stream and the running step, then replans with the new message
//   stop()       aborts and ends the run
// A run works on a thread (thread.js): its messages join the thread's append-only log, and each
// request is a projection of that log (projection.js). Every action goes through Runtime.run,
// so runs and MCP clients share its per-app lanes (lanes.js): the tool calls of one turn on
// different apps run at the same time, those on one app in order, and the turn ends with one
// reset per app it touched.
import { RuleWatch } from "./kept-rules.js";
import { afterOpen } from "../popups/watch.js";
import { project } from "./projection.js";
import { rulesOf, withSkipped } from "../rules/index.js";
import { pointedContext } from "../point/agent-tool.js";
import { SYSTEM_PROMPT, laneApp, toolsFor } from "./tools.js";
import { DEFAULT_CONTEXT_TOKENS } from "../config.js";
import { RealtimeBrain } from "./realtime.js";
import { videoFor } from "./video.js";
import { Thread, withContext, ASK_LEAD } from "./thread.js";
import { limitsFor, shrinkOn413 } from "./projection.js";
import { Shots } from "./shots.js";
import { Verifier, highRiskStop, judgeOf, notDoneClaim, withBrowserNotice } from "./verify.js";
import { record } from "./record.js";
import { Budget, wrapUp } from "./budget.js";
import { answerTail, goOn } from "./cutoff.js";
import { retryStatus } from "./retry-status.js";
import { showOpened } from "./front.js";  import { closeEarly, installSpeedups } from "./closing.js"; import { REPEAT_NOTE } from "./repeat.js";
import { LoopExec } from "./loop-exec.js";

const STOPPED = "(Stopped by the user before finishing.)";

/** The planner has come to a place the user set a rule for: it is told at once. */
function tellRule(run, t, { call }) {
  let args = {};
  try { args = JSON.parse(call.function.arguments || "{}"); } catch { return; }
  const say = run.kept.saw(call.function.name, args);
  if (say) t.push({ role: "user", content: say }, { kind: "rule", run: run.id });
}

export class AgentRun extends LoopExec {
  // canDraw: the planner may get the draw tool; drawing: the thread was already about a picture.
  constructor({ id, instruction, brain, rt, emit, maxTurns = 12, system = SYSTEM_PROMPT, thread, limits, context, canDraw = false, drawing = false, agent = "Jarvis", only = null, gate = null, verify = true, screen = null, judge = false, preflight = null, fallback = null, shortcutOnly = false, fixedTools = null, missingPermissions = null }) {
    super();
    // fallback: names why the picked planner failed (planner-failure.js).
    Object.assign(this, { id, instruction, brain, rt, maxTurns, system, context, canDraw, drawing, agent, only, gate, screen, judge, preflight, fallback, shortcutOnly, missingPermissions, fixedTools }); if (brain) brain.task = id; // hosted calls name their task (refund.js)
    this.thread = thread ?? new Thread();
    this.threadId = this.thread.id;
    this.limits = limits ?? limitsFor(DEFAULT_CONTEXT_TOKENS);
    // A realtime session is stateful and indexes what it was sent: it gets the raw messages of
    // this run (append-only), with the thread's observations in its system prompt.
    this.stateful = brain instanceof RealtimeBrain || brain?.stateful === true;
    this.emit = (e) => emit({ ...e, run_id: id, t: Date.now() });
    this.said = [instruction]; // the user's own words in this run (no context lines)
    this.rules = rulesOf(this.said); this.rules.speaking = context?.speaking; // the fixed rules read them, and note what they left out (src/rules/)
    this.inbox = [];
    this.stopped = false;
    this.ctl = null;
    this.seen = new Map(); // app -> last AX state shown to the model
    this.latest = new Map(); // app -> newest AX state read, for naming element targets
    this.stats = { turns: 0, tool_calls: 0, model_ms: 0, started: Date.now() };
    this.appsUsed = new Set(); // apps it acted on
    this.shots = new Shots({ norm: brain.convention === "norm1000yx" }); // screenshots as the model sees them, and its pixels mapped back (shots.js)
    // No answer before a look at what changed; a live planner also not before acting in the app it opened (verify.js).
    this.kept = new RuleWatch(context?.rules);
    this.repeat = this.thread.asked.repeats(instruction); this.verifier = new Verifier({ enabled: verify, actFirst: this.stateful, said: () => this.said, repeat: this.repeat }); // repeat: the newest earlier run with these words, if it finished and made content (repeat.js)
  }

  // Start once `after` (the previous run on this thread) has settled: the log is touched by one
  // run at a time.
  start(after) {
    this.done = (async () => { if (after) await after.catch(() => {}); return this.loop(); })()
      .catch((e) => this.finish(false, `Error: ${e.message}`, "error", e.message))
      .then(async (r) => { await this.settled; return r; }); // the final event is out
    return this.done;
  }

  steer(text, context, { soft = false, weak = false } = {}) {
    if (!weak) this.said.push(text); // weak: perhaps not meant for Jarvis, so no leave for anything (delegate.js)
    if (soft) { this.inbox.push(withContext(text, context)); return; } // the sentence goes on: nothing is stopped for it
    this.partial = ""; this.context = pointedContext(this.context, context); // a take may bring point shots (mark_screen)
    this.inbox.push(withContext(text, context));
    this.emit({ type: "status", state: "planning", message: "steered" });
    this.ctl?.abort(new Error("steered"));
  }

  stop() { this.stopped = true; if (!this.result) this.rt?.executor?.halt?.(); this.ctl?.abort(new Error("stopped")); }
  status(state, message) { this.emit({ type: "status", state, ...(message && { message }) }); }

  finish(ok, text, state = ok ? "done" : "error", message) {
    if (this.result) return this.result;
    if (this.video) { this.stats.video_frames = this.video.sent; this.video.stop().catch(() => {}); }
    this.brain.close?.(); // a realtime brain holds a session per run
    const t = this.thread; text = withBrowserNotice(withSkipped(text, this.rules), this.said); // the one-time "browser control can be turned off" sentence
    if (this.runStart !== undefined) t.push({ role: "assistant", content: state === "stopped" ? STOPPED : answerTail(this, text) }, { kind: "answer", run: this.id });
    t.busy = false; t.asked.add(this.instruction, { ok: ok && state !== "stopped", made: this.verifier.made }); // a retry after a failed or stopped run is no repeat
    t.lastActive = Date.now();
    const ms = Date.now() - this.stats.started;
    // Token use of the run's model calls (planner, wrap-up, judge): a chat brain's counts its requests, a realtime one its turns.
    const u = this.brain?.usage;
    const usage = u?.turns || u?.requests ? { ...u } : null;
    this.result = { ok, text, state, ...(this.code && { code: this.code }), ...this.stats, ms, ...(usage && { usage }) };
    this.endMessage = message;
    const final = { type: "final", ok, text, ...(this.code && { code: this.code }), ...(this.browserOff && { browser_off: this.browserOff }), ...this.fallback?.final(), turns: this.stats.turns, tool_calls: this.stats.tool_calls, ms, thread_id: t.id, ...(this.video && { video_frames: this.video.sent, video_streamed: this.video.streamed }), ...(usage && { usage }) };
    this.emit(final);
    this.status(state, message);
    this.settled = Promise.resolve();
    return this.result;
  }

  // Drop what a finished run no longer needs; its messages live on in the thread.
  release() { this.seen.clear(); this.latest.clear(); this.inbox = []; this.thread = null; }

  // The request for this turn.
  view() {
    const t = this.thread;
    if (this.stateful) return [{ role: "system", content: this.system + t.memoryBlock() }, ...t.log.slice(this.runStart)];
    t.prune(this.system, this.limits);
    // A local model reads this run only: what came before is in the prompt's short list of recent tasks (local.js).
    return this.fixedTools ? project({ system: this.system, log: t.log, from: this.runStart, pruned: t.pruned }) : t.project(this.system);
  }

  async loop() {
    const t = this.thread;
    t.busy = true;
    t.lastActive = Date.now();
    t.activate();
    this.runStart = t.log.length;
    if (this.preflight) {
      const c = await this.preflight().catch((e) => ({ ok: false, code: "not_ready", message: e.message }));
      if (c?.ok === false) { this.code = c.code ?? "not_ready"; return this.finish(false, c.message || "Jarvis is not ready yet.", "error", c.message); }
    }
    this.video = videoFor(this.brain, this.rt); installSpeedups(this); // live frames of the app being worked on (video.js); switched-on speedups (closing.js)
    const seen = this.screen ? await this.screen().catch(() => "") : "";
    const ahead = this.fixedTools ? this.context?.lookedUp?.calls ?? [] : [];
    const said = withContext(this.instruction, ahead.length ? { ...this.context, lookedUp: null } : this.context), askFirst = said.includes(ASK_LEAD); t.push({ role: "user", content: (seen ? `${seen}\n` : "") + (this.repeat ? `${REPEAT_NOTE}\n` : "") + said }, { kind: "instruction", run: this.id });
    if (ahead.length) { // read while the user was speaking (lookahead.js)
      t.push({ role: "assistant", content: "", tool_calls: ahead.map((c, i) => ({ id: `ahead_${i}`, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } })) }, { kind: "calls", run: this.id });
      ahead.forEach((c, i) => t.push({ role: "tool", tool_call_id: `ahead_${i}`, content: c.result }, { kind: "result", run: this.id }));
    }
    this.status("planning");
    const budget = new Budget(this.maxTurns);
    for (let turn = 1; ; turn++) {
      if (this.stopped) return this.finish(false, "Stopped.", "stopped");
      if (this.inbox.length) budget.reset();
      while (this.inbox.length) t.push({ role: "user", content: this.inbox.shift() }, { kind: "steer", run: this.id });
      if (budget.stalled() || !budget.take()) {
        const end = await this.pause(budget);
        if (end) return end;
        continue; // steered while wrapping up: the steer starts a fresh budget
      }
      this.ctl = new AbortController();
      const signal = this.ctl.signal;
      if (turn > 1) this.status("planning", `turn ${turn}`);
      const execs = [];
      // Calls on one app run in order (a steer cancels the ones still waiting); calls on different
      // apps overlap. A call outside the app lanes (open_app) waits for all before it, and all after wait for it.
      let barrier = Promise.resolve();
      const onApp = new Map(), seqFor = new Map(); // app -> last call & latest sequence number this turn
      let r = null, err = null, thinking = false;
      try {
        await this.video?.flush();
        r = await this.brain.turn({
          messages: this.view(), tools: this.tools(), toolChoice: turn === 1 && askFirst ? "none" : undefined, signal,
          onThought: () => { if (!thinking) { thinking = true; this.status("thinking"); } },
          onText: (delta) => this.emit({ type: "text", delta }),
          onRetry: (r) => this.status(...retryStatus(r)),
          onToolCall: (call) => {
            const app = laneApp(call)?.toLowerCase();
            const after = app ? Promise.all([barrier, onApp.get(app)]) : Promise.all(execs);
            const slot = execs.length, seq = app ? (seqFor.get(app) ?? 0) + 1 : 0; if (app) seqFor.set(app, seq);
            const skipState = app ? () => (seqFor.get(app) ?? 0) > seq : null;
            const p = after.then(() => this.exec(call, signal, slot, skipState));
            execs.push(p);
            if (app) onApp.set(app, p);
            else barrier = p;
          },
        });
      } catch (e) { err = e; }
      const results = await Promise.all(execs);
      // One reset per app the turn touched, each in its lane (a runtime without lanes resets once).
      if (results.length) await (this.rt.endTurn ? this.rt.endTurn(results.map((x) => x.app)) : this.rt.run(async () => {}));
      this.stats.turns++; this.stats.tool_calls += results.length;
      if (r) this.stats.model_ms += r.ms;
      this.emit({ type: "turn", n: turn, ms: r?.ms ?? null, first_token_ms: r?.firstTokenMs ?? null, sent_ms: r?.sentMs ?? null, bytes: r?.usage?.bytes ?? null, input: r?.usage?.input ?? null, tool_calls: results.map((x) => x.call.function.name), interrupted: signal.aborted });
      if (results.length) record(t, r?.text ?? "", results, this.seen, this.id);
      if (err && !signal.aborted) { if (shrinkOn413(err, t, this.rt.log) || this.fallback?.take(err, this)) continue; throw err; }
      if (signal.aborted || goOn(this, t, r, results)) continue; // an answer the output limit cut off goes on (#135)
      budget.settle(results);
      this.verifier.note(results); for (const x of results) tellRule(this, t, x); const risky = highRiskStop(results, this.said); if (risky) { this.browserOff = results.find((x) => x.failed?.highRisk?.browser)?.failed.highRisk.browser; return this.finish(false, risky, "error", "high-risk app"); } // never driven: say why; a browser left off names itself for its switch (#65)
      const closed = await closeEarly(this, results); if (closed) return closed; // after every stop check: a verified last step ends the run without a closing call
      if (!results.length && !r.text && !this.nudged) {
        // An empty reply is neither an action nor an answer: ask once more.
        this.nudged = true;
        t.push({ role: "user", content: "You replied with nothing. Call the next tool, or answer if the task is done." }, { kind: "nudge", run: this.id });
        continue;
      }
      if (!results.length && this.context?.speaking?.open) { await this.context.speaking.over; if (this.inbox.length) continue; }
      const first = !results.length && r.text && !this.instant ? this.kept.missing() : null;
      const back = first ? { push: first } : !results.length && r.text ? await this.verifier.review(this.tools(), judgeOf(this, signal), r.text, this.video?.seenAt) : null;
      if (back?.push) { t.push({ role: "user", content: back.push }, { kind: "verify", run: this.id }); this.status("planning", "verifying"); continue; }
      if (back?.end) return this.finish(false, back.end, "error", "not verified");
      if (!results.length) { if (r.text) await showOpened(this); const own = notDoneClaim(r.text, [this.instruction]); return own ? this.finish(false, own, "error", "said not done") : this.finish(!!r.text, r.text || "The model gave no answer."); } // #59; a "NOT DONE:" answer ends unfinished
    }
  }

  // The budget ran out: one more request, without acting, for a progress report the user can
  // continue from. Returns the result, or null when a steer arrived meanwhile.
  async pause(budget) {
    const why = budget.reason();
    this.status("planning", "wrapping up");
    this.ctl = new AbortController();
    const signal = this.ctl.signal;
    let text = "";
    try {
      const r = await this.brain.turn({
        messages: [...this.view(), wrapUp(why)], tools: this.tools(), toolChoice: "none", signal,
        onText: (delta) => this.emit({ type: "text", delta }), onToolCall: () => {},
      });
      this.stats.turns++;
      this.stats.model_ms += r.ms ?? 0;
      text = (r.text ?? "").trim();
    } catch (e) {
      if (!signal.aborted) this.rt.log?.(`agent: wrap-up failed: ${e.message}`);
    }
    if (this.stopped) return this.finish(false, "Stopped.", "stopped");
    if (this.inbox.length) return null;
    return this.finish(false, text || `Paused: ${why}. Reply "continue" to resume.`, "error", `paused: ${why}`);
  }

  /** The pop-ups of a page just opened (src/popups/). An instant "open x" does not wait for them. */
  async clearPage(app, said) {
    if (!said.startsWith("ok")) return "";
    const alone = this.brain?.name === "instant", cleared = afterOpen(this.rt, app, { said: this.said, alone });
    return alone ? "" : cleared;
  }

  saidMessages() { return this.said.map((content) => ({ role: "user", content })); }

  tools() {
    if (this.fixedTools) return this.shots.tools(this.fixedTools); // a local model: the same list every time (local.js)
    const all = toolsFor(this.saidMessages(), { canDraw: this.canDraw, drawing: this.drawing, canQuit: !!this.rt.engine?.x?.canQuit, shots: !!this.context?.point?.batch, screenDraw: !!this.context?.screenDraw });
    return this.shots.tools(this.only ? all.filter((t) => this.only.has(t.function.name)) : all);
  }
}
