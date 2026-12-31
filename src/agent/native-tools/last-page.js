// A small correction in the page that was just written, where no script may talk to TextEdit: the words are changed in what was written and the file gets
// them; its open window shows them by itself. On the screen, sentence by sentence with the search box, it took 20 s (31 Dec 2026).
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join } from "node:path";

const OP_MS = 8000, GAP_MS = 120;
let last = null;
const stamp = (file) => { try { return statSync(file).mtimeMs; } catch { return null; } };
const bareName = (s) => basename(String(s ?? "")).replace(/\.(?:rtf|txt)$/i, "").toLowerCase();

export const wrote = (target, text) => { last = { target, text: String(text), at: stamp(target) }; };

/** `sentences`: [[old, new], …]. The answer for the model, or null when this way does not fit: another page, changed since, or not these words. */
export async function correct({ document, sentences }, { rt, run, write }) {
  if (!last || !sentences.length || typeof rt?.executor?.op !== "function") return null;
  const { target } = last;
  if ((document && bareName(document) !== bareName(target)) || last.at === null || stamp(target) !== last.at) return null;
  const missing = sentences.filter(([old]) => !last.text.includes(old)).map(([old]) => old);
  if (missing.length === sentences.length) return null;
  const text = sentences.reduce((all, [old, to]) => all.split(old).join(to), last.text), dir = mkdtempSync(join(tmpdir(), "jarvis-page-")), file = join(dir, `page${extname(target)}`);
  try {
    await write(file, text, run, text);
    await rt.executor.op("grow_file", { path: target, parts: [file], app: "com.apple.TextEdit", gap: GAP_MS }, OP_MS);
  } catch (e) { rt.log?.(`textedit: not corrected in the file: ${String(e.message).slice(0, 100)}`); return null; } finally { rmSync(dir, { recursive: true, force: true }); }
  wrote(target, text);
  return { text: `ok: “${basename(target)}” is corrected and saved, sentences changed: ${sentences.length - missing.length}${missing.length ? `\nnot on the page in these words, so not changed: ${missing.map((m) => `“${m}”`).join(", ")}` : ""}` };
}

/** “Plan.rtf”, or “Plan 2.rtf” where that one is there already. */
export function freeBeside(target) {
  const end = extname(target), base = join(dirname(target), basename(target, end));
  for (let i = 1; ; i++) { const file = i === 1 ? target : `${base} ${i}${end}`; if (!existsSync(file)) return file; }
}
