// The part of RunManager that takes the user's words: was a voice take meant for it, steer, queue and stop.
import { remarkOf } from "./remark.js";
import { ChatBrain } from "./chat.js";
import { agentSettings, plannerConfig } from "./settings.js";
import { classifyIntent, plainRequest, joinTakes } from "./intent.js";
import { goOn } from "./live/index.js";
import { apart, going, replaces, saidAlready, saysMore } from "./next.js";
import { besideRun, instantPlan, pointed, readsAsRequest, startInstant } from "./instant.js";
import { answerTo, halves, mayBeMeant, onlySays, tellAside, addsToIt } from "./aside.js";
import { RunBrains } from "./runs-brains.js";
import { plainText } from "./live/split.js";
import { haltsNow } from "./halt.js";
import { besideTask, duringLong, longNow, mayResume } from "./long.js";
import { clockOf, guessNow } from "./geoguessr/clock.js"; import { applyStyle, styleIn, styleSaid } from "./geoguessr/styles.js";

// The words said during an instant action begin their own run this much after the app is told its id, so it misses none of its events.
const ADOPT_MS = 80, delay = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Words that change what is being done end the step at work; an addition does not: it comes with that step's answer. Every further half of a
// sentence broke off the page that was just opening, and it was opened again (26 Dec 2026).
const TURNS = /\b(?:no|not|don.?t|stop|wait|instead|rather|actually|cancel|never ?mind|forget|wrong|undo|go back|i (?:said|mean|meant)|non|pas|arr[eê]te|attends|plut[oô]t|annule|para|espera|mejor)\b|不|停|等/i;
export const turnsAround = (text) => TURNS.test(String(text));

export class RunWords extends RunBrains {
  // Is a voice take meant for the agent (intent.js)? Uses the memory provider, else the planner's,
  // with reasoning off; the task in progress and the agent's last reply give the take its context.
  // `options` { rewrite, vocabulary }: the same call also returns the take cleaned up (intent.js).
  async intent(text, options = {}) {
    if (mayResume(this, text)) return { instruction: true, reason: "the game that was paused goes on", by: "words", ...(options.rewrite && { text: text.trim() }) };
    if (this.live?.has(text)) return { instruction: true, reason: "begun while it was said", by: "live", ...(options.rewrite && { text: text.trim() }) };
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
    const verdict = await classifyIntent(brain, text, { running, lastAnswer, before, sinceLast: this.room?.some ? Infinity : Date.now() - (this.talkedAt ?? 0) }, options).then((v) => (early ? { ...v, instruction: true } : v));
    if (verdict.instruction === false && verdict.by === "words" && mayBeMeant(this, a, text)) { this.rt.log?.("agent intent: a task runs, so the one who talks decides"); return { instruction: true, reason: "said during a task", by: "talker" }; }
    if (options.strict && verdict.instruction === false && verdict.by === "words" && verdict.reason === "no request in it" && await addsToIt(this, a, text)) { this.rt.log?.("agent intent: adds to what was just done, says the one who talks"); return { instruction: true, reason: "adds to what was just done", by: "talker" }; }
    if (!verdict.instruction && verdict.by === "model") this.heldTake.hold(text);
    if (!verdict.instruction && verdict.reason === "no request in it" && this.rt.cfg?.agent?.remarks !== false) remarkOf(this).hear(text);
    this.rt.log?.(`agent intent ${verdict.instruction ? "instruction" : "ignored"} by ${verdict.by} ${Date.now() - t0}ms${verdict.text !== undefined && verdict.text !== text.trim() ? " (rewritten)" : ""}${verdict.joined ? " (joined with the take before)" : ""}${verdict.by === "fallback" ? ` (${verdict.reason})` : ""}`);
    return verdict;
  }

  /** Words said during an instant action, now that it is over. Words before them may have begun a task in the same moment: then they are words
   * to that one. "Go to the site and play" and then a question (27 Dec 2026): the question's own run stopped the game before its first move. */
  afterInstant(run, text, context) {
    const now = this.active;
    if (going(now) && now !== run && !now.instant) return this.said(now.id, text, context);
    return this.start(text, { context, thread: "same", speak: run.speak, after: delay(ADOPT_MS) });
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
    if (run.instant) {
      const mine = (run.next ?? run.closed.catch(() => {})).then(() => this.afterInstant(run, text, context));
      run.next = mine.catch(() => {}); // one after the other, each with what the one before it began
      return mine;
    }
    if (!run.instant && besideRun(this, text, context)) return run;
    run.steer(text, this.early.into(text, context), { soft: !turnsAround(text), weak: this.unsure === plainText(text) });
    this.unsure = null;
    return run;
  }

