// The talking of Jarvis with ChatGPT as the brain: a second thread in the same Codex process, without any tool, beside the one that works
// (codex-hidden.js). As the one with Claude (claude-talker.js) it gets the words, the record of the task and the newest picture, and the task
// never waits for it.
import { ANSWER_MS, FRESH_AFTER, questionOf, TALK_PROMPT } from "./claude-talker.js";

/** A thread that can only answer: no tools, no folder, nothing of the user's own settings. */
export const talkParams = ({ model, tier } = {}) => ({
  ephemeral: true, isolatedDynamicTools: true, environments: [], ...(model && { model }), ...(tier && { serviceTier: tier }),
  baseInstructions: TALK_PROMPT, developerInstructions: "You have no tools here. Only answer.", dynamicTools: [],
});

export class CodexTalker {
  /** `codex`: the HiddenCodex whose process it shares. */
  constructor({ codex, log = () => {}, timers = globalThis }) {
    Object.assign(this, { codex, log, timers, thread: null, line: Promise.resolve() });
    codex.talker = this;
  }

  /** Ready before the first question comes. */
  warm() {
    const { child, uses } = this.codex;
    if (!child || !this.codex.thread) return null;
    if (this.child === child && this.opening) return this.opening;
    Object.assign(this, { child, thread: null, asked: 0 });
    return (this.opening = new Promise((ok) => this.codex.send(child, "thread/start", talkParams(uses), (r) => ok((this.thread = r.thread?.id ?? null)), () => ok(null))));
  }

  ask(words, record, picture) {
    const turn = this.line.then(() => this.put(words, record, picture));
    this.line = turn.catch(() => null);
    return turn;
  }

  async put(words, record, picture) {
    if ((this.asked ?? 0) >= FRESH_AFTER) this.stop();
    const thread = await this.warm();
    if (!thread || this.child !== this.codex.child) return null;
    this.asked++;
    const t0 = this.timers.Date?.now?.() ?? Date.now();
    return new Promise((ok) => {
      const late = this.timers.setTimeout(() => { this.log("talker: no answer in time"); this.stop(); this.answered?.(null); }, ANSWER_MS);
      this.words = "";
      this.answered = (a) => { this.timers.clearTimeout(late); this.answered = null; this.log(`talker: ${a ? "answered" : "no answer"} after ${Date.now() - t0} ms`); ok(a || null); };
      const input = [...(picture ? [picture].flat() : []).map((p) => ({ type: "image", url: `data:${p.mimeType};base64,${p.data}` })), { type: "text", text: questionOf(words, record), text_elements: [] }];
      this.codex.send(this.child, "turn/start", { threadId: thread, input, effort: "low" }, () => {}, () => this.answered?.(null));
    });
  }

  /** An event of the process: true when it belongs to the thread that talks. */
  event(e) {
    if (!this.thread || e.params?.threadId !== this.thread) return false;
    if (e.method === "item/completed" && e.params.item?.type === "agentMessage") this.words = String(e.params.item.text ?? "").trim();
    if (e.method === "turn/completed") this.answered?.(e.params.turn?.error ? null : this.words);
    return true;
  }

  stop() { this.opening = null; this.thread = null; this.child = null; }
}

/** The one that talks with the brain now at work: Claude's or ChatGPT's. */
export class Talkers {
  constructor(claude, codex) { Object.assign(this, { claude, codex }); }
  now() { return this.codex.codex.child ? this.codex : this.claude; }
  warm() { return this.now().warm(); }
  ask(...a) { return this.now().ask(...a); }
  stop() { this.claude.stop(); this.codex.stop(); }
}
