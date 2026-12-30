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
import { noteForTalk } from "./aside.js";
import { GUESSED, guessed, heard } from "./addresses.js";
import { rulesOf, withSkipped } from "../rules/index.js";
import { withContext } from "./thread.js";
import { plannerName, NO_BRAIN, NO_BRAIN_TEXT } from "./planner-pick.js";
import { agentSettings } from "./settings.js";
import { logCall, userWords } from "./carry.js";
import { answerBox } from "./box-words.js";
import { setSubject } from "./subject.js";
import { keep, note as noteStep, replay } from "./routines.js";
import { claimsDone, DelegateOutcome } from "./delegate-verdict.js";
import { GoesOn } from "./goes-on.js";
import { LOOK_MS, lookAfter } from "./resume.js";
import { Proof } from "./proof.js";
import { RuleWatch } from "./kept-rules.js";
import { fastAct, fastObserve } from "../fast/plan.js";
import { OWN, ownHelp } from "../fast/tools.js";
import { Stages } from "./stages.js";
import { leaveTidy } from "./leave-tidy.js";
import { frontApp } from "../executor/pen.js"; import { sightOf } from "./out-of-sight.js";
import { afterRun } from "../maps/after.js";
import { text } from "./delegate-common.js";
import { DelegateTools } from "./delegate-tools.js";
import { waiting } from "./look-up/meanwhile.js";
import { alsoRead, newsOf, pagesRead, wrote } from "./look-up/against-pages.js";

const STEER_PUSH_MS = Number(process.env.OPENSKYDIVE_STEER_MS ?? 250); // was 4 s, which the user waited out after every addition
const STOPPED = "(Stopped by the user before finishing.)";
export class DelegateRun extends DelegateTools {
  constructor({ id, instruction, context, hub, rt, emit, thread = null }) {
    super();
    Object.assign(this, { id, instruction, context, hub, rt, thread, threadId: thread?.id ?? null, provider: undefined });
    this.emit = (e) => emit({ ...e, run_id: id, t: Date.now() });
    this.said = [instruction];
    this.rules = rulesOf(this.said); // the fixed rules (src/rules/)
    this.rules.speaking = context?.speaking; // begun before the sentence was over (live/live.js)
    this.inbox = [];
    this.latest = new Map(); // app -> newest AX text, for naming element targets in step events
    this.stats = { turns: 0, tool_calls: 0, model_ms: 0, started: Date.now() };
    this.stages = new Stages();
    this.did = []; // the steps that worked, for the maps (src/maps/after.js)
    this.settled = new Promise((ok) => (this.settle = ok));
    this.ctls = new Set(); // one per tool call in flight (act_together runs several plans under one)
    this.kept = new RuleWatch(this.context?.rules); // what the user asked to be done first in a place
    this.proof = new Proof(); // no "done" that the screen does not show
    this.goesOn = new GoesOn(); // "not done" is no end while something can still be tried
    this.outcome = new DelegateOutcome(); // what the reply is checked against (delegate-verdict.js)
  }

  abortAll(reason) {
    if (!this.ctls.size) return false;
    if (this.whole && reason === "steered by the user") return true; // a job of a few seconds is finished first (by-hand.js): cut in half, it was done twice
    for (const c of this.ctls) c.abort(new Error(reason));
    return true;
  }

  /** Ends what is being done, and what is still being written begins no further step. False when nothing was going on. */
  halt(why) { const writing = this.live; this.plan?.halt(why); return this.abortAll(why === "the user said something new" ? "steered by the user" : why) || !!writing; }

  status(state, message) { this.emit({ type: "status", state, ...(message && { message }) }); }

  start(after) {
    this.unsent = true;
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
      const sent = await this.hub.sendTask(this, fresh);
      this.unsent = false;
      if (!sent) return this.noAgent();
      if (this.inbox.length) this.pushSoon();
      this.stages.sent();
      this.hub.runs?.offline?.watch(this, this.hub.runs);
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
    t.push({ role: "user", content: withContext(this.instruction, this.context) }, { kind: "instruction", run: this.id, said: this.instruction });
    return fresh;
  }

  // Watchdog: an agent that neither calls a tool nor replies has dropped the task: it is given it once more (resume.js).
  arm(quiet = 0) {
    clearTimeout(this.idle);
    if (this.result) return;
    const mine = this.idle = setTimeout(async () => {
      const cared = this.ctls.size > 0 || await lookAfter(this.hub, this, quiet + LOOK_MS).catch((e) => { this.rt.log?.(`channel: ${e.message}`); return false; });
      if (this.result || this.idle !== mine) return; // a sign of life meanwhile
      if (cared) this.arm(quiet + LOOK_MS); else this.finish(false, "The AI stopped answering.", "error");
    }, LOOK_MS);
    mine.unref();
  }

