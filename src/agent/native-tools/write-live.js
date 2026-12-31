// A new page is seen being written (Solomon, 28 Dec 2026: "the table suddenly stood there finished"). It opens in front with its beginning, and its lines
// and rows come in a few steps (native GrowFile.swift). Only for a new file, and never while the person works somewhere else; when anything goes wrong
// the page is simply written whole, as before. Off: agent.writeLive: false.
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { hands, openBehind } from "../../hands.js";

const STEPS = 4, GAP_MS = 120, FIRST_LINES = 3, OP_MS = 15_000;
const APP = "com.apple.TextEdit";

/** stage.js is loaded late: it needs the tools itself. */
export const seen = async (rt) => !!rt?.executor && typeof rt.executor.op === "function" && rt.cfg?.agent?.writeLive !== false && !hands.apart && (await import("../stage.js")).worksInFront(rt);

/** The page in its steps, each with everything before it: first the title and the head of a table, last the whole. */
export function stepsOf(text, most = STEPS) {
  const lines = String(text).replace(/\r\n/g, "\n").split("\n"), full = lines.map((l, i) => (l.trim() && !/^\|[\s:|-]+\|$/.test(l.trim()) ? i : -1)).filter((i) => i >= 0);
  if (full.length <= 2) return [String(text)];
  const first = Math.min(FIRST_LINES, full.length - 1), rest = full.slice(first), each = Math.max(1, Math.ceil(rest.length / most)), ends = [];
  for (let i = each - 1; i < rest.length - 1; i += each) ends.push(rest[i]);
  const head = /^\|/.test(lines[full[first - 1]].trim()) && /^\|[\s:|-]+\|$/.test((lines[full[first - 1] + 1] ?? "").trim()) ? full[first - 1] + 1 : full[first - 1];
  return [head, ...ends].map((end) => lines.slice(0, end + 1).join("\n")).concat(String(text));
}

/** Writes `parts` (files) one after the other into `target`, whose window is open in front. True when all of it stands there. */
export async function writeLive(target, texts, { rt, run, write, app = APP }) {
  if (texts.length < 2) return false;
  const dir = mkdtempSync(join(tmpdir(), "jarvis-live-")), files = texts.map((_, i) => join(dir, `${i}${extname(target)}`));
  try {
    await Promise.all(files.map((f, i) => write(f, texts[i], run, texts.at(-1))));
    copyFileSync(files[0], target);
    await run("/usr/bin/open", openBehind(["-b", app, target]), { timeout: 15_000 });
    const r = await rt.executor.op("grow_file", { path: target, parts: files.slice(1), app, gap: GAP_MS }, OP_MS);
    rt.log?.(`write: seen in ${texts.length} steps${r?.slow ? ", shortened because the app shows them late" : ""}${r?.aside ? `; ${r.aside} other windows into the Dock` : ""}`);
    return true;
  } catch (e) { rt.log?.(`write: not step by step: ${String(e.message).slice(0, 100)}`); copyFileSync(files.at(-1), target); return true; } finally { rmSync(dir, { recursive: true, force: true }); }
}
