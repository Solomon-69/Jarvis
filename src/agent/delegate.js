// Delegated runs: the command bar's words go to the big model of an MCP agent (Claude Code over a
// channel, src/channel/bridge.js) instead of the built-in planner. That agent makes every
// decision; this service only executes its observe/act/open_app calls (local vision grounding,
// local waits) and reports them to the HUD as the same status/tool/step/text/final events.
// A channel message reaches a busy agent only on its next turn, so steer and stop act here:
//   steer  aborts the acts in flight and returns the user's words as its tool result; a call that
//          starts while words are unread is not run and returns them instead; words nobody picked
//          up in STEER_PUSH_MS are pushed over the channel
//   stop   aborts the acts in flight and ends the run; later calls for it are refused
// Like a built-in run, a delegated run works on a thread (thread.js): its instruction, steers, tool
// calls with their results and its answer join the thread log (carry.js), and the task sent to the
// agent carries the thread's memory when the agent may not have it (channel.js taskFor).
import { GUESSED, guessed, heard } from "./addresses.js";
import { isNativeTool, nativeContext, runNativeTool } from "./native-tools/index.js";
import { byHand } from "../fast/by-hand.js";
import { rulesOf, withRules, withSkipped } from "../rules/index.js";
import { withContext } from "./thread.js";
import { plannerName, NO_BRAIN, NO_BRAIN_TEXT } from "./planner-pick.js";
import { agentSettings } from "./settings.js";
import { logCall } from "./carry.js";
import { openApp, openSettings, wantsDraw } from "./tools.js";
import { stageOf } from "./stage.js";
import { answerBox } from "./box-words.js";
import { setSubject } from "./subject.js";
import { keep, note as noteStep, replay } from "./routines.js";
import { openWeb, webTarget } from "./weblink.js";
import { afterOpen, clearInResult } from "../popups/watch.js";
import { resizeBar } from "./bar.js"; import { placeBar } from "./barplace.js";
import { changeSettings } from "./appsettings.js";
import { hasShortcutArgs, wantsShortcutChange } from "./shortcuts.js";
import { lookupProductDocs } from "./product-docs.js";
import { forwardPoints } from "../point/agent-tool.js";
import { markScreen } from "../point/mark.js";
import { agentName, resolveStep } from "../step.js";
import { isDrawAction } from "../discovery/index.js";
import { togetherPlans, drawsIn, actTogether } from "./together.js";
import { DelegateOutcome } from "./delegate-verdict.js";
import { fastAct, fastObserve, appFor } from "../fast/plan.js";
import { OWN, ownHelp } from "../fast/tools.js";
import { Stages } from "./stages.js";
import { afterRun } from "../maps/after.js";

export const CLIENT = "claude-code-channel"; // log name of calls that come through the bridge
const STEER_PUSH_MS = Number(process.env.OPENSKYDIVE_STEER_MS ?? 250); // was 4 s, which the user waited out after every addition
const IDLE_MS = 180000; // no tool call and no reply for this long: the agent has dropped the task
const STOPPED = "(Stopped by the user before finishing.)";
const text = (t, isError = false) => ({ content: [{ type: "text", text: t }], ...(isError && { isError: true }) });

export class DelegateRun {
  constructor({ id, instruction, context, hub, rt, emit, thread = null }) {
    Object.assign(this, { id, instruction, context, hub, rt, thread, threadId: thread?.id ?? null, provider: undefined });
    this.emit = (e) => emit({ ...e, run_id: id, t: Date.now() });
    this.said = [instruction];
    this.rules = rulesOf(this.said); // the fixed rules (src/rules/)
    this.inbox = [];
    this.latest = new Map(); // app -> newest AX text, for naming element targets in step events
    this.stats = { turns: 0, tool_calls: 0, model_ms: 0, started: Date.now() };
    this.stages = new Stages();
    this.did = []; // the steps that worked, for the maps (src/maps/after.js)
    this.settled = new Promise((ok) => (this.settle = ok));
    this.ctls = new Set(); // one per tool call in flight (act_together runs several plans under one)
    this.outcome = new DelegateOutcome(); // what the reply is checked against (delegate-verdict.js)
  }