  // Words during a task: a correction of it, or the next task, which begins once this one and those before it are done.
  // Resolves with the run that carries the words; null when "stop" came first.
  async said(id, text, context) {
    const turn = this.turns = (this.turns ?? 0) + 1;
    const game = longNow(this) ? await duringLong(this, text, context, { plan: (t) => instantPlan(t, { owner: this.rt.cfg?.agent?.github }), aside: besideRun }) : null; // 2048, a race: never waited for
    if (game) return game.run;
    const kept = pointed(context) ? null : besideTask(this, text, context, { plan: (t) => instantPlan(t, { owner: this.rt.cfg?.agent?.github }), aside: besideRun });
    if (kept) return kept; // before goOn: "turn the volume down", done while they spoke, ended the task it was said to
    const at0 = haltsNow(text) ? this.find(id) : null;
    if (at0 && !at0.result && !at0.instant) { this.talkedAt = Date.now(); this.rt.log?.("agent: told to stop"); return this.stop(id); } // halt.js: no model is asked
    const x = this.rt.engine?.x ?? this.rt.executor;
    if (guessNow(text) && x && going(this.active) && clockOf(x).hurry()) { this.talkedAt = Date.now(); this.rt.log?.("agent: told to guess"); return this.active; }
    const style = x && going(this.active) && clockOf(x).from ? styleIn(text) : null; // "play fast", "explain as you go", in the middle of a game
    if (style) {
      applyStyle(x, style);
      this.rt.log?.(`geo: style ${JSON.stringify(style)}`);
      if (style.only) { this.talkedAt = Date.now(); tellAside(this, this.active, text, styleSaid(style)); return this.active; }
    }
    const live = typeof text === "string" ? goOn(this, text, { context }) : null; // parts of it were done while they spoke
    if (live?.run) return live.run;
    if (live) ({ instruction: text, context } = live);
    const at = going(this.active) && !this.active.instant && typeof text === "string" && text.trim() ? this.active : null;
    const free = at && !pointed(context); // "no pictures at the pointer" (point.shots) comes with every word while that is off: it is no place
    const two = free ? halves(text) : null;
    if (two) { void this.said(id, two.question, context).catch((e) => this.rt.log?.(`a question beside the task: ${e.message}`)); return this.said(id, two.rest, context); }
    if (free && onlySays(instantPlan(text)) && besideRun(this, text, context)) return at; // a sum, the time: at once
    const answer = free ? await answerTo(this, at, text) : null; // a question: answered beside the task
    if (at?.stopped || at?.result?.state === "stopped") return null; // "stop" came while the words were read
    if (answer !== null) {
      this.talkedAt = Date.now();
      if (!answer || !at.result) { if (answer) tellAside(this, at, text, answer); return at; }
      const run = startInstant(this, text, { context, settings: agentSettings(this.rt), plan: { rounds: [], check: () => ({ ok: true, text: answer }) } }); // the task ended meanwhile
      if (run) return run;
    }
    if (typeof text === "string" && this.told > turn) text = `${text} (Said before the words above it, and heard later: where they differ, the others count.)`;
    this.told = Math.max(turn, this.told ?? 0);
    const busy = going(this.active) ? this.active : null;
    const doing = busy ? (busy.said ?? [busy.instruction]).join(" ") : "";
    if (busy && !busy.instant && typeof text === "string" && saidAlready(text, doing)) { this.rt.log?.("agent: heard twice, done once"); return busy; }
    if (busy && !busy.instant && typeof text === "string" && replaces(text, doing)) { // the newest order counts
      this.talkedAt = Date.now();
      this.rt.log?.("agent: something else instead of the task at work");
      for (const n of this.line) n.stopped = true;
      return this.start(text, { context, thread: "same", speak: busy.speak });
    }
    const more = busy && typeof text === "string" && [busy.instruction, ...(busy.said ?? [])].some((words) => saysMore(text, words));
    if (!busy || busy.instant || typeof text !== "string" || more || !apart(text, doing)) return this.steer(id, text, context);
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
    if (longNow(this) === run && run) this.paused = { words: run.instruction, at: Date.now() }; // "go on" plays on (long.js); the app stops by itself on "stop"
    if (run && !run.result) run.stop();
    return run;
  }
}
