// Whether Claude (Claude Code or the Claude app, connected over MCP) has the Mac now, told to the app as {type: "control"} events: the app
// is orange meanwhile. Codex the same way, in black. It begins with Claude's first call and ends when Claude says it is done (the `release` tool) or has been quiet for a
// while: between two calls Claude thinks, and that is still its turn. Jarvis's own hidden Claude does not come over MCP and is not counted.
import { INTERNAL } from "./executor/mcp-browser.js";

export const QUIET_MS = 20_000;

export const isClaude = (client) => /^claude\b/i.test(String(client ?? "").trim()) && !INTERNAL.has(String(client));

/** Who has a colour of his own while he works the Mac. */
export const hasColour = (client) => isClaude(client) || /^codex\b/i.test(String(client ?? "").trim());

export const RELEASE_TOOL = {
  name: "release",
  description: "Call once when your work on this Mac is finished: Jarvis turns back to its own blue and the pointer is the user's own again. Takes no arguments.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  outputSchema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"] },
};
export const RELEASED = { content: [{ type: "text", text: "Released: the Mac is the user's again." }], structuredContent: { ok: true } };

export class ClaudeControl {
  constructor(tell, { quietMs = QUIET_MS } = {}) {
    this.tell = tell;
    this.quietMs = quietMs;
    this.calls = 0;
    this.on = false;
    this.timer = null;
    this.tasks = new Set(); // the tasks Claude gave Jarvis that still run
    this.watchers = new Set();
  }

  /** A task of Jarvis's own that Claude has started: the Mac is Claude's until that task is over, however long nobody calls. */
  task(run, client = "claude") {
    if (this.tasks.has(run)) return;
    this.tasks.add(run);
    clearTimeout(this.timer);
    this.on = true;
    this.say(client);
  }

  over(run) { if (this.tasks.delete(run) && !this.tasks.size && this.calls === 0) this.end(); }

  /** Runs one call of `client`; the Mac is Claude's from its start until a while after its end. */
  async during(client, name, call) {
    if (!hasColour(client)) return call();
    if (name === RELEASE_TOOL.name) { if (!this.tasks.size) this.end(); return call(); }
    this.calls += 1;
    clearTimeout(this.timer);
    this.on = true;
    this.say(client); // at every call, so an app that opened late knows too
    try { return await call(); } finally {
      this.calls -= 1;
      if (this.calls === 0 && this.on && !this.tasks.size) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.end(), this.quietMs);
        this.timer.unref?.();
      }
    }
  }

  /** The program has closed its connection: nobody thinks any more, so the colour need not wait for the quiet. Only its own, never another's. */
  signedOff(client) { if (client === this.client && !this.calls && !this.tasks.size) this.end(); }

  end() {
    clearTimeout(this.timer);
    if (!this.on) return;
    this.on = false;
    this.say(null);
  }

  /** Calls `see(client or null)` now and at every change, until the returned function is called. */
  watch(see) {
    this.watchers.add(see);
    see(this.on ? this.client : null);
    return () => this.watchers.delete(see);
  }

  say(client) { this.client = client; for (const see of this.watchers) see(this.on ? client : null); this.tell({ type: "control", on: this.on, ...(client && { client: String(client) }), t: Date.now() }); }
}
