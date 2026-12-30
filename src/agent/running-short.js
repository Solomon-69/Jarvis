// Tells the person when the Mac runs short of memory while Jarvis opens things: macOS's own word for it (its memory pressure), looked up beside
// the task so that nothing waits for it. Said at the end of an answer, at most once in half an hour. Jarvis closes nothing by itself.
import { platform } from "../platform/index.js";
import { exec } from "./native-tools/sh.js";

const AGAIN_MS = 30 * 60_000, FRESH_MS = 20_000, SHORT = 2; // 1 is normal, 2 is a warning, 4 is critical
const OPENS = new Set(["open_app", "activate_app", "show_app", "show_place", "web_go", "search_tab", "web_there"]);

/** The app that holds the most memory, its helpers counted with it; from `ps -Ao rss=,comm=`. */
export function heaviest(list) {
  const by = new Map();
  for (const l of String(list).split("\n")) {
    const m = /^\s*(\d+)\s+.*?\/([^/]+)\.app\//.exec(l);
    if (m && m[2] !== "Jarvis") by.set(m[2], (by.get(m[2]) ?? 0) + Number(m[1]));
  }
  return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export class RunningShort {
  constructor({ run = exec, now = Date.now, os = platform.name } = {}) { Object.assign(this, { run, now, os, found: null, said: -Infinity }); }

  /** Something is being opened: look, and let nobody wait. */
  see(ev) {
    if (this.os !== "darwin" || ev.state !== "started" || !OPENS.has(ev.name) || this.now() - this.said < AGAIN_MS) return null;
    return this.look().catch(() => {});
  }

  async look() {
    const level = Number(String(await this.run("/usr/sbin/sysctl", ["-n", "kern.memorystatus_vm_pressure_level"], { timeout: 2000 })).trim());
    this.found = level >= SHORT ? { at: this.now(), app: heaviest(await this.run("/bin/ps", ["-Ao", "rss=,comm="], { timeout: 3000 })) } : null;
  }

  /** The answer with the sentence at its end, or as it was. */
  after(text) {
    const more = this.line();
    return more && text && !/[.!?…:]["”’)]?\s*$/.test(text) ? `${text}.${more}` : `${text}${more}`;
  }

  /** The sentence for the end of an answer, or "". */
  line() {
    const f = this.found;
    this.found = null;
    if (!f || this.now() - f.at > FRESH_MS) return "";
    this.said = this.now();
    return ` Your Mac is running short of memory${f.app ? `: ${f.app} uses the most` : ""}.`;
  }
}
