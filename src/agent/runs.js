// Agent runs for the HUD: one active run at a time (one UI), an event log that late SSE
// subscribers can replay (Last-Event-ID), brain selection per run, and the thread the runs
// continue (thread.js), with its observational memory (observer.js). When an MCP agent is attached
// over the channel (channel.js), runs are delegated to it: its model decides, this service executes.
import { watchFirstOpen } from "./first-open.js";
import { randomUUID } from "node:crypto";
import { AgentRun } from "./loop.js";
import { ChatBrain } from "./chat.js";
import { RealtimeBrain } from "./realtime.js";
import { DoubaoBrain } from "./doubao.js";
import { agentSettings, plannerConfig, recentTasks, systemPrompt, AgentMemory, saveAgentSettings } from "./settings.js";
import { Threads } from "./thread.js";
import { limitsFor } from "./projection.js";
import { scheduleObservation } from "./observer.js";
import { contextTokens } from "../config.js";
import { Channel } from "./channel.js";
import { wantsDraw, drawNote, osWords, drawTarget, screenDrawNote } from "./tools.js";
import { taskNotes } from "./notes.js";
import { isLocal } from "../status.js";
import { agentName } from "../step.js";
import { HeldTake, classifyIntent, plainRequest, joinTakes } from "./intent.js";
import { Resident } from "./resident.js";
import { drawSettings } from "./reasoning.js";
import { deciderInfo, setDecider } from "./decider.js";
import { PlannerFailure } from "./planner-failure.js";
import { apart, going } from "./next.js";
import { besideRun, pointed, readsAsRequest, startInstant } from "./instant.js";
import { EarlyClauses } from "./early-clauses.js";
import { startSuite } from "../suite/runner.js";
import { LOCAL_PROMPT, localOptions, warm } from "./local.js";
import { switchRun } from "./switch.js";
import { Tasks } from "./tasks.js";
import { Reach } from "./reach.js";
import { hands } from "../hands.js";
import { EarlyActions } from "./early.js";
import { LookAhead } from "./lookahead.js";
import { preflightFor } from "./preflight.js";
import { plannerName, isPreset, NO_BRAIN, NO_BRAIN_TEXT } from "./planner-pick.js";
import { wordsLang } from "./narrate.js";
import { humanFinal } from "./human.js";
import { VoiceOut } from "./voiceout.js";
import { SpokenLines } from "./tts.js"; import { mergeStepsOn, skipClosingOn } from "./closing.js";

const KEEP_EVENTS = 2000;
// The words said during an instant action begin their own run this much after the app is told its id, so it misses none of its events.
const ADOPT_MS = 80, delay = (ms) => new Promise((ok) => setTimeout(ok, ms));
const KEEP_RUNS = 50;
const MODES = ["continue", "new", "same"];

const WAKE_AFTER_MS = 10 * 60_000;

/** The last request once more, in full: it runs as if it had been said again. */
const AGAIN = /^(?:please )?(?:do|run|repeat) (?:that|it|this)(?: once)?(?: again| more)?[.!]?$|^(?:once more|same again|again)[.!]?$/i;

