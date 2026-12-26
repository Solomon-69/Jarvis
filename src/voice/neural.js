// The recogniser that runs on the Mac's Neural Engine: JarvisEar (ear/), a small program beside the service that keeps the model loaded. It
// gets the utterance so far and answers with its text, several times a second, and takes the names on the screen so that they are heard
// more easily. The processor is hardly used for it, so everything else goes on meanwhile.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const READY_MS = 180_000; // the first time on a Mac the chip has to be given the model, which takes a while
const SLOW_MS = 300; // told in the log
const NONE = new Float32Array(0);

function frame(kind, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32LE(kind, 0);
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

export class Ear {
  constructor({ bin, dir, version = "ultra", env = process.env, launch = spawn }) {
    this.waiting = [];
    this.child = launch(bin, [dir, version], { stdio: ["pipe", "pipe", "ignore"], env });
    this.ready = new Promise((resolve, reject) => {
      const late = setTimeout(() => reject(new Error("the speech model did not load")), READY_MS);
      this.first = (m) => { clearTimeout(late); this.first = null; m.ready ? resolve(m.ms) : reject(new Error(m.error ?? "the speech model did not load")); };
    });
    this.ready.catch(() => {});
    createInterface({ input: this.child.stdout }).on("line", (l) => this.heard(l));
    this.child.stdin.on("error", () => {});
    const over = () => { this.gone = true; this.first?.({ error: "the speech program ended" }); for (const w of this.waiting.splice(0)) w.reject(new Error("the speech program ended")); };
    this.child.once("exit", over);
    this.child.once("error", over);
  }

  heard(line) {
    let m;
    try { m = JSON.parse(line); } catch { return; }
    if (this.first) return this.first(m);
    const w = this.waiting.shift();
    if (w && Date.now() - w.at > SLOW_MS) console.error(`a reading took ${Date.now() - w.at} ms (${m.ms} of them in the model)`);
    w?.resolve({ text: m.text ?? "", ms: m.ms ?? 0 });
  }

  /** The text of these samples (16 kHz). */
  decode(samples = NONE) {
    if (this.gone) return Promise.reject(new Error("the speech program ended"));
    return new Promise((resolve, reject) => {
      this.waiting.push({ resolve, reject, at: Date.now() });
      this.child.stdin.write(frame(1, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength)));
    }).then((r) => r.text);
  }

  /** Names that may be said now: buttons on the screen, apps. */
  names(list) { if (!this.gone) this.child.stdin.write(frame(2, Buffer.from(JSON.stringify(list)))); }

  close() { this.child.kill(); }
}
