// Did Claude send this request? Whoever says who he is (x-jarvis-client) is believed; otherwise the program at the other end of the
// connection is looked up and its parents with it: a script that Claude Code runs belongs to Claude, however it was written.
import { execFile } from "node:child_process";
import { isClaude } from "./claude-control.js";

const LOOK_MS = 1500, DEEP = 12;
const read = (cmd, args) => new Promise((ok) => execFile(cmd, args, { timeout: LOOK_MS, maxBuffer: 4e6 }, (_e, out) => ok(String(out ?? ""))));
const CLAUDE = /(?:^|\/)claude(?:\.exe)?$|\/Claude\.app\/|\/claude-code\//i;

/** Is one of the parents of `pid` Claude? `own`: this service; what it started itself (Jarvis's own hidden Claude) does not count. */
export function underClaude(pid, table, own = process.pid) {
  const all = new Map(table.split("\n").map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean).map((m) => [Number(m[1]), { parent: Number(m[2]), name: m[3].trim() }]));
  const line = [];
  for (let at = pid, i = 0; i < DEEP && all.has(at) && at > 1; i++) { line.push(at); at = all.get(at).parent; }
  return !line.includes(own) && line.some((p) => CLAUDE.test(all.get(p).name));
}

export async function fromClaude(req, { run = read, own = process.pid } = {}) {
  const said = String(req.headers?.["x-jarvis-client"] ?? "").trim();
  if (said) return isClaude(said);
  if (/OpenSkydive|Jarvis|CFNetwork/i.test(req.headers?.["user-agent"] ?? "") || process.platform !== "darwin") return false; // the app itself
  const port = req.socket?.remotePort;
  if (!port) return false;
  const pids = (await run("/usr/sbin/lsof", ["-nP", `-iTCP:${port}`, "-sTCP:ESTABLISHED", "-Fp"])).match(/^p\d+$/gm)?.map((l) => Number(l.slice(1))).filter((p) => p !== own) ?? [];
  if (!pids.length) return false;
  const table = await run("/bin/ps", ["-axo", "pid=,ppid=,comm="]);
  return pids.some((p) => underClaude(p, table, own));
}