export class RunManager {
  // `brains` (tests): { planner(provider) -> brain, memory() -> brain } in place of real ones.
  constructor(rt, brains = {}) {
    this.rt = rt;
    this.brains = brains;
    this.events = [];
    this.seq = 0;
    this.subs = new Set();
    this.runs = new Map();
    this.active = null;
    this.memory = new AgentMemory(rt.cfg.logDir);
    this.threads = new Threads(this.memory);
    this.channel = new Channel(rt, this);
    this.line = []; // requests said during a task that ask for something else (next.js), done one after the other
    this.heldTake = new HeldTake(); // a voice take left out, which the next one may continue (intent.js)
    this.resident = new Resident(rt, this); // same edit, new amount: no model turn (resident.js)
    this.tasks = new Tasks(this); // runs another app hands over (tasks.js)
    this.reach = new Reach(); // is the local planner's server up? (reach.js)
    this.clauses = new EarlyClauses((words) => { rt.log?.(`voice early: "${words.slice(0, 40)}"`); besideRun(this, words); });
    this.early = new EarlyActions(rt); // "open X" started while the user still speaks (early.js)
    this.lookahead = new LookAhead({ log: (s) => rt?.log?.(s), ...brains.lookahead }); // notes, calendar and folders read meanwhile
    if (!brains.planner && rt?.cfg?.providers) this.plannerUsable(agentSettings(rt));
    if (rt && !rt.onStep) rt.onStep = (ev) => this.publish(ev);
    this.voiceSubs = new Set(); // spoken feedback: a live-video planner's own voice and its settings (voiceout.js)
    this.voice = new VoiceOut({ cast: (ev) => this.cast(ev), runOf: (b) => this.runOfBrain(b), save: rt?.cfg && ((v) => saveAgentSettings(rt, { voice: v }).voice), read: () => rt?.cfg && agentSettings(rt).voice, unvoiced: (run, text, gen) => this.lines.unvoiced(run, text, gen) });
    this.lines = new SpokenLines(this, { log: (s) => rt?.log?.(s) }); // outside live video: this Mac's own voices (tts.js)
  }

  publish(e) {
    const ev = { seq: ++this.seq, ...e, ...(e.type === "final" && { text: humanFinal(e.text, e.ok) }), ...(e.type === "final" && !e.lang && wordsLang(this.runs.get(e.run_id)?.instruction)) };
    this.events.push(ev);
    if (this.events.length > KEEP_EVENTS) this.events.splice(0, this.events.length - KEEP_EVENTS);
    for (const s of this.subs) s(ev);
    if (ev.type === "final" && ev.run_id) { this.talkedAt = Date.now(); this.voice.end(ev.run_id); }
    this.lines.observe(ev);
    if (e.source === "mcp") this.rt.log?.(`mcp-step ${e.agent ?? "unknown"} ${e.action ?? "step"}`);
    else this.rt.log?.(`agent ${e.run_id} ${e.type}${e.state ? ` ${e.state}` : ""}${e.name ? ` ${e.name}` : ""}`);
  }

  voicedLately(ms = 15_000) { return this.voice.lately(ms); } // what the apps may be saying now (voicecmd.js isEcho)
  listenVoice( /* voice events: GET /events listeners only, no seq, never logged */ fn, fresh = false) { if (fresh) this.voice.recent().forEach(fn); this.voiceSubs.add(fn); return () => this.voiceSubs.delete(fn); }
  cast(ev) { this.voice.remember(ev); for (const s of this.voiceSubs) s(ev); }
  runOfBrain(b) /* the unfinished run a realtime brain plans for: its own, else the run in progress */ { const r = [...this.runs.values()].find((x) => x.brain === b) ?? this.active; return r && !r.result ? r.id : null; }

