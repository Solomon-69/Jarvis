// What Jarvis did with each pop-up: <state>/popups.jsonl, one line each (app, who signed it, its words, the button, the decision, the result).
// It stays on this Mac. A box that is only seen again is not written twice; the file keeps its last lines.
import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { platform } from "../platform/index.js";

const MAX_BYTES = 256 * 1024, KEEP = 400;
export const popupLogFile = () => join(process.env.OPENSKYDIVE_LOG_DIR || platform.stateDir(), "popups.jsonl");
let last = "";

export function logPopup(p, { how, button = "", why = "", result = "" }, { file = popupLogFile() } = {}) {
  const line = { app: p.app, name: p.name ?? "", signer: p.signer ?? "", title: String(p.title ?? "").slice(0, 120), text: p.password ? "" : String(p.text ?? "").slice(0, 200), buttons: p.buttons ?? [], decision: how, why, button, result };
  const same = JSON.stringify(line);
  if (same === last) return;
  last = same;
  try {
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), ...line })}\n`, { mode: 0o600 });
    if (statSync(file).size > MAX_BYTES) writeFileSync(file, `${readFileSync(file, "utf8").trim().split("\n").slice(-KEEP).join("\n")}\n`, { mode: 0o600 });
  } catch { /* a full disk must not stop a task */ }
}