  // soft: the sentence goes on. Nothing is stopped for it; the words come with the next tool result.
  // weak: nobody is sure that the words were meant for Jarvis (the television). They may change the work, but give no leave to send, buy or delete.
  steer(t, context, { soft = false, weak = false } = {}) {
    if (this.result) return;
    if (!weak) this.said.push(t);
    (this.told ??= [this.instruction]).push(t);
    this.soft = soft && (this.soft || !this.inbox.length);
    this.inbox.push(withContext(t, context));
    this.thread?.push({ role: "user", content: withContext(t, context) }, { kind: "steer", run: this.id, said: t });
    if (!soft) this.status("planning", "steered");
    if (!soft && this.halt("the user said something new")) return; // the words come with the result of the call
    this.pushSoon();
  }

  // Not before the task itself: the AI got "and tell me what a spring tide is" as its next words, and then a task without them (30 Dec 2026). They go with the task (channel.js send).
  pushSoon() {
    clearTimeout(this.push);
    this.push = setTimeout(() => {
      if (this.unsent || this.result || !this.inbox.length || (this.soft && (this.ctls.size || this.live))) return;
      if (this.halt("the user said something new")) return;
      this.hub.send({ type: "steer", run_id: this.id, text: this.takeInbox() });
    }, STEER_PUSH_MS).unref();
  }

  stop() {
    if (this.result) return;
    this.stopped = true;
    this.rt.executor?.halt?.(); // first of all: what the helper is doing at this moment ends, and no key stays down
    this.halt("stopped by the user");
    this.finish(false, "Stopped.", "stopped");
    this.hub?.attached?.()?.stopTurn?.(); // and the thought that has not become a step yet
  }

  takeInbox() { return this.inbox.splice(0).join("\n"); }

  // The user's newer words, appended to a tool result so the agent sees them this turn.
  withInbox(result) {
    if (!this.inbox.length) return result;
    const note = `\n\n${this.soft ? "The user went on speaking (the same request goes on)" : "The user said while you were working (follow this; it may change the task. What is done and still fits stays: alter only what these words are about)"}:\n${this.takeInbox()}`;
    const content = [...(result.content ?? [])];
    const i = content.findIndex((c) => c.type === "text");
    if (i >= 0) content[i] = { ...content[i], text: content[i].text + note };
    else content.unshift({ type: "text", text: note.trim() });
    return { ...result, content };
  }

  finish(ok, answer, state = ok ? "done" : "error", message) {
    if (this.result) return this.result;
    if (!ok) this.halt("the task is over");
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
    if (this.rt.executor?.holding) this.rt.executor.halt(); // no key outlives its task
    this.result = { ok, text: answer, state, ...(this.code && { code: this.code }), ...this.stats, ms };
    this.emit({ type: "final", ok, text: answer, ...(this.code && { code: this.code }), turns: this.stats.turns, tool_calls: this.stats.tool_calls, ms, thread_id: t?.id ?? null, ...(this.stats.tool_calls && { stages: this.stages.summary() }) });
    this.status(state, message);
    this.settle(this.result);
    if (ok && this.stats.tool_calls) this.left = leaveTidy(this, { pages: this.pagesAfter }, { front: async () => { const app = sightOf(this.rt).front(this.id); return app ? { name: app } : frontApp(); } }).then((closed) => { if (closed?.length) this.rt.sight?.closedPages(this.id); return closed; }).catch((e) => this.rt.log?.(`leave tidy: ${e.message}`));
    if (ok) setImmediate(() => { try { keep(this, answer); } catch (e) { this.rt.log?.(`routine: ${e.message}`); } }); // after the call that ended it is noted
    if (this.did.length) setTimeout(() => afterRun(this, ok).catch((e) => this.rt.log?.(`map: ${e.message}`)), 1500).unref();
    return this.result;
  }

  release() { this.inbox = []; this.thread = null; }

  /** Claude has begun to write an act: its steps are carried out as they come (fast/feed.js), and the call itself finds them done. */
  begin(feed, view) {
    if (this.stopped || this.result || this.inbox.length || this.live) return false;
    this.arm();
    heard(this.instruction, this.context, this.said);
    feed.done = this.cut ?? [];
    this.live = feed;
    feed.over = fastAct(this, {}, view, feed).catch((e) => text(`error: ${e.message}`, true));
    return true;
  }

  /** The answer Claude was writing got lost on the way. What of it was done is kept, so that it is not done twice; its words for the next answer. */
  async cutOff(told = false) {
    const feed = this.live;
    if (!feed) return "";
    feed.lost();
    await feed.over;
    this.live = null;
    const did = feed.steps.slice(0, feed.ran);
    this.cut = told ? null : did; // told of them, it goes on after them; else the same answer comes again from its beginning
    return did.length ? `Already carried out from the lost answer: ${JSON.stringify(did)}` : "";
  }

