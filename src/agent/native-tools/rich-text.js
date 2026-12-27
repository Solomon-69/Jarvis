// A file whose name ends in .rtf, .docx, .doc or .odt has to be one: plain words saved under such a name cannot be opened ("The document could not be
// opened", thanks, 27 Dec 2026). macOS's own textutil writes and reads them; every other ending holds the words as they are.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";

const KINDS = { ".rtf": "rtf", ".docx": "docx", ".doc": "doc", ".odt": "odt" }, MS = 15_000;
export const isRich = (file) => Object.hasOwn(KINDS, extname(String(file)).toLowerCase());

/** The words in a file, or null when it cannot be read. */
export async function textIn(file, run) {
  if (!existsSync(file)) return null;
  try {
    if (!isRich(file)) return readFileSync(file, "utf8");
    const r = await run("/usr/bin/textutil", ["-convert", "txt", "-encoding", "UTF-8", "-stdout", file], { timeout: MS });
    return String(r?.stdout ?? r ?? "");
  } catch { return null; }
}

export async function writeText(file, text, run) {
  if (!isRich(file)) return writeFileSync(file, text, "utf8");
  const dir = mkdtempSync(join(tmpdir(), "jarvis-text-")), plain = join(dir, "text.txt");
  try {
    writeFileSync(plain, text, "utf8");
    await run("/usr/bin/textutil", ["-convert", KINDS[extname(file).toLowerCase()], "-inputencoding", "UTF-8", "-font", "Helvetica", "-fontsize", "12", plain, "-output", file], { timeout: MS });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
