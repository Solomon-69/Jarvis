// Agent runs for the HUD: one active run at a time (one UI), an event log that late SSE
// subscribers can replay (Last-Event-ID), brain selection per run, and the thread the runs
// continue (thread.js), with its observational memory (observer.js). When an MCP agent is attached
// over the channel (channel.js), runs are delegated to it: its model decides, this service executes.
import { remarkOf } from "./remark.js";
import { isAgain } from "../rules/again.js";
import { askedSince } from "../fast/games/last.js";
import { RoomTalk } from "./room-talk.js";
import { Offline } from "./offline.js";
import { NEEDS_AI, ownAnswerPlan } from "./own-answer.js";
import { Latency } from "../telemetry/latency.js";
import { rulesFor } from "./kept-rules.js";
import { watchFirstOpen } from "./first-open.js";
import { randomUUID } from "node:crypto";
import { AgentRun } from "./loop.js";
import { agentSettings, recentTasks, systemPrompt, AgentMemory, saveAgentSettings } from "./settings.js";
import { Threads } from "./thread.js"; import { appNotPerson } from "./app-not-person.js"; import { darwinApps } from "./early-apps.js"; import { worksInFront } from "./stage.js"; import { SHOW_ME, sightOf } from "./out-of-sight.js"; import { clearStageOf } from "./clear-stage.js";
import { limitsFor } from "./projection.js";
import { scheduleObservation } from "./observer.js";
import { contextTokens } from "../config.js";
import { Channel } from "./channel.js";
import { BOARD_NOTE, ownBoard, wantsDraw, drawNote, osWords, drawTarget, screenDrawNote } from "./tools.js";
import { taskNotes } from "./notes.js";
import { isLocal } from "../status.js";
import { agentName } from "../step.js";
import { withDoing } from "./doing.js";
import { SoundRules } from "./sound-rules.js";
import { HeldTake } from "./intent.js";
import { Resident } from "./resident.js";
import { drawSettings } from "./reasoning.js";
import { deciderInfo, setDecider } from "./decider.js"; import { beginGame } from "./geoguessr/open.js"; import { beginKrillion } from "./krillion-open.js"; import { answerWhy, asksWhyLater, roundAsked } from "./geoguessr/notes.js";
import { PlannerFailure } from "./planner-failure.js";
import { alone, besideRun, pointed, startInstant } from "./instant.js";
import { resumed } from "./long.js";
import { drawingNow, sure, wantsChange } from "../drawing/change.js";
import { styleWish } from "../drawing/style.js";
import { againCall } from "../drawing/again.js";
import { howAsked, howDrawn } from "../drawing/how.js";
import { aboutAsked, aboutSaid } from "../drawing/about.js";
import { tellAside } from "./aside.js";
import { gamePlan } from "./games/plan.js";
import { keepNames, letNames } from "./native-tools/press-here.js";
import { goOn, makeLive } from "./live/index.js";
import { EarlyClauses } from "./early-clauses.js";
import { RunningShort } from "./running-short.js";
import { startSuite } from "../suite/runner.js";
import { LOCAL_PROMPT, localOptions, warm } from "./local.js";
import { switchRun } from "./switch.js";
import { Tasks } from "./tasks.js";
import { Reach } from "./reach.js";
import { hands } from "../hands.js";
import { EarlyActions } from "./early.js";
import { LookAhead } from "./lookahead.js";
import { preflightFor } from "./preflight.js";
import { wordsLang } from "./narrate.js";
import { humanFinal } from "./human.js";
import { VoiceOut } from "./voiceout.js";
import { SpokenLines } from "./tts.js"; import { mergeStepsOn, skipClosingOn } from "./closing.js";
import { RunWords } from "./runs-words.js";

const KEEP_EVENTS = 2000;
const BEAT_MS = 10_000;
const LEAVE_MS = 700;
const KEEP_RUNS = 50;
const MODES = ["continue", "new", "same"];

const WAKE_AFTER_MS = 10 * 60_000;

