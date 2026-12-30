// A browser without a window, for studying a racing game: loads the page as a visitor does, muted, and reads what the page itself computes.
// Only for learning a track beforehand; the race is driven with real key presses in the real window (player.js).
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, existsSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const CACHE = join(homedir(), "Library/Caches/ms-playwright"), START_MS = 15_000;

/** The browser without a window that is already on this Mac, or null. Nothing is downloaded. */
export function findBrowser(dir = CACHE) {
  if (process.env.JARVIS_HEADLESS && existsSync(process.env.JARVIS_HEADLESS)) return process.env.JARVIS_HEADLESS;
  if (!existsSync(dir)) return null;
  for (const d of readdirSync(dir).filter((n) => n.startsWith("chromium_headless_shell-")).sort().reverse())
    for (const s of readdirSync(join(dir, d)).filter((n) => n.startsWith("chrome-headless-shell-"))) {
      const p = join(dir, d, s, "chrome-headless-shell");
      if (existsSync(p)) return p;
    }
  return null;
}

/** Opens `url`. `before`: script that runs ahead of the page's own. `refuse({url, method})`: requests that never leave. */
export async function openPage(url, { before, refuse, width = 1280, height = 720, browser = findBrowser() } = {}) {
  if (!browser) throw new Error("no browser without a window on this Mac");
  const profile = mkdtempSync(join(tmpdir(), "jarvis-race-"));
  const proc = spawn(browser, ["--remote-debugging-port=0", `--user-data-dir=${profile}`, "--mute-audio", "--use-angle=metal", `--window-size=${width},${height}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const gone = () => { try { proc.kill("SIGKILL"); } catch { /* it has ended */ } }, ends = ["SIGTERM", "SIGINT", "SIGHUP"], leave = () => { gone(); process.exit(1); };
  process.once("exit", gone); for (const e of ends) process.once(e, leave); // a stopped script must not leave its browser behind (30 Dec 2026: eight did, and the Mac stood at load 38)
  const ended = new Promise((ok) => proc.once("exit", ok));
  const close = async () => { process.off("exit", gone); for (const e of ends) process.off(e, leave); proc.kill(); await ended; rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); };
  try {
    const base = await new Promise((ok, no) => {
      let err = "";
      const t = setTimeout(() => no(new Error("the browser did not start")), START_MS);
      proc.once("error", no);
      proc.stderr.on("data", (d) => { const m = /ws:\/\/([^/\s]+)\//.exec(err += d); if (m) { clearTimeout(t); ok(m[1]); } });
    });
    const target = (await (await fetch(`http://${base}/json`)).json()).find((t) => t.type === "page");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("no connection to the browser")); });
    let id = 0;
    const waiting = new Map(), refused = [];
    const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); });
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); return m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); }
      if (m.method !== "Fetch.requestPaused") return;
      const { requestId, request } = m.params, no = refuse?.(request);
      if (no) refused.push(`${request.method} ${request.url}`);
      send(no ? "Fetch.failRequest" : "Fetch.continueRequest", { requestId, ...(no && { errorReason: "BlockedByClient" }) }).catch(() => {});
    };
    await send("Page.enable");
    if (refuse) await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    if (before) await send("Page.addScriptToEvaluateOnNewDocument", { source: before });
    await send("Page.navigate", { url });
    const run = async (expression) => {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const key = (code, down) => send("Input.dispatchKeyEvent", { type: down ? "keyDown" : "keyUp", code, key: code, windowsVirtualKeyCode: 0 });
    const until = async (expression, ms = 30_000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await run(expression).catch(() => null); if (v) return v; await new Promise((ok) => setTimeout(ok, 150)); } throw new Error(`waited in vain for: ${expression.slice(0, 90)}`); };
    const picture = async () => Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64");
    return { run, key, until, picture, send, refused, close };
  } catch (e) { await close(); throw e; }
}