  // Events after seq `after` (all kept events when undefined), then live ones until unsubscribed.
  subscribe(fn, after) {
    for (const ev of this.events) if (after === undefined || ev.seq > after) fn(ev);
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  provider(name, settings = {}) {
    const cfg = this.rt.cfg;
    const wanted = name ?? this.plannerName(settings);
    const p = cfg.providers.find((x) => x.name === wanted);
    if (!p && wanted === NO_BRAIN) throw Object.assign(new Error(NO_BRAIN_TEXT), { code: "no_model" });
    if (!p) throw new Error(`unknown provider "${wanted}"`);
    return p;
  }

  // The planner provider when the run names none (planner-pick.js): live video, a model pinned in the command bar,
  // a model the user set up, else none (NO_BRAIN).
  plannerName(settings = {}) { return plannerName(this.rt, settings, this.reach); }
  // false when the planner is a local model whose server does not answer (none installed): "auto"
  // then hands the words to the MCP agent, and the observer and intent check go without a model.
  plannerUsable(settings = {}) {
    if (this.brains.planner) return true;
    try { return this.reach.usable(this.provider(undefined, settings)); } catch { return false; }
  }

  brain(p, settings = {}) {
    if (this.brains.planner) return this.brains.planner(p);
    if (p.realtime) {
      if (!(settings.realtime ?? this.rt.cfg.agent?.realtime)) throw new Error(`provider "${p.name}" is a realtime brain; enable agent.realtime in the config first`);
      const b = p.realtime === "doubao" ? new DoubaoBrain({ ...p, speech: settings.voice }) : new RealtimeBrain({ ...p, speech: settings.voice });
      return Object.assign(b, { onVoice: (v) => this.voice.hear(b, v) }); // its own voice is the spoken feedback
    }
    return new ChatBrain(plannerConfig(p, settings));
  }

  // The planner as a plain chat model, for point shots sent to "the model" (src/point/forward.js): null when
  // the planner is realtime or unreachable.
  pointBrain(settings = agentSettings(this.rt)) {
    if (this.brains.point) return this.brains.point();
    try {
      const p = this.provider(undefined, settings);
      if (!p || p.realtime || !this.reach.usable(p)) return null;
      return new ChatBrain({ ...plannerConfig(p, { reasoning: "off" }), agentMaxTokens: 1024 });
    } catch { return null; }
  }

  // May the side jobs that read the user's words (the intent check, the memory observer) use provider `p`? A model on
  // this computer always may. A model elsewhere only when the user picked that very one and it is what decides the
  // tasks: with an MCP agent such as Claude deciding, their words go to that agent and to nobody else.
  mayHear(p, settings = {}) {
    if (!p || isPreset(p) || isLocal(p)) return !!p;
    if (settings.decider === "mcp" || this.channel.delegates(settings)) return false;
    const picked = settings.memoryProvider ?? settings.provider ?? this.rt.cfg.agent?.provider ?? this.rt.cfg.provider?.name;
    return p.name === picked;
  }

  // Observer and reflector: agent.memoryProvider, else the planner's provider (not a realtime one).
  memoryBrain(settings, planner) {
    if (this.brains.memory) return this.brains.memory();
    if (!this.plannerUsable(settings)) return null;
    const p = this.rt.cfg.providers.find((x) => x.name === (settings.memoryProvider ?? planner.name));
    if (!p || p.realtime || !this.mayHear(p, settings)) return null;
    return new ChatBrain({ ...plannerConfig(p, { reasoning: "off" }), agentMaxTokens: 2048 });
  }

  // Start a run on a thread ("continue": the current one unless idle; "new"; "same": the current
  // one even if idle). A run in progress is stopped first, and the new run waits for it to settle
  // before it touches the thread log.
  start(instruction, { provider, maxTurns, context, thread = "continue", speak = false, shortcutOnly = false, missingPermissions = null, after, suite = false } = {}) {
    hands.fresh(); // where the person went before they asked no longer counts
    if (typeof instruction !== "string" || !instruction.trim()) throw new Error("instruction is required");
    if (!MODES.includes(thread)) throw new Error(`thread must be "continue" or "new"`);
    if (!suite && !provider) { // a whole test list (src/suite/); anything else said meanwhile ends one in progress
      const tests = startSuite(this, instruction);
      if (tests) return tests;
      this.suite?.stop("Something else was asked.");
    }
    if (!suite && !provider) watchFirstOpen(instruction, this.rt.engine?.x, { log: (s) => this.rt.log?.(s) });
    this.talkedAt = Date.now(); // the conversation goes on from here (intent.js goesOnTalking)
    context = this.early.into(instruction, context);
    const early = this.clauses.left(instruction); // the parts done while they were still speaking
    if (early.did.length) { this.rt.log?.(`voice early: ${early.did.length} parts were done already`); instruction = early.rest; context = { ...context, did: early.did.join("; ") }; }
    if (!provider && AGAIN.test(instruction.trim()) && this.lastWords) instruction = this.lastWords; // "do that again"
    else if (!provider) this.lastWords = instruction;
    const switched = provider ? null : switchRun(this, instruction);
    if (switched) return switched;
    const fast = this.resident.tryStart(instruction, { context, thread, provider });
    if (fast) return fast;
    const settings = agentSettings(this.rt);
    const quick = provider || pointed(context) ? null : startInstant(this, instruction, { context, thread, speak, settings, shortcutOnly, missingPermissions, after });
    if (quick) return quick;
    if (this.channel.delegates(settings, provider)) return this.delegate(instruction, { context, thread, settings });
    const p = this.provider(provider, settings);
    let brain = this.brain(p, settings); // before the run in progress stops: a bad provider throws here
    const fallback = this.brains.planner ? null : new PlannerFailure(p);
    const prev = this.active;
    if (prev && !prev.result) prev.stop();
    const t = this.threads.pick(thread);
    const limits = limitsFor(contextTokens(p));
    // A picture needs a planner that can design one: a local model only says so (provider canDraw overrides). The user's words: the
    // instruction and the thread's last few requests ("continue" on a drawing task keeps it one); in history, oldest first, the newest
    // picture request decides. A picture on the screen itself is a mark_screen drawing (point/screen-draw.js): no canvas note, no draw tool.
    const canDraw = p.canDraw ?? !isLocal(p), said = [instruction, ...t.log.filter((m) => m.role === "user").slice(-4).map((m) => m.content)];
    const history = [...said.slice(1), instruction], onScreen = drawTarget(history) === "screen", drawing = !onScreen && wantsDraw(history.map((content) => ({ role: "user", content })));
    if (onScreen) context = { ...context, screenDraw: true };
    // A picture is designed in one turn: the planner thinks harder for it (reasoning.js drawSettings).
    if (drawing && canDraw && drawSettings(p, settings) !== settings) brain = this.brain(p, drawSettings(p, settings));
    brain.failFast = true; // a used-up quota is told at once, never retried (planner-failure.js)
    // A local model keeps what it read of a request that starts the same (local.js): what changes goes beside the user's words.
    const fixed = !this.brains.planner && isLocal(p), past = p.realtime ? this.memory.load() : t.past, recent = fixed ? recentTasks(past, instruction, 3) : "";
    if (recent) context = { ...context, recent };
    const run = new AgentRun({
      id: randomUUID(), instruction, brain, rt: this.rt, emit: (e) => this.publish(e), thread: t, limits, context, canDraw, drawing,
      agent: agentName(p.model || p.name), screen: this.rt.screen ?? null, judge: !!this.rt.judge,
      preflight: preflightFor(this.rt, !!this.brains.planner), fallback: this.brains.fallback?.(p) ?? fallback,
      maxTurns: maxTurns ?? settings.maxTurns,
      shortcutOnly, missingPermissions, ...(!this.brains.planner && localOptions(p)),
      system: systemPrompt(settings, fixed ? [] : past, instruction, fixed ? LOCAL_PROMPT : undefined) + (drawing ? drawNote(canDraw) : onScreen ? (canDraw ? screenDrawNote() : drawNote(false)) : "") + (localOptions(p).fixedTools ? "" : taskNotes(said, { mod: osWords().mod })),
    });
    Object.assign(run, { provider: p.name, speak: !!speak, live: !!p.realtime, skipClosing: skipClosingOn(settings), mergeSteps: mergeStepsOn(settings) }); // speak: the app wants voice (tts.js); speed switches (closing.js, merge.js)
    // The model of this Mac may still be loading (at the start, or when a used-up plan has just gone over to it).
    run.closed = run.start(Promise.all([prev?.closed, this.ready])).then(() => this.recordRun(run, p)).then(() => this.afterRun(run, settings, p, limits));
    this.runs.set(run.id, run);
    if (this.runs.size > KEEP_RUNS) this.runs.delete(this.runs.keys().next().value);
    this.active = run;
    return run;
  }

  /** At service start: a local model the user picked loads and reads the fixed part of its requests ahead (local.js). */
  async warm({ up = false } = {}) {
    const settings = agentSettings(this.rt);
    try {
      const p = this.provider(undefined, settings);
      if (up && isLocal(p)) this.reach.mark(p, true); // its server just came up: a probe made a moment before said no
      this.warmedAt = Date.now();
      if (!p.realtime && isLocal(p) && !this.channel.delegates(settings) && (await this.reach.refresh(p))) await warm(p, settings, (m) => this.rt.log?.(m), { skipClosing: skipClosingOn(settings), mergeSteps: mergeStepsOn(settings) });
    } catch { /* no brain picked */ }
  }

  /** The user starts to speak: a local model that fell asleep meanwhile (engine.js) wakes while they talk, not after. */
  wake() {
    if (this.active && !this.active.result) return;
    if (Date.now() - Math.max(this.warmedAt ?? 0, this.ranAt ?? 0) > WAKE_AFTER_MS) this.warm();
  }

  recordRun(run, p) {
    this.ranAt = Date.now();
    if (!run.result) return;
    // A local planner that refused the connection: the next words go to the MCP agent (reach.js).
    if (isLocal(p) && /fetch failed|ECONNREFUSED/i.test(run.result.text ?? "")) this.reach.mark(p, false);
  }

  // A run decided by the attached MCP agent, on a thread picked like start() does. The built-in
  // planner's provider sizes the thread's memory and observes it after the run (afterRun).
  delegate(instruction, { id = randomUUID(), context, thread = "continue", settings = agentSettings(this.rt), after } = {}) {
    const prev = this.active;
    if (prev && !prev.result) prev.stop();
    const t = this.threads.pick(thread);
    let p = this.rt.cfg.provider;
    try { p = this.provider(undefined, settings); } catch { /* keep the vision provider */ }
    const limits = limitsFor(contextTokens(p));
    const run = this.channel.run({ id, instruction, context, thread: t, emit: (e) => this.publish(e) });
    run.closed = run.start(after ?? prev?.closed).then(() => this.afterRun(run, settings, p, limits));
    this.runs.set(run.id, run);
    if (this.runs.size > KEEP_RUNS) this.runs.delete(this.runs.keys().next().value);
    this.active = run;
    return run;
  }

  // Remember the run, free its images and state, and observe the thread in the background.
  afterRun(run, settings, p, limits) {
    const t = run.thread;
    const log = (s) => this.rt.log?.(s);
    try { this.memory.remember(run); } catch (e) { log(`agent: memory not saved: ${e.message}`); }
    try {
      t.save(t);
      t.compact();
      if (!run.fixedTools) scheduleObservation(t, this.memoryBrain(settings, p), limits, log);
    } catch (e) { log(`agent: observation not started: ${e.message}`); }
    run.release();
  }

  // Is a voice take meant for the agent (intent.js)? Uses the memory provider, else the planner's,
  // with reasoning off; the task in progress and the agent's last reply give the take its context.
  // `options` { rewrite, vocabulary }: the same call also returns the take cleaned up (intent.js).
  async intent(text, options = {}) {
    const { early, verdict: fast } = this.early.shortcut(text, options); if (fast) return fast; // early.js: a lead already acted on
    if (readsAsRequest(this, text)) return { instruction: true, reason: "a request the app runs by itself", by: "instant", ...(options.rewrite && { text: text.trim() }) }; // no model needed to tell
    let brain = null;
    if (this.brains.intent) brain = this.brains.intent();
    else {
      // The planner reads spoken words well by itself, so a plain request goes to it at once and as it was said.
      if (plainRequest(text)) return { instruction: true, reason: "plainly a request", by: "words", ...(options.rewrite && { text: joinTakes(this.heldTake.take() ?? "", text) }) };
      try {
        const settings = agentSettings(this.rt);
        const planner = this.provider(undefined, settings);
        const p = this.rt.cfg.providers.find((x) => x.name === (settings.memoryProvider ?? planner.name));
        const cfg = p && !p.realtime && this.mayHear(p, settings) && this.reach.usable(p) ? plannerConfig(p, { reasoning: "off" }) : null;
        // temperature 0: the same take gets the same verdict (a sampled "false" once dropped a clear command).
        const extra = { ...(cfg?.agentExtraBody ?? cfg?.extraBody ?? {}), temperature: 0 };
        if (cfg) brain = new ChatBrain({ ...cfg, agentExtraBody: extra, agentMaxTokens: options.rewrite ? 1024 : 256, timeoutMs: 10000 });
      } catch (e) { this.rt.log?.(`agent: intent check has no model: ${e.message}`); }
    }
    const a = this.active;
    const running = a && !a.result ? (a.said ?? [a.instruction]).join(" / ") : null;
    const lastAnswer = a?.result?.text ?? this.memory.load().at(-1)?.answer ?? null;
    const t0 = Date.now();
    const before = this.heldTake.take();
    const verdict = await classifyIntent(brain, text, { running, lastAnswer, before, sinceLast: Date.now() - (this.talkedAt ?? 0) }, options).then((v) => (early ? { ...v, instruction: true } : v));
    if (!verdict.instruction && verdict.by === "model") this.heldTake.hold(text);
    this.rt.log?.(`agent intent ${verdict.instruction ? "instruction" : "ignored"} by ${verdict.by} ${Date.now() - t0}ms${verdict.text !== undefined && verdict.text !== text.trim() ? " (rewritten)" : ""}${verdict.joined ? " (joined with the take before)" : ""}${verdict.by === "fallback" ? ` (${verdict.reason})` : ""}`);
    return verdict;
  }

  find(id) { return id ? this.runs.get(id) : this.active; }
  // Steer the run in progress. A finished run continues: the text starts a new run on its thread.
  steer(id, text, context) {
    if (typeof text !== "string" || !text.trim()) throw new Error("text is required");
    const run = this.find(id);
    if (!run) return null;
    this.talkedAt = Date.now();
    if (run.result) {
      const same = run.threadId != null && run.threadId === this.threads.current?.id;
      return this.start(text, { provider: run.provider, context, thread: same ? "same" : "continue", speak: run.speak });
    }
    // An instant action is over in a moment and reads no more words: they are the next task, begun once it is done.
    if (run.instant) return run.closed.catch(() => {}).then(() => this.start(text, { context, thread: "same", speak: run.speak, after: delay(ADOPT_MS) }));
    if (!run.instant && besideRun(this, text, context)) return run;
    run.steer(text, this.early.into(text, context));
    return run;
  }

  // Words during a task: a correction of it, or the next task, which begins once this one and those before it are done.
  // Resolves with the run that carries the words; null when "stop" came first.
  said(id, text, context) {
    const busy = going(this.active) ? this.active : null;
    if (!busy || busy.instant || typeof text !== "string" || !apart(text, (busy.said ?? [busy.instruction]).join(" "))) return this.steer(id, text, context);
    this.talkedAt = Date.now();
    this.rt.log?.(`agent next in line (${this.line.length + 1})`);
    const next = { stopped: false };
    const before = this.line.at(-1)?.over ?? busy.closed.catch(() => {});
    const begun = before.then(() => (next.stopped ? null : this.start(text, { context, thread: "same", speak: busy.speak, after: delay(ADOPT_MS) })));
    next.over = begun.then((run) => run?.closed).catch(() => {}).then(() => { this.line = this.line.filter((x) => x !== next); });
    this.line.push(next);
    return begun;
  }

  stop(id) {
    if (this.suite && !this.suite.result) { this.suite.stop(); return this.suite; }
    const run = this.find(id);
    if (!id || run === this.active) for (const n of this.line) n.stopped = true; // "stop" means what waits as well
    if (run && !run.result) run.stop();
    return run;
  }

  resetMemory() { this.threads.reset(); }
  deciderInfo() { return deciderInfo(this); }

  setDecider(body = {}) {
    setDecider(this, body);
    this.claude?.sync();
    return this.deciderInfo();
  }

  threadInfo() {
    const t = this.threads.current;
    if (!t) return { thread_id: null, observations: "", current_task: "", raw_messages: 0, observed_until: 0 };
    return {
      thread_id: t.id, observations: t.observations, current_task: t.currentTask, raw_messages: t.log.length,
      observed_until: t.observedUntil, pruned: t.pruned.size, observing: !!t.observing, idle: t.idle(),
    };
  }
}