  abortAll(reason) {
    if (!this.ctls.size) return false;
    for (const c of this.ctls) c.abort(new Error(reason));
    return true;
  }

  status(state, message) { this.emit({ type: "status", state, ...(message && { message }) }); }

  start(after) {
    const go = async () => {
      if (after) await after.catch(() => {});
      if (this.result) return;
      const fresh = this.joinThread();
      if (await answerBox(this).catch(() => false) || this.result) return; // a box and the button they mean: no agent is asked
      const saved = replay(this); // done once by the agent: the same steps again
      if (saved && (await saved.catch((e) => { this.rt.log?.(`routine: ${e.message}`); return false; }) || this.result)) return;
      // Wait for a bridge only when one dropped lately (a restart); with none, say so at once.
      if (!this.hub.attached() && this.hub.lastDetach) await this.hub.waitAttach();
      if (this.result) return;
      this.status("planning", this.hub.label());
      if (!(await this.hub.sendTask(this, fresh))) return this.noAgent();
      this.stages.sent();
      this.arm();
    };
    return go().then(() => this.settled, (e) => this.finish(false, `Error: ${e.message}`, "error"));
  }

  // Nothing can decide the task: no MCP agent and no usable planner model. With no brain chosen at all the final
  // event carries code "no_model", which the app shows in its own language with a button to choose one.
  noAgent() {
    let picked = NO_BRAIN, decider = "auto";
    try {
      const s = agentSettings(this.rt);
      decider = s.decider ?? "auto";
      picked = plannerName(this.rt, s, this.hub.runs?.reach);
    } catch { /* no settings: none chosen */ }
    if (picked === NO_BRAIN && decider !== "mcp") { this.code = "no_model"; return this.finish(false, NO_BRAIN_TEXT, "error"); }
    this.code = "no_agent";
    return this.finish(false, "No agent is connected to the command bar. Connect one over MCP (for Claude Code: `jarvis claude`; other agents: docs/clients), or pick a planner model in the Agent menu.", "error");
  }

  // Take the thread (the previous run on it has settled) and log the instruction. Returns whether
  // the thread had no history before this run.
  joinThread() {
    const t = this.thread;
    if (!t) return false;
    t.busy = true;
    t.lastActive = Date.now();
    t.activate();
    const fresh = !t.log.length && !t.observations && !t.currentTask;
    this.runStart = t.log.length;
    t.push({ role: "user", content: withContext(this.instruction, this.context) }, { kind: "instruction", run: this.id });
    return fresh;
  }

  // Watchdog: an agent that neither calls a tool nor replies has dropped the task.
  arm() {
    clearTimeout(this.idle);
    if (!this.result) this.idle = setTimeout(() => this.finish(false, "The MCP agent stopped answering.", "error"), IDLE_MS).unref();
  }

  steer(t, context) {
    if (this.result) return;
    this.said.push(t);
    this.inbox.push(withContext(t, context));
    this.thread?.push({ role: "user", content: withContext(t, context) }, { kind: "steer", run: this.id });
    this.status("planning", "steered");
    if (this.abortAll("steered by the user")) return;
    clearTimeout(this.push);
    this.push = setTimeout(() => {
      if (this.result || !this.inbox.length) return;
      if (this.abortAll("steered by the user")) return;
      this.hub.send({ type: "steer", run_id: this.id, text: this.takeInbox() });
    }, STEER_PUSH_MS).unref();
  }

  stop() {
    if (this.result) return;
    this.stopped = true;
    this.abortAll("stopped by the user");
    this.finish(false, "Stopped.", "stopped");
  }

  takeInbox() { return this.inbox.splice(0).join("\n"); }

  // The user's newer words, appended to a tool result so the agent sees them this turn.
  withInbox(result) {
    if (!this.inbox.length) return result;
    const note = `\n\nThe user said while you were working (follow this; it may change the task):\n${this.takeInbox()}`;
    const content = [...(result.content ?? [])];
    const i = content.findIndex((c) => c.type === "text");
    if (i >= 0) content[i] = { ...content[i], text: content[i].text + note };
    else content.unshift({ type: "text", text: note.trim() });
    return { ...result, content };
  }