  /** An act: the steps of the call, or what is left of them when they were carried out while it was written. */
  async act(args, view) {
    const feed = this.live;
    this.live = null;
    if (feed && (feed.halted || feed.matches(args))) { this.cut = null; return feed.over; }
    if (feed) { feed.lost(); await feed.over; this.cut = feed.steps.slice(0, feed.ran); }
    const done = this.cut ?? [];
    this.cut = null;
    return fastAct(this, args, view, null, done);
  }

  // One tool call from the agent for this run. A call that is answered while the run is open
  // enters the thread log (before the user's newer words are appended to its result).
  async call(name, args = {}, view = null) {
    if (this.stopped) return text("The user stopped this task. Do not continue it and do not call more tools for it.", true);
    this.arm();
    if (name === "reply" && this.rules.speaking?.open) { await this.rules.speaking.over; this.arm(); } // the answer comes after the question
    if (name === "reply") { await pagesRead(this); this.pagesAfter = args.pages; if (!this.stopped) this.arm(); return this.reply(String(args.text ?? ""), args.done); }
    if (view && name === "own") {
      if (!args.args || !OWN[args.topic]) return text(ownHelp(args.topic));
      [name, args] = [OWN[args.topic], args.args];
    }
    heard(this.instruction, this.context, this.said);
    const made = guessed(args); if (made.length && !(name === "act" && this.live)) return text(GUESSED(made), true); // steps that were read along are looked at one by one
    const before = this.latest.get(args.app) ?? (this.latest.size === 1 ? [...this.latest.values()][0] : null);
    const result = await (this.atWork = view && name === "act" ? this.act(args, view) : view && name === "observe" ? fastObserve(this, args, view) : view ? this.withSay(name, args) : this.execute(name, args));
    heard(result.content?.map((c) => c.text));
    noteStep(this, name, args, result, before);
    noteForTalk(this, args, result);
    alsoRead(this, name, args, result);
    const news = result.said ? "" : newsOf(this);
    if (news) result.content.push({ type: "text", text: news });
    const rule = result.isError ? "" : this.kept.saw(name, args);
    if (rule) result.content.push({ type: "text", text: rule });
    if (result.said) return result;
    this.proof.tool(name, result, name === "observe" ? [...this.latest.values()].at(-1) : "");
    this.outcome.note(name, args, result);
    this.goesOn.tool(name);
    if (this.thread && !this.result) logCall(this.thread, this.id, name, args, result);
    return this.stopped ? text("The user stopped this task. Do not continue it.", true) : this.withInbox(result);
  }

  // The words for the user come with the call and go out by themselves when it worked: one round trip to the agent less.
  async withSay(name, { say, ...args }) {
    const result = await this.execute(name, args);
    if (!result.isError) { wrote(this, name, args); if (say) await pagesRead(this); }
    if (!say || result.isError || this.stopped || this.inbox.length || waiting(this.rt, this)) return result; // what was read meanwhile comes first
    const doubt = newsOf(this);
    if (doubt) return { ...result, content: [...result.content, text(doubt).content[0]] };
    this.outcome.note(name, args, result);
    if (this.thread && !this.result) logCall(this.thread, this.id, name, args, result);
    const shown = this.reply(String(say), true);
    return shown.content[0].text === "Shown to the user." ? { ...result, content: [...result.content, ...shown.content], said: true } : result;
  }

  // The answer for the command bar. Words the user added since the agent last looked keep the run
  // open: they go back as the result and the agent replies again when it has handled them.
  reply(answer, done) {
    if (this.result) return text(this.stopped ? "The user stopped this task. Do not continue it." : "This task already ended; the reply was not shown.", true);
    if (this.inbox.length) {
      if (answer) this.emit({ type: "text", delta: answer });
      if (answer) this.thread?.push({ role: "assistant", content: answer }, { kind: "note", run: this.id });
      return this.withInbox(text("Not shown as final yet."));
    }
    const unseen = newsOf(this); if (unseen) return text(`Not shown as final yet. ${unseen}`);
    const first = this.kept.missing();
    if (first && claimsDone(answer, done, this.said)) return text(first, true);
    const against = this.proof.against(claimsDone(answer, done, this.said));
    if (against?.ask) return text(against.ask, true);
    if (against?.not) done = false, answer = against.not;
    // Not done (the agent said so, or a high-risk app refused the work): shown as unfinished, with why (delegate-verdict.js).
    const v = this.outcome.verdict(answer, done, this.said, this.thread ? userWords(this.thread.log) : []);
    const more = v.ok ? null : this.goesOn.against(answer, { said: this.said, refused: Boolean(this.outcome.refused) });
    if (more) return text(more, true);
    const rest = v.ok ? this.goesOn.offers(answer, { said: this.said }) : null;
    if (rest) return text(rest, true);
    if (v.code) this.code = v.code;
    this.finish(v.ok, withSkipped(v.text, this.rules), v.ok ? "done" : "error", v.why ?? undefined);
    return text("Shown to the user.");
  }
}