/** The last request once more, in full: it runs as if it had been said again. */

/** What a drawing ended with, as it is said. */
const drawnSaid = (texts) => { const all = String(texts?.at?.(-1) ?? ""); return { ok: !/^error/.test(all), text: all.replace(/^(?:ok|error): /, "") || "Done." }; };
export class RunManager extends RunWords {
  // `brains` (tests): { planner(provider) -> brain, memory() -> brain } in place of real ones.
  constructor(rt, brains = {}) {
    super();
    this.rt = rt;
    this.brains = brains;
    this.events = [];
    this.seq = 0;
    this.subs = new Set();
    this.runs = new Map();
    this.active = null;
    this.memory = new AgentMemory(rt.cfg.logDir);
    this.threads = new Threads(this.memory); rt.talk = () => this.threads.current?.id ?? null; // which conversation this is (opened.js)
    this.channel = new Channel(rt, this);
    this.line = []; // requests said during a task that ask for something else (next.js), done one after the other
    this.heldTake = new HeldTake(); // a voice take left out, which the next one may continue (intent.js)
    this.resident = new Resident(rt, this); // same edit, new amount: no model turn (resident.js)
    this.tasks = new Tasks(this); // runs another app hands over (tasks.js)
    this.short = new RunningShort(); // the Mac runs short of memory (running-short.js)
    this.offline = new Offline({ standIn: () => this.standIn, log: (s) => rt?.log?.(s), ...brains.offline }); // the internet is off (offline.js)
    this.reach = new Reach(); // is the local planner's server up? (reach.js)
    this.clauses = new EarlyClauses((words) => { rt.log?.(`voice early: "${words.slice(0, 40)}"`); besideRun(this, words); });
    this.live = makeLive(this); // each part of a sentence, as it is spoken (live/)
    this.room = new RoomTalk(); // others talking near the Mac (room-talk.js)
    this.early = new EarlyActions(rt); // "open X" started while the user still speaks (early.js)
    this.lookahead = new LookAhead({ log: (s) => rt?.log?.(s), ...brains.lookahead }); // notes, calendar and folders read meanwhile
    if (!brains.planner && rt?.cfg?.providers) this.plannerUsable(agentSettings(rt));
    if (rt) rt.sounds ??= new SoundRules({ can: alone(this), warm: (on) => (on ? void keepNames(rt).catch(() => {}) : letNames()), tell: (rules) => this.publish({ type: "sounds", rules }), run: (words) => { if (this.active && !this.active.result) return void besideRun(this, words); try { this.start(words); } catch (e) { rt.log?.(`sound: ${e.message}`); } } });
    if (rt) rt.leave ??= () => setTimeout(() => this.publish({ type: "leave" }), LEAVE_MS).unref(); // "close yourself": the app ends once its answer is out
    if (rt) rt.working ??= () => !!this.active && !this.active.result; // is a task going on? (clear-stage.js)
    if (rt && !rt.onStep) rt.onStep = (ev) => this.publish(ev);
    this.voiceSubs = new Set(); // spoken feedback: a live-video planner's own voice and its settings (voiceout.js)
    this.voice = new VoiceOut({ cast: (ev) => this.cast(ev), runOf: (b) => this.runOfBrain(b), save: rt?.cfg && ((v) => saveAgentSettings(rt, { voice: v }).voice), read: () => rt?.cfg && agentSettings(rt).voice, unvoiced: (run, text, gen) => this.lines.unvoiced(run, text, gen) });
    this.latency = new Latency({ dir: rt?.executor && !rt.fake ? rt.cfg?.logDir : null, how: (id) => { const r = this.runs.get(id); return r?.brain?.provider ?? r?.provider ?? null; } });
    this.lines = new SpokenLines(this, { log: (s) => rt?.log?.(s) }); // outside live video: this Mac's own voices (tts.js)
  }