  finish(ok, answer, state = ok ? "done" : "error", message) {
    if (this.result) return this.result;
    clearTimeout(this.idle);
    clearTimeout(this.push);
    const ms = Date.now() - this.stats.started;
    const made = ok && /^(?:please )?(?:make|create|add|start|write) (?:a |me a )?(?:new )?note (?:called|named|titled) ["“]?(.{2,80}?)["”]?[.!]?$/i.exec(this.instruction.trim());
    if (made) setSubject({ note: made[1] }); // "add milk to it" comes next
    const t = this.thread;
    if (t && this.runStart !== undefined) {
      t.push({ role: "assistant", content: state === "stopped" ? STOPPED : answer }, { kind: "answer", run: this.id });
      t.busy = false;
      t.lastActive = Date.now();
    }
    this.result = { ok, text: answer, state, ...(this.code && { code: this.code }), ...this.stats, ms };
    this.emit({ type: "final", ok, text: answer, ...(this.code && { code: this.code }), turns: this.stats.turns, tool_calls: this.stats.tool_calls, ms, thread_id: t?.id ?? null, ...(this.stats.tool_calls && { stages: this.stages.summary() }) });
    this.status(state, message);
    this.settle(this.result);
    if (ok) setImmediate(() => { try { keep(this, answer); } catch (e) { this.rt.log?.(`routine: ${e.message}`); } }); // after the call that ended it is noted
    if (this.did.length) setTimeout(() => afterRun(this, ok).catch((e) => this.rt.log?.(`map: ${e.message}`)), 1500).unref();
    return this.result;
  }

  release() { this.inbox = []; this.thread = null; }

  // One tool call from the agent for this run. A call that is answered while the run is open
  // enters the thread log (before the user's newer words are appended to its result).
  async call(name, args = {}, view = null) {
    if (this.stopped) return text("The user stopped this task. Do not continue it and do not call more tools for it.", true);
    this.arm();
    if (name === "reply") return this.reply(String(args.text ?? ""), args.done);
    if (view && name === "own") {
      if (!args.args || !OWN[args.topic]) return text(ownHelp(args.topic));
      [name, args] = [OWN[args.topic], args.args];
    }
    heard(this.instruction, this.context, this.said);
    const made = guessed(args);
    if (made.length) return text(GUESSED(made), true);
    const before = this.latest.get(args.app) ?? (this.latest.size === 1 ? [...this.latest.values()][0] : null);
    const result = view && name === "act" ? await fastAct(this, args, view) : view && name === "observe" ? await fastObserve(this, args, view) : view ? await this.withSay(name, args) : await this.execute(name, args);
    heard(result.content?.map((c) => c.text));
    noteStep(this, name, args, result, before);
    if (result.said) return result;
    this.outcome.note(name, args, result);
    if (this.thread && !this.result) logCall(this.thread, this.id, name, args, result);
    return this.stopped ? text("The user stopped this task. Do not continue it.", true) : this.withInbox(result);
  }

  // The words for the user come with the call and go out by themselves when it worked: one round trip to the agent less.
  async withSay(name, { say, ...args }) {
    const result = await this.execute(name, args);
    if (!say || result.isError || this.stopped || this.inbox.length) return result;
    this.outcome.note(name, args, result);
    if (this.thread && !this.result) logCall(this.thread, this.id, name, args, result);
    const shown = this.reply(String(say), true);
    return shown.content[0].text === "Shown to the user." ? { ...result, content: [...result.content, ...shown.content], said: true } : result;
  }

