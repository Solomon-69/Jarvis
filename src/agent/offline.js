// The internet is off: Claude, ChatGPT and Gemini cannot be asked, and a request sent to them would wait for minutes. The free model of this Mac
// takes over, when one is downloaded (brains/routes.js standIn), and gives the word back once the internet is there again. Without one, a plain
// question goes to the small model of macOS (own-answer.js), and everything Jarvis does by itself works as always.
import { networkInterfaces } from "node:os";

// Loopback, VPN tunnels and AirDrop have an address without any internet.
const NOT_NET = /^(?:lo|utun|awdl|llw|bridge|anpi|ap|gif|stf|ipsec|ppp)\d*/;
const usable = (a) => !a.internal && (a.family === "IPv4" || a.family === 4 ? !a.address.startsWith("169.254.") : /^[23]/i.test(a.address));
/** Is this Mac on any network at all? Read at once, nothing is sent. */
export const linked = (nets = networkInterfaces()) => Object.entries(nets).some(([name, list]) => !NOT_NET.test(name) && (list ?? []).some(usable));

/** Does the internet answer? Apple's own page for this question; nothing about the person is sent. */
export const answers = (get = fetch) => get("http://captive.apple.com/hotspot-detect.html", { signal: AbortSignal.timeout(3000), redirect: "manual" }).then(() => true, () => false);

/** Only for tests, set when the app is started from one: "1" as if there were no network, "bare" and no free model either. */
const TEST = process.env.JARVIS_TEST_OFFLINE;

const QUIET_MS = 6000, AGAIN_MS = 5000;
export const OFFLINE = "The internet does not answer.";

export class Offline {
  constructor({ standIn = () => null, link = linked, probe = answers, log = () => {}, wait = setTimeout, quietMs = QUIET_MS, againMs = AGAIN_MS } = {}) {
    Object.assign(this, { standIn, link, probe, log, wait, quietMs, againMs, on: false, ours: false, timer: null });
  }

  /** Before a request goes to an agent on the internet. */
  now() {
    if (!this.on && (TEST || !this.link())) this.begin("no network");
    return this.on;
  }

  begin(why) {
    if (this.on) return;
    this.on = true;
    this.log(`offline: ${why}`);
    this.again();
  }

  /** The free model takes the request, or false when there is none. Its start is waited for by the run (runs.ready). */
  take(runs) {
    const s = this.standIn();
    if (!s?.has() || TEST === "bare") return false;
    if (!s.on) { this.ours = true; runs.ready = s.start(); }
    return s.on;
  }

  again() {
    clearTimeout(this.timer);
    this.timer = this.wait(async () => {
      if (TEST || !this.link() || !(await this.probe())) return this.again();
      this.on = false;
      this.log("the internet is back");
      if (this.ours) { this.ours = false; this.standIn()?.end(); }
    }, this.againMs);
    this.timer?.unref?.();
  }

  /** A request that has gone to an agent and shows no sign of life: is it the internet? Then its run ends with words that say so. */
  watch(run, runs) {
    const heard = () => runs?.channel?.attached?.()?.net?.() < this.quietMs; // Claude was thinking, its answer already on the way, and the task ended with "no internet" (28 Dec 2026)
    const t = this.wait(async () => {
      if (heard() || run.result || run.stats?.tool_calls || await this.probe() || await this.probe() || heard() || run.result || run.stats?.tool_calls) return;
      this.begin("the internet does not answer");
      const free = this.take(runs);
      run.finish(false, `${OFFLINE} ${free ? "Until it does I work with the free model on this Mac: say it again." : "I can still do everything that needs no AI: open, close and arrange apps, press, type, sums, notes and reminders."}`, "error");
    }, this.quietMs);
    t?.unref?.();
  }
}