  publish(e) {
    const sight = this.rt?.sight;
    if (sight?.hides(e)) {
      if (e.type === "step") { const { point: _p, x: _x, y: _y, ...rest } = e; e = rest; } // no pointer over what is not to be seen
      if (e.type === "final" && sight.ended(e.run_id, e.ok) && !e.code) e = { ...e, code: SHOW_ME };
    }
    const ev = { seq: ++this.seq, ...withDoing(e), ...(e.type === "final" && { text: this.short.after(humanFinal(e.text, e.ok)) }), ...(e.type === "final" && !e.lang && wordsLang(this.runs.get(e.run_id)?.instruction)) };
    this.short.see(ev);
    this.latency.see(ev);
    this.rt.voice?.saw?.(ev);
    this.events.push(ev);
    if (this.events.length > KEEP_EVENTS) this.events.splice(0, this.events.length - KEEP_EVENTS);
    for (const s of this.subs) s(ev);
    this.beat(ev);
    if (ev.type === "final" && ev.code === "nothing") this.room.heldNothing();
    if (ev.run_id && (ev.type === "final" || (ev.type === "status" && ["stopped", "error"].includes(ev.state)))) this.rt.claude?.over?.(ev.run_id);
    if (ev.type === "final" && ev.run_id) { this.talkedAt = Date.now(); this.voice.end(ev.run_id); }
    this.lines.observe(ev);
    if (e.source === "mcp") this.rt.log?.(`mcp-step ${e.agent ?? "unknown"} ${e.action ?? "step"}`);
    else this.rt.log?.(`agent ${e.run_id} ${e.type}${e.state ? ` ${e.state}` : ""}${e.name ? ` ${e.name}` : ""}`);
  }

