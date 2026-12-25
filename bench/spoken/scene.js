// What the spoken tasks share: a folder of their own, files and pages put into it, and a look at what the apps show.
import { openTarget } from "../../src/platform/newest.js";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

export const DIR = join(homedir(), "Documents", "Jarvis Test", "Spoken");
export const sh = promisify(execFile), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const put = (n, t) => writeFileSync(join(DIR, n), t);
export const read = (n) => (existsSync(join(DIR, n)) ? readFileSync(join(DIR, n), "utf8") : "");
export const show = async (app, file) => { await sh("/usr/bin/open", [...openTarget(app), join(DIR, file)]); await wait(1500); };
// Looked at and tidied through the service itself: a question put to another app by script can wait for a permission nobody is there to give.
const MCP = `http://127.0.0.1:${process.argv.includes("--port") ? process.argv[process.argv.indexOf("--port") + 1] : 18950}/mcp`;
let session = null, n = 0;
async function rpc(method, params) {
  const r = await fetch(MCP, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(session && { "mcp-session-id": session }) }, body: JSON.stringify({ jsonrpc: "2.0", id: ++n, method, params }) });
  session = r.headers.get("mcp-session-id") ?? session;
  const t = await r.text();
  return JSON.parse(t.startsWith("{") ? t : t.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join("") || "{}");
}
async function tool(name, args) {
  if (!session) await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "spoken", version: "1" } });
  return (await rpc("tools/call", { name, arguments: args })).result?.content?.map((c) => c.text ?? "").join("\n") ?? "";
}
/** What the front window of an app shows, as text. */
export const look = (app) => tool("observe", { app });
/** The table in front in Numbers, which its window does not show as text. */
export const table = async () => (await import("../../src/agent/native-tools/iwork.js")).runNumbers({ action: "read_table" }).then((r) => r.text);
/** The name of the page or document in front. */
export const title = async (app) => /^Window: "(.*)", App:/m.exec(await look(app))?.[1] ?? "";
/** Where the front window of an app is: {x, width}, from the list macOS keeps of all windows. */
export async function place(app) {
  const js = `ObjC.import("CoreGraphics"); const l = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(17, 0))), w = l.find((e) => e.kCGWindowOwnerName === "${app}" && e.kCGWindowLayer === 0); JSON.stringify(w ? { x: w.kCGWindowBounds.X, width: w.kCGWindowBounds.Width } : {})`;
  return JSON.parse((await sh("/usr/bin/osascript", ["-l", "JavaScript", "-e", js])).stdout);
}
/** Closes our own pages: only a tab whose address lies in the folder of these tasks. */
export async function closePages() {
  for (let i = 0; i < 8; i++) {
    if (!/Jarvis(?:%20| )Test\/Spoken\//.test(await look("Safari"))) return;
    await tool("act", { app: "Safari", steps: [{ key: "cmd+w" }], state: "none" });
    await wait(350);
  }
}
export const page = (title, body) => `<!doctype html><meta charset="utf-8"><title>${title}</title><style>body{font:18px system-ui;margin:40px}label{display:block;margin:12px 0}td,th{padding:6px 18px 6px 0}</style><h1>${title}</h1>${body}`;

