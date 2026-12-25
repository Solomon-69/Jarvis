// Where the time of a delegated run goes, for its trace (docs/run-traces.md): from the request to the first decision, the first
// action, then thinking, acting, waiting for the screen, reading it. Every number is milliseconds; `busy` counts overlapping calls once.
export class Stages {
  constructor(t0 = Date.now()) { Object.assign(this, { t0, sums: { act: 0, wait: 0, read: 0, picture: 0, open: 0, own: 0 }, reads: 0, acts: 0, open: 0, busy: 0 }); }

  since() { return Date.now() - this.t0; }
  sent() { this.brief ??= this.since(); }
  step() { this.action ??= this.since(); }

  begin(name) {
    this.decision ??= this.since();
    if (name !== "observe" && name !== "act") this.step();
    if (!this.open++) this.from = Date.now();
    return Date.now();
  }

  end(name, t, result) {
    if (!--this.open) this.busy += Date.now() - this.from;
    const ms = Date.now() - t, d = result?.structuredContent?.timing ?? timingIn(result);
    if (name === "observe") { this.reads++; this.sums.read += ms; } else if (name === "act" && d) {
      this.acts++;
      this.sums.act += d.steps_ms ?? 0; this.sums.wait += d.wait_ms ?? 0; this.sums.read += d.state_ms ?? 0; this.sums.picture += d.image_ms ?? 0;
    } else if (name === "act") { this.acts++; this.sums.act += ms; } else this.sums[name === "open_app" ? "open" : "own"] += ms;
    return d;
  }

  summary() {
    const total = this.since();
    return { ...(this.heard && { heard_ms: this.heard }), first_look_ms: this.brief ?? null, first_decision_ms: this.decision ?? total, first_action_ms: this.action ?? null, thinking_ms: Math.max(0, total - this.busy),
      acting_ms: this.sums.act, waiting_ms: this.sums.wait, reading_ms: this.sums.read, picture_ms: this.sums.picture, opening_ms: this.sums.open, own_tools_ms: this.sums.own, reads: this.reads, acts: this.acts, total_ms: total };
  }
}

function timingIn(result) {
  const t = result?.content?.[0]?.text;
  if (typeof t !== "string" || !t.startsWith("{")) return null;
  try { return JSON.parse(t).timing ?? null; } catch { return null; }
}
