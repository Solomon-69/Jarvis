// The scripted planner of the instant actions (instant.js), in place of a model.
import { emptyUsage } from "./chat.js";

/** The scripted planner: hands the run its calls round by round, then the answer. `next()`: the built-in brain that
 * takes over when an action fails, or null. */
export class InstantBrain {
  constructor(plan, { next = () => null, leave = () => false, log } = {}) {
    Object.assign(this, { plan, next, leave, log, left: null, round: 0, texts: [], name: "instant", model: "instant", stateful: true, usage: emptyUsage(), taken: null });
  }

  async turn(req) {
    if (this.taken) return this.taken.turn(req);
    const t0 = Date.now();
    if (this.round > 0) {
      const n = this.plan.rounds[this.round - 1].length, results = req.messages.filter((m) => m.role === "tool").slice(-n).map((m) => String(m.content));
      this.texts.push(...results);
      const bad = results.find((t) => /^(?:error|failed|cancelled)/i.test(t));
      // A fixed rule said no: that is the answer, and no model is asked to find another way.
      const rule = bad && /rule: (.*?)(?: Do not try|$)/m.exec(bad)?.[1];
      if (rule) return { text: `NOT DONE: ${rule.replace(/\.?$/, ".")}`, toolCalls: [], ms: Date.now() - t0 };
      // A picture that failed is told, never handed over: the next planner would put one together from shapes (a tiger like a goat, 31 Dec 2026).
      if (bad && this.plan.rounds[this.round - 1].some((c, i) => c.name === "draw_picture" && results[i] === bad)) { this.log?.(`drawing failed: ${bad.split("\n")[0]}`); return { text: `NOT DONE: ${bad.split("\n")[0].replace(/^(?:error|failed):\s*/i, "").replace(/\.?$/, ".")}`, toolCalls: [], ms: Date.now() - t0 }; }
      if (bad) return this.handOver(req, bad.split("\n")[0]);
    }
    if (this.round < this.plan.rounds.length) {
      const calls = this.plan.rounds[this.round++].map((c, i) => ({ id: `instant_${this.round}_${i}`, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } }));
      for (const c of calls) req.onToolCall?.(c);
      return { text: "", toolCalls: calls, ms: Date.now() - t0 };
    }
    const r = await this.plan.check(this.texts);
    if (!r.ok && this.plan.rounds.flat().some((c) => c.name === "draw_picture")) return { text: "NOT DONE: I could not see that the drawing was finished.", toolCalls: [], ms: Date.now() - t0 };
    return r.ok ? { text: r.text, toolCalls: [], ms: Date.now() - t0 } : this.handOver(req, "the result could not be confirmed on the screen");
  }

  handOver(req, why) {
    this.log?.(`instant action not finished (${why})`);
    // The person's own agent (Claude) decides here: it goes on with the whole request, under the same run (startInstant).
    if (this.leave()) { this.left = why; return { text: "NOT DONE: handed over.", toolCalls: [], ms: 0 }; }
    let brain = null;
    try { brain = this.next(); } catch { /* none connected */ }
    if (!brain) return { text: `NOT DONE: ${why.replace(/^(?:error|failed):\s*/i, "")}.`, toolCalls: [], ms: 0 };
    this.taken = brain;
    Object.assign(this, { name: brain.name, model: brain.model, usage: brain.usage ?? this.usage });
    return brain.turn(req);
  }

  close() { this.taken?.close?.(); }
}