  async execute(name, args) {
    if (this.inbox.length) return text(`not run: the user spoke before this ${name} started.`, true);
    const together = name === "act_together" ? togetherPlans(args) : null;
    if (together?.error) return text(`error: ${together.error}`, true);
    // draw takes the real mouse and the front app: only for a task where the user asked for a picture.
    const draws = name === "act" ? Array.isArray(args.steps) && args.steps.some((s) => s && "draw" in s)
      : isDrawAction(name, args) ? true : !!together && drawsIn(together.plans);
    if (draws && !wantsDraw(this.said.map((content) => ({ role: "user", content })))) {
      return text("not run: draw moves the user's mouse and front app; use it only when the user asks for a drawing.", true);
    }
    this.stats.tool_calls++;
    this.emit({ type: "tool", name, args, state: "started" });
    this.status("acting", name);
    const t0 = this.stages.begin(name);
    const ctl = new AbortController();
    this.ctls.add(ctl);
    const signal = ctl.signal;
    let result;
    try {
      if (name === "act" && args.app && !draws) await stageOf(this).enter(args.app); // the user sees the app that is worked in (stage.js)
      result = name === "open_app" ? await this.open(args) : name === "open_settings" ? await this.settings()
        : name === "resize_bar" ? await this.resize(args) : name === "place_bar" ? await this.place(args) : name === "change_settings" ? await this.changeSettings(args)
        : isNativeTool(name) ? await this.direct(name, args, signal)
        : name === "product_docs" ? this.productDocs(args)
        : name === "forward_points" ? await this.forwardPoints(args)
        : name === "mark_screen" ? await this.markScreen(args)
        : together ? await actTogether(together.plans, (plan, cursor) => withRules(this.rules, () => this.rt.call("act", plan, CLIENT, { signal, onStep: (s) => this.stepped(s, cursor) })))
          : await withRules(this.rules, () => this.rt.call(name, args, CLIENT, { signal, onStep: (s) => this.stepped(s) }));
      // A cookie question over the page is answered here, so no step of the agent is spent on it (src/popups/).
      if ((name === "observe" || name === "act") && args.app && !signal.aborted && await clearInResult(this.rt, String(args.app), result.content?.map((c) => c.text ?? "").join("\n"))) {
        result = name === "observe" ? await withRules(this.rules, () => this.rt.call(name, args, CLIENT, { signal }))
          : { ...result, content: [...result.content, text("A cookie question that covered the page was answered meanwhile: observe again before using element numbers.").content[0]] };
      }
    } catch (e) {
      result = text(`error: ${e.message}`, true);
    } finally { this.ctls.delete(ctl); }
    if (signal.aborted) result = text(`interrupted: ${signal.reason?.message ?? "aborted"} before the step finished.`, true);
    const note = result.content?.find((c) => c.type === "text")?.text ?? "";
    this.remember(name, args, note);
    const timing = this.stages.end(name, t0, result);
    this.emit({ type: "tool", name, state: result.isError ? "failed" : "done", ms: Date.now() - t0, note: note.slice(0, 300), ...(timing && { timing }) });
    if (!this.result) this.status("planning");
    return result;
  }

  // A whole job in one call, without the screen (native-tools/).
  async direct(name, args, signal) {
    const r = (await byHand(this, name, args)) ?? await withRules(this.rules, () => runNativeTool(name, args, nativeContext(this, signal)));
    stageOf(this).show(name, args, r);
    return text(r.text, r.text.startsWith("error"));
  }

  // The answer for the command bar. Words the user added since the agent last looked keep the run
  // open: they go back as the result and the agent replies again when it has handled them.
  reply(answer, done) {
    if (this.result) return text("This task already ended; the reply was not shown.", true);
    if (this.inbox.length) {
      if (answer) this.emit({ type: "text", delta: answer });
      if (answer) this.thread?.push({ role: "assistant", content: answer }, { kind: "note", run: this.id });
      return this.withInbox(text("Not shown as final yet."));
    }
    // Not done (the agent said so, or a high-risk app refused the work): shown as unfinished, with why (delegate-verdict.js).
    const v = this.outcome.verdict(answer, done, this.said);
    if (v.code) this.code = v.code;
    this.finish(v.ok, withSkipped(v.text, this.rules), v.ok ? "done" : "error", v.why ?? undefined);
    return text("Shown to the user.");
  }

