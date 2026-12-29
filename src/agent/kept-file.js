// The file with what the user wants kept for good. Written whole beside the old one and then put in its place, with a second copy of the last
// good state: a file that was cut off or damaged once read as "nothing kept", and the next wish then wrote over all the others.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const copyOf = (file) => `${file}.copy`;

function linesIn(file) {
  try { const all = JSON.parse(readFileSync(file, "utf8")); return Array.isArray(all) ? all.filter((l) => typeof l === "string" && l.trim()) : null; } catch { return null; }
}

/** The lines kept; from the copy when the file itself is gone or damaged. */
export const readKept = (file) => linesIn(file) ?? linesIn(copyOf(file)) ?? [];

export function writeKept(file, lines) {
  mkdirSync(dirname(file), { recursive: true });
  const body = JSON.stringify(lines, null, 1);
  writeFileSync(`${file}.new`, body, { mode: 0o600 });
  renameSync(`${file}.new`, file);
  if (existsSync(file) && file !== "/dev/null") copyFileSync(file, copyOf(file));
}
