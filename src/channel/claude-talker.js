// The part of Jarvis that talks while the other part works: a second hidden session of the user's own Claude Code, without any tool. It gets
// what the user says during a task, with the record of that task (agent/aside.js), and answers at once; the task never waits for it. It starts
// with the first task that lasts a moment and ends after some minutes without one, so that an idle Mac carries no second session.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { totalmem } from "node:os";
import { talkerIdle } from "../telemetry/compare-mac.js";
import { slimArgs } from "./launch.js";

export const ANSWER_MS = 12_000, FRESH_AFTER = 30; // questions until it starts afresh: a long history only makes it slower

export const TALK_PROMPT = `You are Jarvis, who works this Mac for the user by voice. At this moment you are carrying out a task: your hands work on while you talk. Each message has a <record> of what you are doing, perhaps a picture of what you saw last, and then the words the user has just said.
You are one: what the record tells is what you yourself do, see and think, so speak of it as "I" ("I think it is Peru, because of the poles; I open the map next"). Never speak of another part, a process or a record, and never say that something is not your job, that you can't see or do something, or that you only answer in text: what has to be done is WORK.
The words came through a microphone, which writes a wrong word that sounds alike. A word that is rare, made up or out of place ("airbrinning", "the radicals", "the plum are") is nearly always a misheard name or thing from the record: say it aloud, compare it with the names there, and answer the question that was really asked ("What is airbrinning?" where Sarah brings something is "What is Sarah bringing?"). An ordinary word is a wrong one too when a word that sounds like it is what the task is about: "What do you call somebody who studies legs?", while a page about lakes is written, asks who studies lakes, and "Where do the peas sleep?", in a task about bees, asks about bees: answer that, without a word about the mistake. Never give a meaning for such a word. If it fits nothing in the record, say which word you did not catch.
Answer with one of these and nothing else:
1. The answer, in one or two short plain sentences (at most 30 words), in the user's language: when it is a question or remark that you can answer from the record, from what you know, or by working it out in your head.
2. WORK - when the words ask for something to be done or looked up, change or add to the task, say how or when it is to be done, or need something from the Mac or the web that is not in the record, or show that a name in the record was misheard and saved wrongly. When in doubt: WORK.
3. NOTHING - when they are plainly not meant for you.
The record tells which steps you carried out, what is on the screen and what you thought last. Asked what you see, think or do next, answer from those and from the picture. Say how far the task is from that, as "so far". Never say that something is finished unless the record says so. No markdown, no greeting, no "WORK" inside an answer.`;

export const questionOf = (words, record) => `<record>\n${record}\n</record>\nThe user says: ${words}`;

export class Talker {
  /** `prompt` (or what gives it at each start), `effort`, `fresh`: another task than talking, and after how many questions it starts afresh. `model()`: the name of the model to use, or ""; `bin()`, `env()`: how Claude Code is found and started (claude-hidden.js). */
  constructor({ bin, env, dir, model = () => "", run = spawn, log = () => {}, timers = globalThis, prompt = TALK_PROMPT, effort = "low", fresh = FRESH_AFTER, wait = ANSWER_MS }) { Object.assign(this, { bin, env, dir, model, run, log, timers, prompt, effort, wait, fresh, child: null, line: Promise.resolve(), asked: 0 }); }

  /** Ready before the first question comes. */
  warm() {
    this.timers.clearTimeout(this.idle);
    this.idle = this.timers.setTimeout(() => this.stop(), talkerIdle(totalmem()));
    this.idle.unref?.();
    if (this.child) return this.child;
    const bin = this.bin();
    if (!bin) return null;
    mkdirSync(this.dir, { recursive: true });
    const model = this.model();
    const child = this.run(bin, ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--no-session-persistence", "--strict-mcp-config",
      ...slimArgs(["--system-prompt"]), "--system-prompt", typeof this.prompt === "function" ? this.prompt() : this.prompt, ...(model ? ["--model", model] : []), "--effort", this.effort], { cwd: this.dir, env: this.env(), stdio: ["pipe", "pipe", "ignore"] });
    const gone = () => { if (this.child !== child) return; this.child = null; this.answered?.(null); }; // one that was replaced has no say any more
    child.once("error", gone); child.once("exit", gone);
    child.stdin?.on("error", () => {});
    let buf = "";
    child.stdout.setEncoding("utf8").on("data", (d) => {
      buf += d;
      for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) {
        let e; try { e = JSON.parse(buf.slice(0, i)); } catch { continue; }
        if (e.type === "result" && this.child === child) this.answered?.(e.is_error ? null : String(e.result ?? "").trim());
      }
    });
    this.asked = 0;
    return (this.child = child);
  }

  /** The answer to these words, "WORK", "NOTHING", or null when there is none in time. One question after the other. */
  ask(words, record, picture) {
    const turn = this.line.then(() => this.put(words, record, picture));
    this.line = turn.catch(() => null);
    return turn;
  }

  async put(words, record, picture) {
    if (this.asked >= this.fresh) this.stop();
    const child = this.warm();
    if (!child) return null;
    this.asked++;
    const t0 = Date.now();
    return new Promise((ok) => {
      const late = this.timers.setTimeout(() => { this.log("talker: no answer in time"); this.stop(); this.answered?.(null); }, this.wait);
      this.answered = (a) => { this.timers.clearTimeout(late); this.answered = null; this.log(`talker: ${a === null ? "no answer" : /^(?:WORK|NOTHING)\b/.test(a) ? a.slice(0, 7) : "answered"} after ${Date.now() - t0} ms`); ok(a); };
      child.stdin.write(`${JSON.stringify({ type: "user", message: { role: "user", content: picture ? [...[picture].flat().map((p) => ({ type: "image", source: { type: "base64", media_type: p.mimeType, data: p.data } })), { type: "text", text: questionOf(words, record) }] : questionOf(words, record) } })}\n`);
    });
  }

  /** A new session, ready before the next question: starting one takes about a second. A question still open ends without an answer, so that the next one never waits behind it. */
  renew() { this.stop(); this.answered?.(null); this.warm(); }

  stop() { this.timers.clearTimeout(this.idle); const c = this.child; this.child = null; c?.kill(); }
}
