// Files and notes Jarvis wrote itself while it runs. One of them may be written again without being asked ("no, the end of February"): it is still
// exactly what Jarvis wrote, so nothing of the user's is lost. Once anybody has changed it, it counts as theirs.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { oneForm } from "./file-names.js";

const MOST = 200;
const wrote = new Map(); // path -> what stood in it
const look = (file) => { try { return createHash("sha256").update(readFileSync(file)).digest("hex"); } catch { return null; } };

export function rememberWritten(file) {
  const now = look(file);
  if (!now) return;
  wrote.delete(oneForm(file));
  wrote.set(oneForm(file), now);
  if (wrote.size > MOST) wrote.delete(wrote.keys().next().value);
}

/** Its own file has another name or place now: it stays its own. Say it after the move, with whether it was its own before. */
export const movedOwn = (was, to) => { if (was) rememberWritten(to); };

export const isOwnFile = (file) => { const was = wrote.get(oneForm(file)); return was !== undefined && was === look(file); };

const PASS_MS = 12_000, NOTE_MS = 2 * 3600_000, STARTS = 120; // so much of a note the helper tells
const notes = new Map(); // how a note begins that Jarvis made -> when
const flat = (s) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();

/** A note Jarvis made for the user a while ago may be put right ("they start at two, write next to each one …"). */
export function rememberNote(text, now = Date.now()) {
  const t = flat(text).slice(0, STARTS);
  if (t) notes.set(t, now);
  if (notes.size > MOST) notes.delete(notes.keys().next().value);
}

/** A note of the person's own that was named for something to be added: the hand may write there for a moment, and then no longer. */
export function passNote(text, now = Date.now()) { if (!isOwnNote(text, now)) rememberNote(text, now - NOTE_MS + PASS_MS); }
/** `starts`: how the note on the screen begins. The same title is not enough, for the user may have a "Shopping" of their own: what follows it has to be
 *  Jarvis's too, up to where it was last changed. */
export function isOwnNote(starts, now = Date.now()) {
  const here = flat(starts).slice(0, STARTS), title = flat(String(starts ?? "").trimStart().split(/[\r\n]/)[0]);
  return [...notes].some(([mine, at]) => {
    if (now - at >= NOTE_MS || !title || !mine.startsWith(title)) return false;
    let same = 0;
    while (same < mine.length && mine[same] === here[same]) same++;
    return same === Math.max(mine.length, here.length) || (mine.length > title.length + 12 && same >= title.length + 12);
  });
}
