// How many apps stay open (council of 26 Dec 2026, evening): as many as this Mac carries with ease. At the limit Jarvis hides, and later
// closes, only what it opened itself and nobody touched; never an app of the person, never one with anything unsaved, and an app they ask for
// always opens. "Automatic for this Mac" in Settings, or a number of their own (agent.appLimit).
import { totalmem } from "node:os";
import { hands } from "../hands.js";
import { exec, jxa } from "./native-tools/sh.js";
import { keepsOpen, watchesMac } from "./keeps-open.js";

const GB = 1024 ** 3, UNUSED_MS = 30 * 60_000, UNUSED_CRITICAL_MS = 10 * 60_000, HIDE_MS = 60_000, FACTS_MS = 60_000, LEAST = 3, LOW_BATTERY = 20, STRONG = 6;
const low = (s) => String(s ?? "").toLowerCase();

/** The number for a Mac: `memory` in bytes; `pressure`: 1 normal, 2 warning, 4 critical (macOS's own); `heat`: 0 to 3; `battery`: per cent, null on the mains. */
export function limitFor({ memory, pressure = 1, heat = 0, battery = null, saving = false, screens = 1, strong = false }) {
  const gb = memory / GB, base = gb < 12 ? 5 : gb < 20 ? 8 : 12, room = Math.min(2, Math.max(0, screens - 1)) * 2 + (strong ? 2 : 0); // more screens show more at once; a Pro, Max or Ultra chip carries more
  const cut = pressure >= 4 || heat >= 3 ? 4 : pressure >= 2 || heat >= 2 || saving || (battery !== null && battery <= LOW_BATTERY) ? 2 : 0; // only the largest counts
  return Math.max(LEAST, base + (gb < 12 ? 0 : room) - cut);
}

/** What this Mac is like now, asked at most once a minute. */
export async function macFacts({ run = exec, memory = totalmem() } = {}) {
  const read = async (cmd, args) => String(await run(cmd, args, { timeout: 2000 }).catch(() => ""));
  const [cores, shown, level, batt, power, therm] = await Promise.all([read("/usr/sbin/sysctl", ["-n", "hw.perflevel0.logicalcpu"]), jxa("ObjC.import('AppKit'); $.NSScreen.screens.count", 2000, run).catch(() => 1), read("/usr/sbin/sysctl", ["-n", "kern.memorystatus_vm_pressure_level"]), read("/usr/bin/pmset", ["-g", "batt"]), read("/usr/bin/pmset", ["-g"]), read("/usr/bin/pmset", ["-g", "therm"])]);
  const speed = Number(/CPU_Speed_Limit\s*=\s*(\d+)/.exec(therm)?.[1] ?? 100);
  return { memory, strong: Number(cores) >= STRONG, screens: Number(shown) || 1, pressure: Number(level) || 1, heat: speed < 60 ? 3 : speed < 90 ? 2 : 0, battery: /AC Power/.test(batt) ? null : Number(/(\d+)%/.exec(batt)?.[1] ?? 100), saving: /lowpowermode\s+1/.test(power) };
}

export class AppLimit {
  /** `op`: the helper; `setting()`: a number, or anything else for automatic. */
  constructor({ op, setting = () => null, facts = macFacts, touched = () => false, cancel = async () => {}, now = Date.now, log = () => {} }) { Object.assign(this, { op, setting, facts, touched, cancel, now, log }); this.mine = new Map(); this.usedAt = new Map(); this.known = null; }

  used(app) { this.usedAt.set(low(app), this.now()); }
  /** Jarvis has just opened it: it was not running before. */
  ours(app) { if (!this.mine.has(low(app))) this.mine.set(low(app), this.now()); }

  async limit() {
    const own = Number(this.setting());
    if (own >= 1) return { most: own, critical: false };
    if (!this.known || this.now() - this.known.at > FACTS_MS) this.known = { at: this.now(), facts: await this.facts() };
    return { most: limitFor(this.known.facts), critical: this.known.facts.pressure >= 4 };
  }

  /** `seen`: the apps on the screen for the task. What else Jarvis opened is hidden after a minute, and closed when there are too many. */
  async keep(seen) {
    const now = this.now(), open = (await this.op("apps", {})).apps ?? [], there = new Set(open.flatMap((a) => [low(a.name), low(a.id)]));
    for (const k of [...this.mine.keys()]) if (!there.has(k)) { this.mine.delete(k); this.usedAt.delete(k); }
    const is = (a, set) => set.some((s) => low(s) === low(a.name) || low(s) === low(a.id)), last = (a) => Math.max(this.usedAt.get(low(a.name)) ?? 0, this.usedAt.get(low(a.id)) ?? 0, this.mine.get(low(a.name)) ?? this.mine.get(low(a.id)) ?? 0);
    const ours = open.filter((a) => (this.mine.has(low(a.name)) || this.mine.has(low(a.id))) && !a.front && !is(a, seen) && !this.touched(a.name) && !this.touched(a.id)).sort((a, b) => last(a) - last(b));
    for (const a of ours) if (!a.hidden && now - last(a) > HIDE_MS) { await this.op("hide_app", { app: a.id || a.name }); this.log(`apps: ${a.name} hidden, not needed now`); }
    const { most, critical } = await this.limit();
    let over = open.length - most;
    for (const a of ours) {
      if (over <= 0) break;
      if (now - last(a) < (critical ? UNUSED_CRITICAL_MS : UNUSED_MS)) continue;
      if (await this.close(a)) over -= 1;
    }
    return { open: open.length, most };
  }

  /** Quits it the ordinary way. An app that asks something, or plays, stays: its box is answered with Cancel. */
  async close(a) {
    if (keepsOpen(a) || watchesMac(a)) return false;
    const facts = await this.op("may_close", { app: a.id || a.name }).catch(() => ({ yes: false }));
    if (!facts.yes) { if (facts.why) this.log(`apps: ${a.name} stays: ${facts.why}`); return false; }
    const r = await this.op("quit", { app: a.id || a.name, timeout_ms: 3000 }).catch(() => ({}));
    const gone = r.state === "quit" || r.state === "closing";
    if (gone) this.mine.delete(low(a.name));
    else await this.cancel(a.id || a.name).catch(() => {});
    this.log(`apps: ${a.name} ${gone ? "closed, nobody used it" : "stays open"}`);
    return gone;
  }
}

/** The box of an app that was asked to quit and would rather ask: answered with Cancel, so that nothing is left on the screen. */
async function cancelBox(x, app) {
  if ((await x.op("cancel_box", { app }, 3000).catch(() => null))?.yes) return;
  const box = (await x.popups(app)).filter((p) => p.kind !== "banner").at(-1), no = box?.buttons?.find((b) => /^(?:cancel|annuler|cancelar|not now)$/i.test(b.trim()));
  if (no) await x.popupPress(box.app, box, no);
}

export const limitOf = (rt) => (rt.appLimit ??= new AppLimit({ op: (op, args) => rt.executor.op(op, args, 4000), setting: () => rt.cfg?.agent?.appLimit, touched: (app) => hands.touched.has(low(app)), cancel: (app) => cancelBox(rt.executor, app), log: (s) => rt.log?.(s) }));