  /** A task that goes on without anything to tell (a drawing, a long command) still says that it goes on: the circle rests after 25 s without a sign (HUDModel followOther). */
  beat(ev) {
    if (!ev.run_id || String(ev.run_id).startsWith("mcp:")) return;
    const beats = (this.beats ??= new Map()), over = ev.type === "final" || (ev.type === "status" && ["stopped", "error", "done"].includes(ev.state));
    clearInterval(beats.get(ev.run_id)); beats.delete(ev.run_id);
    if (over || !this.runs.get(ev.run_id) || this.runs.get(ev.run_id).result) return;
    const t = setInterval(() => {
      if (!this.runs.get(ev.run_id) || this.runs.get(ev.run_id).result) { clearInterval(t); beats.delete(ev.run_id); return; }
      for (const s of this.subs) s({ type: "status", run_id: ev.run_id, state: "alive" });
    }, this.beatMs ?? BEAT_MS);
    t.unref?.(); beats.set(ev.run_id, t);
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

  // Start a run on a thread ("continue": the current one unless idle; "new"; "same": the current
  // one even if idle). A run in progress is stopped first, and the new run waits for it to settle
  // before it touches the thread log.
  start(instruction, options = {}) {
    const run = this.begin(instruction, options);
    if (!options.provider) sightOf(this.rt).takes(run);
    return run;
  }

  begin(instruction, { provider, maxTurns, context, thread = "continue", speak = false, shortcutOnly = false, missingPermissions = null, after, suite = false, begun = false } = {}) {
    if (typeof instruction === "string") instruction = appNotPerson(instruction, darwinApps()); // "phone Asaf and play GeoGuessr": Safari was meant
    if (!provider && !suite) instruction = resumed(this, instruction) ?? instruction; // "go on", after a game was paused
    hands.fresh(); // where the person went before they asked no longer counts
    if (typeof instruction !== "string" || !instruction.trim()) throw new Error("instruction is required");
    if (!MODES.includes(thread)) throw new Error(`thread must be "continue" or "new"`);
    if (!suite && !provider) { // a whole test list (src/suite/); anything else said meanwhile ends one in progress
      const tests = startSuite(this, instruction);
      if (tests) return tests;
      this.suite?.stop("Something else was asked.");
    }
    // "Show me what you did", after a task that was done out of sight; and such a task itself.
    const sight = provider || suite ? null : sightOf(this.rt);
    if (sight?.asks(instruction)) { const shown = startInstant(this, instruction, { context, thread, speak, settings: agentSettings(this.rt), after, plan: { rounds: [], check: () => sight.show() } }); if (shown) return shown; }
    if (sight?.begin(instruction)) context = { ...context, unseen: true };
    // "Again": what was asked last, also when that began while it was still being said (such a request was not noted here, and "again" after a game did the
    // calendar entry from before it: mem-again, 27 Dec 2026). Right after a game it is the game (games/plan.js).
    const anew = !provider && !suite && !begun ? againCall(this.rt, instruction, this.lastWords) : null; // "try again" after a picture: the same thing from another photo
    if (anew) this.lastWords = `draw ${anew.args.subject}`;
    else if (!provider && !begun) { if (!isAgain(instruction)) { this.lastWords = this.rt.lastSaid = instruction; if (!gamePlan(instruction)) askedSince(instruction); } else if (this.lastWords && !gamePlan(instruction)) instruction = this.lastWords; }
    if (!suite && !provider) watchFirstOpen(instruction, this.rt.engine?.x, { log: (s) => this.rt.log?.(s) });
    this.talkedAt = Date.now(); // the conversation goes on from here (intent.js goesOnTalking)
    if (!provider && !begun) context = remarkOf(this).into(context);
    const live = provider || begun ? null : goOn(this, instruction, { context, thread, speak, shortcutOnly, missingPermissions, after });
    if (live?.run) return live.run;
    if (live) ({ instruction, context, after } = live);
    if (!provider && worksInFront(this.rt)) void clearStageOf(this.rt).begin(instruction); // nothing foreign on the screen, before any model is asked
    context = this.early.into(instruction, context);
    const early = this.clauses.left(instruction); // the parts done while they were still speaking
    if (early.did.length) { this.rt.log?.(`voice early: ${early.did.length} parts were done already`); instruction = early.rest; context = { ...context, did: early.did.join("; ") }; }
    const kept = provider ? [] : rulesFor(instruction);
    if (kept.length) { context = { ...context, rules: kept }; this.rt.log?.(`rule: ${kept.map((r) => r.key).join(", ")}`); }
    const game = provider || suite ? null : beginGame(this.rt, instruction); // "Play GeoGuessr": the map opens and Play is pressed while the AI still thinks
    if (game) context = { ...context, did: [context?.did, game].filter(Boolean).join("; ") };
    const dive = provider || suite || game ? null : beginKrillion(this.rt, instruction); // "Open Krillion": the same, with the day's answers
    if (dive) { ({ instruction } = dive); context = { ...context, did: [context?.did, dive.did].filter(Boolean).join("; ") }; }
    const switched = provider ? null : switchRun(this, instruction);
    if (switched) return switched;
    if (!provider && !suite && this.talker && asksWhyLater(instruction) && roundAsked(instruction)) { // "Why didn't you get 5,000?": from the notes of the round
      const why = startInstant(this, instruction, { context, thread, speak, settings: agentSettings(this.rt), after, plan: { rounds: [], check: async () => ({ ok: true, text: await answerWhy(this.talker, instruction) }) } });
      if (why) return why;
    }
    if (anew) { const run = startInstant(this, instruction, { context, thread, speak, settings: agentSettings(this.rt), after, plan: { rounds: [[anew]], check: drawnSaid } }); if (run) return run; }
    const drawn = !provider && !suite && howAsked(this.rt, instruction); // "How did you draw it?": what was really done
    if (drawn) {
      const told = startInstant(this, instruction, { context, thread, speak, settings: agentSettings(this.rt), after, plan: { rounds: [], check: () => ({ ok: true, text: howDrawn(drawn) }) } });
      if (told) return told;
    }
    const about = !provider && !suite && !wantsChange(instruction) && aboutAsked(this.rt, instruction); // "What is the picture about?": what is to be seen in it
    if (about) {
      const seen = startInstant(this, instruction, { context, thread, speak, settings: agentSettings(this.rt), after, plan: { rounds: [], check: async () => ({ ok: true, text: await aboutSaid(this.talker, about, instruction) }) } });
      if (seen) return seen;
    }
    if (!provider && !suite && wantsChange(instruction) && drawingNow(this.rt)) { // "give him a hat", about the drawing that is on the screen
      const style = styleWish(instruction), call = { name: "draw_picture", args: style ? { subject: drawingNow(this.rt).subject, style, same: true } : { change: instruction } }, run = startInstant(this, instruction, { context, thread, speak, settings: agentSettings(this.rt), after, plan: { rounds: [[call]], check: drawnSaid } });
      if (run) { tellAside(this, run, instruction, sure(instruction)); return run; }
    }
    const fast = this.resident.tryStart(instruction, { context, thread, provider });
    if (fast) return fast;
    const settings = agentSettings(this.rt);
    const quick = provider || pointed(context) ? null : startInstant(this, instruction, { context, thread, speak, settings, shortcutOnly, missingPermissions, after });
    if (quick) return quick;
    // No internet: nothing is sent to an agent that cannot be reached (offline.js).
    if (!provider && (this.offline.on || this.channel.delegates(settings)) && this.offline.now()) {
      const free = this.offline.take(this), quick = ownAnswerPlan(instruction, this.rt, { free });
      const alone = (quick || !free) && startInstant(this, instruction, { context, thread, speak, settings, after, plan: quick ?? { rounds: [], check: () => ({ ok: true, text: `NOT DONE: ${NEEDS_AI}` }) } });
      if (alone) return alone;
    }
    if (this.channel.delegates(settings, provider)) return this.delegate(instruction, { context, thread, settings, speak, after: after && Promise.all([after, this.active?.closed]) });
    let p;
    try { p = this.provider(provider, settings); } catch (e) { // no brain at all: a plain question still gets its answer, from the model of macOS
      const own = e.code === "no_model" ? ownAnswerPlan(instruction, this.rt) : null, run = own && startInstant(this, instruction, { context, thread, speak, settings, after, plan: own });
      if (run) return run;
      throw e;
    }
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
    const board = drawing && canDraw && ownBoard(history.map((content) => ({ role: "user", content })));
    if (onScreen) context = { ...context, screenDraw: true };
    // A picture is designed in one turn: the planner thinks harder for it (reasoning.js drawSettings).
    if (drawing && canDraw && !board && drawSettings(p, settings) !== settings) brain = this.brain(p, drawSettings(p, settings));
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
      system: systemPrompt(settings, fixed ? [] : past, instruction, fixed ? LOCAL_PROMPT : undefined) + (drawing ? (board ? BOARD_NOTE : drawNote(canDraw)) : onScreen ? (canDraw ? screenDrawNote() : drawNote(false)) : "") + (localOptions(p).fixedTools ? "" : taskNotes(said, { mod: osWords().mod })),
    });
    if (fixed) run.seen.short = true; // record.js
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
  delegate(instruction, { id = randomUUID(), context, thread = "continue", settings = agentSettings(this.rt), speak = false, after } = {}) {
    const prev = this.active;
    if (prev && !prev.result) prev.stop();
    const t = this.threads.pick(thread);
    let p = this.rt.cfg.provider;
    try { p = this.provider(undefined, settings); } catch { /* keep the vision provider */ }
    const limits = limitsFor(contextTokens(p));
    const run = this.channel.run({ id, instruction, context, thread: t, emit: (e) => this.publish(e) });
    Object.assign(run, { speak: !!speak, answerOnly: true }); // tts.js: the answer aloud, no "On it" and no word for each app (until 28 Dec 2026 nothing at all)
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

  resetMemory() { this.threads.reset(); }
  deciderInfo() { return deciderInfo(this); }

  setDecider(body = {}) {
    setDecider(this, body);
    (this.agents ?? this.claude)?.sync();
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