  // Bringing an app to the front is a foreground request: it waits for any drawing and runs alone
  // (lanes.js, desk.js); a background launch waits only for its app.
  async open({ app, front = false, url, search, file }) {
    if (!app && !file) return text("error: app is required", true);
    if (file) {
      const by = app ?? appFor(file);
      stageOf(this).is(by);
      await this.queued(() => withRules(this.rules, () => openApp(by, { front: stageOf(this).on || front, file })), { reset: false, exclusive: true, label: `${CLIENT} open file (foreground)` });
      return text(`ok: ${by} opened ${String(file).split("/").pop()}`);
    }
    const stage = stageOf(this);
    front = await stage.bring(front);
    const web = webTarget(String(app), { url, search });
    if (web?.error) return text(`error: ${web.error}`, true);
    if (web) {
      const said = await this.queued(() => openWeb(String(app), web, { x: this.rt.engine?.x, ...stage.web(app) }), { reset: false, exclusive: true, label: `${CLIENT} open_app ${app} ${web.url} (foreground)` });
      return text(said + (said.startsWith("ok") ? await afterOpen(this.rt, String(app), { said: this.said }) : ""), said.startsWith("error"));
    }
    stage.is(app);
    const x = this.rt.engine?.x;
    await this.queued(async () => {
      let raised = false;
      if (front && x?.raise) { try { raised = await x.raise(String(app)); } catch (e) { this.rt.log?.(`open_app: raise ${app}: ${e.message}`); } }
      if (!raised) await withRules(this.rules, () => openApp(String(app), { front: !!front }));
    }, { reset: false, ...(front ? { exclusive: true } : { app: String(app) }), label: `${CLIENT} open_app ${app}${front ? " (foreground)" : ""}` });
    return text(front ? `ok: ${app} is now the front app` : `ok: ${app} is running in the background`);
  }

  async settings() {
    await this.queued(() => openSettings(), { reset: false, exclusive: true, label: `${CLIENT} open_settings (foreground)` });
    return text("ok: Jarvis Settings is open in front of the user");
  }

  queued(fn, opts) { return this.rt.run ? this.rt.run(fn, opts) : fn(); }

  async resize(args) {
    const note = await resizeBar(args);
    return text(note, note.startsWith("error"));
  }

  async place(args) { const note = await placeBar(args); return text(note, note.startsWith("error")); }

  async changeSettings(args) {
    if (hasShortcutArgs(args) && !wantsShortcutChange(this.said.map((content) => ({ role: "user", content })))) {
      return text("error: shortcuts can only be changed when the user directly asks to change them in the command bar", true);
    }
    const note = await changeSettings(args);
    return text(note, note.startsWith("error"));
  }

  productDocs(args) {
    const note = lookupProductDocs(args);
    return text(note, note.startsWith("error"));
  }

  async forwardPoints(args) {
    const note = await forwardPoints(this.rt.points, args);
    return text(note, note.startsWith("error"));
  }

  async markScreen(args) {
    const note = await markScreen({ args, context: this.context, emit: this.emit, points: this.rt.points });
    return text(note, note.startsWith("error"));
  }

  remember(name, args, note) {
    if (!args.app) return;
    if (name === "observe" && !note.startsWith("jarvis")) this.latest.set(args.app, note);
    if (name === "act") {
      try { const s = JSON.parse(note).state; if (s) this.latest.set(args.app, s); } catch { /* error text */ }
    }
  }

  // Step event in global screen points, with the attached channel agent's name; a plan of
  // act_together adds its cursor name, so each plan has its own cursor on screen.
  stepped(step, cursor) { this.onStep(step, cursor).catch(() => {}); } // told alongside: no step waits for being shown
  async onStep(step, cursor) {
    this.stages.step();
    const ev = await resolveStep(this.rt.engine.x, this.latest.get(step.app), step);
    const raw = this.hub.label();
    this.emit({ ...ev, agent: cursor ? `${agentName(raw)} · ${cursor}` : agentName(raw), agent_id: `channel:${raw}${cursor ? `#${cursor}` : ""}` });
  }
}
