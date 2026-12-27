// How long an app has been running: one that has just started still opens the windows of last time.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);
/** "com.apple.TextEdit" and "TextEdit" are one app. */
export const nameOf = (app) => String(app ?? "").split(/[./]/).filter((p) => p && p !== "app").at(-1)?.toLowerCase() ?? "";
/** "01:02:03", "02:03", "1-02:03:04" as seconds. */
export const seconds = (t) => { const [rest, days = 0] = String(t).trim().split("-").reverse(), p = rest.split(":").map(Number); return p.reduce((n, v) => n * 60 + v, 0) + Number(days) * 86400; };

export async function ageOf(app, { run = exec } = {}) {
  const own = nameOf(app);
  if (!own) return null;
  const { stdout } = await run("/bin/ps", ["-axo", "etime=,comm="], { timeout: 1500, maxBuffer: 4 << 20 });
  const ages = stdout.split("\n").map((l) => /^\s*(\S+)\s+(.+)$/.exec(l)).filter((m) => m && m[2].split("/").at(-1).toLowerCase() === own).map((m) => seconds(m[1]));
  return ages.length ? Math.min(...ages) : null;
}
