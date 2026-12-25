// Gemini as the brain: the user's own, unmodified Antigravity CLI (`agy`), signed in to their Google account in its own window, kept
// running out of sight (agent.hiddenAgent "gemini"; hidden.js). The session is the one `jarvis antigravity` opens (antigravity.js
// says how it works); here the service holds it itself. agy has no command that says whether someone is signed in, so a session
// that ends before it has opened counts as signed out.
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { platform } from "../platform/index.js";
import { HiddenAgent, findBin } from "./hidden.js";
import { agyArgs, registerMcp, turnText, userLine, writeAgent } from "./antigravity.js";

export const geminiBin = (env = process.env, exists) => env.OPENSKYDIVE_AGY_BIN || findBin("agy", env, exists);

export class HiddenGemini extends HiddenAgent {
  static dir = () => join(process.env.OPENSKYDIVE_LOG_DIR ?? platform.stateDir(), "antigravity");
  id = "gemini";
  name = "gemini";
  client = "gemini";

  key(s) { return `${s.antigravityModel ?? ""}|${s.antigravityEffort ?? ""}`; }
  model(s) { return s.antigravityModel; }
  bin() { return geminiBin(this.env); }

  launch(bin, s) {
    mkdirSync(this.dir, { recursive: true });
    (this.prepare ?? ((b) => { writeAgent(this.dir); registerMcp(b, { env: this.env }); }))(bin);
    this.opened = false;
    const child = this.run(bin, agyArgs([], { model: s.antigravityModel ?? "", effort: s.antigravityEffort ?? "low" }), { cwd: this.dir, env: this.childEnv(), stdio: ["pipe", "pipe", "pipe"] });
    child.once("exit", () => { if (this.child === child && !this.opened) this.state = "signin"; });
    child.stderr?.on("data", (d) => { if (!this.opened && /sign.?in|log.?in|authenticat/i.test(String(d))) this.signedOut(child); });
    return child;
  }

  write(child, msg) { child.stdin.write(userLine(turnText(msg))); }

  event(child, e) {
    this.opened = true;
    if (e.event !== "result") return;
    this.open = Math.max(0, this.open - 1);
    const why = String(e.result?.error ?? "");
    this.log(`gemini turn ${e.result?.status ?? "done"} ${e.result?.duration_seconds ?? "?"} s${why && `: ${why.slice(0, 300)}`}`);
    if (/quota|usage limit|resource.?exhausted/i.test(why)) return this.spent(child);
    if (/not (signed|logged) in|unauthenticated|\b401\b/i.test(why)) this.signedOut(child);
  }
}
