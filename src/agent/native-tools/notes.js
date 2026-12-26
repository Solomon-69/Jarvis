// macOS Notes tool: add a new note directly, through Apple Events. It always makes a note of its own and reads it back.
// It never types into the note that happens to be open: with Notes on another Space, cmd+n did nothing and the words
// landed in the user's last note (2026-12-25).
import { asq, exec, osascript } from "./sh.js";
import { rememberNote } from "../../rules/own-files.js";

const RE = /\bnotes?\b|备忘录|備忘錄|笔记|筆記/i;
export const wantsNotes = (messages) => messages.some((m) => m.role === "user" && typeof m.content === "string" && RE.test(m.content));

export const NOTES_HELP = "Create a new note in the Notes app with the given text, in the background, in one call. Use it whenever the user wants something written as a note; never type into a note that is already open unless the user names that note. " +
  "The first line becomes its title.";
export const NOTES_PROPERTIES = { text: { type: "string", description: "The note's text; line breaks start new lines" } };

const html = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const flat = (s) => String(s).replace(/\s+/g, " ").trim();

export async function runNotes(args = {}, { run = exec } = {}) {
  const text = String(args.text ?? "").trim();
  if (!text) return { text: "error: text is required" };
  const body = text.split(/\r?\n/).map((l, i) => (i ? `<div>${html(l) || "<br>"}</div>` : `<h1>${html(l)}</h1>`)).join("");
  const out = await osascript(`tell application "Notes"\n  set n to make new note with properties {body:${asq(body)}}\n  return (id of n) & linefeed & (plaintext of n)\nend tell`, 20000, run);
  const [id, ...rest] = String(out).split(/\r?\n/);
  if (flat(rest.join(" ")) !== flat(text)) return { text: "error: the note was made but its text does not read back as asked" };
  rememberNote(text);
  return { text: `ok: a new note says “${text.length > 120 ? `${text.slice(0, 120)}…` : text}”`, id };
}
