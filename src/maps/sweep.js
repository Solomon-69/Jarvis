// Learning the apps of this Mac while nobody uses it: each app that is open and has no map for its version is looked at. Nothing is
// pressed and nothing is opened: an app that opens can ask the person things (founder 2026-12-25, about 50 pop-ups). Maps of the usual
// apps come with Jarvis; another app is learned the first time it is open. `opens` (the maintainer's /maps/learn {open:true}) opens them.
import { execFile } from "node:child_process";
import { idleSeconds } from "../presence.js";
import { appMap, installed, learn, leftOut, learnedHere } from "./apps.js";
import { newestOf } from "../platform/newest.js";
import { infoOf } from "./bundles.js";

const AWAY_S = 300, EVERY_MS = 20 * 60_000, PER_ROUND = 12;
// Heavy, or something else than a window with menus starts with them.
const SKIP = /installer|uninstall|migration|erase assistant|boot camp|setup assistant|feedback assistant|screen ?sharing|remote desktop|activity monitor|console|automator application stub|^com\.adobe\.(?!premiere)|epic|steam_osx|studio display|calculator/i;
const run = (cmd, args, ms = 8000) => new Promise((ok) => execFile(cmd, args, { timeout: ms }, (e, out) => ok(e ? null : String(out))));
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const isOpen = async (id) => /pid/i.test((await run("/usr/bin/lsappinfo", ["info", "-only", "pid", id])) ?? "");
// Looked at only while the person has them open: these switch the camera on as they open, and a browser opened and closed again would
// lose the windows of the last time.
// Premiere is too heavy to open just for this.
const ONLY_OPEN = /premiere|photo ?booth|facetime|magnifier|desk ?view|^com\.(?:google\.chrome|apple\.safari|microsoft\.edgemac|brave\.|operasoftware)|^org\.mozilla|^company\.thebrowser/i;
export const onlyOpen = (a) => ONLY_OPEN.test(a.id) || ONLY_OPEN.test(a.name);
/** Has the person opened this app before? The first opening asks them things ("downloaded from the Internet", "would like to access your
 * Downloads folder"), and those questions are not for us to bring up (founder 2026-12-25). `used` is Spotlight's last use, `mark` the
 * quarantine mark, whose 0x40 says that the person agreed to open it. Not known counts as never. */
export function openedBefore(used, mark) {
  if (!/\d{4}-\d\d-\d\d/.test(used ?? "")) return false;
  const flags = parseInt(String(mark ?? "").split(";")[0], 16);
  return !mark?.trim() || (flags & 0x40) !== 0;
}
const known = async (path) => openedBefore(await run("/usr/bin/mdls", ["-raw", "-name", "kMDItemLastUsedDate", path]), await run("/usr/bin/xattr", ["-p", "com.apple.quarantine", path]));
const onPower = async () => /AC Power/.test((await run("/usr/bin/pmset", ["-g", "batt"])) ?? "AC Power");

/** Apps to learn: no map yet, or one of another version. */
export function toLearn({ again = false } = {}) {
  const seen = new Set();
  return installed().map((a) => ({ ...a, ...infoOf(a.path) })).filter((a) => a.id && !newestOf(a.id)?.older.includes(a.id) && !a.hidden && !leftOut(a.id, a.name) && !SKIP.test(a.id) && !SKIP.test(a.name))
    .filter((a) => !seen.has(a.id) && seen.add(a.id))
    .filter((a) => again || !learnedHere(a.id) || appMap(a.id)?.version !== a.version);
}

const failed = new Map();
/** Opens, reads and closes them. x: the executor; quit(id): asks an app to close, saving nothing. stop(): true to end early. */
export async function sweep(x, { list = toLearn(), quit = (id) => x.quit(id), stop = () => false, log = () => {}, before = known, opens = false } = {}) {
  let n = 0;
  for (const a of list) {
    if (stop()) break;
    const was = await isOpen(a.id);
    if (!was && (!opens || onlyOpen(a) || !(await before(a.path)))) continue; // learned once the person has it open
    if (!was && (await run("/usr/bin/open", ["-g", "-j", a.path], 15000)) === null) { failed.set(a.id, a.version); continue; }
    let map = null;
    for (const end = Date.now() + (was ? 1500 : 9000); !map && Date.now() < end && !stop();) { await wait(was ? 50 : 900); map = await learn(x, a, log).catch(() => null); }
    if (map) n++; else { failed.set(a.id, a.version); log(`map: ${a.name} showed no menus`); }
    if (!was) await quit(a.id).catch(() => {});
  }
  return n;
}

/** The quiet round: only with nobody at the Mac, on mains power, with no task running. */
const busy = (rt) => !!rt.lanes?.detail?.().running.length;
export function keepLearning(rt, log = rt.log) {
  let going = false;
  const t = setInterval(async () => {
    const x = rt.engine?.x;
    if (going || typeof x?.menus !== "function" || (idleSeconds() ?? 0) < AWAY_S || busy(rt) || !(await onPower())) return;
    going = true;
    try { const list = toLearn().filter((a) => failed.get(a.id) !== a.version).slice(0, PER_ROUND); if (list.length) await sweep(x, { list, log, stop: () => (idleSeconds() ?? 0) < 20 || busy(rt) }); } catch (e) { log(`map: ${e.message}`); } finally { going = false; }
  }, EVERY_MS);
  t.unref();
  return () => clearInterval(t);
}

/** POST /maps/learn {apps?: [names], again?, now?, open?}: learns now, and says how many. Asked for from this Mac only. */
export async function learnNow(rt, req, res) {
  let body = {};
  try { const chunks = []; for await (const c of req) chunks.push(c); body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { /* everything */ }
  const names = Array.isArray(body.apps) ? body.apps.map((n) => String(n).toLowerCase()) : null;
  const list = toLearn({ again: !!body.again || !!names }).filter((a) => !names || names.includes(a.name.toLowerCase()) || names.includes(a.id.toLowerCase()));
  const away = idleSeconds() ?? 0;
  const n = await sweep(rt.engine.x, { list, log: rt.log, opens: body.open === true, stop: () => !body.now && (idleSeconds() ?? 0) < Math.min(away, 2) });
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ asked: list.length, learned: n, without: [...failed.keys()] }));
}
