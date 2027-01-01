// macOS Notes tool: find the notes that match some words and read them whole, in one call, without opening Notes on screen.
// The scoring is here, not in Notes: "whose body contains" is slow and misses a word in another form.
import { asq, exec, jxa, osascript } from "./sh.js";
import { spoiltByScript } from "../../rules/checklist.js";
import { passNote } from "../../rules/own-files.js";

const MAX_NOTES = 5, MAX_CHARS = 2500;

export const NOTES_FIND_HELP = "Find notes in the Notes app by words and read them in full, in one call. Several topics: put all their words in query. Without query: the newest notes. " +
  "add_to appends text to the note whose title is given.";
export const NOTES_FIND_PROPERTIES = {
  query: { type: "string", description: "Words to look for in titles and text" },
  add_to: { type: "string", description: "Title of a note to append text to" },
  text: { type: "string", description: "The text to append, with add_to" },
  delete: { type: "array", items: { type: "string" }, description: "Titles of notes to put in Recently Deleted" },
};

const STOP = new Set("a an and any about all are at for from have i in is it made me my of on or our that the these this to was we what with wrote note notes".split(" "));
const words = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
const stem = (w) => (w.length > 4 ? w.replace(/(ings?|ies|es|s|ed)$/, "") : w);

/**
 * Notes that hold the query's words, best first. A word few notes have says more than one that many have ("lisbon trip": every trip
 * note has "trip"), and a word in the title a little more. A note far behind the best one is left out: it would only be read for nothing.
 */
export function rankNotes(notes, query) {
  const want = [...new Set(words(query).filter((w) => !STOP.has(w)).map(stem))];
  if (!want.length) return [...notes].sort((a, b) => b.changed - a.changed);
  const read = notes.map((n) => ({ n, title: new Set(words(n.title).map(stem)), body: new Set(words(n.text).map(stem)) }));
  const has = (x, w) => x.title.has(w) || x.body.has(w);
  const rare = new Map(want.map((w) => [w, Math.log(1 + notes.length / Math.max(1, read.filter((x) => has(x, w)).length))]));
  const scored = read.map((x) => ({ n: x.n, score: want.reduce((s, w) => s + (has(x, w) ? rare.get(w) * (x.title.has(w) ? 1.5 : 1) : 0), 0) })).filter((x) => x.score > 0);
  const best = Math.max(0, ...scored.map((x) => x.score));
  return scored.filter((x) => x.score >= best * 0.5).sort((a, b) => b.score - a.score || b.n.changed - a.n.changed).map((x) => x.n);
}

// Notes lists the notes in its trash like any other; the trash is known by its name only, in the Mac's language.
const TRASH = ["Recently Deleted", "Suppressions récentes", "Supprimées récemment", "Supprimés récemment", "Zuletzt gelöscht", "Eliminado", "Eliminados", "Eliminadas recientemente", "Eliminados recientemente", "Eliminate di recente", "Eliminati di recente", "Apagadas", "Apagados", "Apagadas Recentemente",
  "最近删除", "最近刪除", "最近削除した項目", "최근 삭제된 항목", "Недавно удаленные", "נמחקו לאחרונה", "المحذوفة مؤخرًا", "Onlangs verwijderd"];
const READ = `const N = Application("Notes"); const all = N.notes, trash = new Set(${JSON.stringify(TRASH)});
const names = N.folders.name(), gone = new Set(); // asked of the trash itself: a deleted note goes on naming its old folder (1 Jan 2027)
N.folders.id().forEach((x, i) => { if (trash.has(names[i])) for (const n of N.folders.byId(x).notes.id()) gone.add(n); });
const title = all.name(), text = all.plaintext(), changed = all.modificationDate(), lock = all.passwordProtected(), id = all.id();
JSON.stringify(title.map((t, i) => ({ id: id[i], title: t, text: lock[i] ? "" : text[i], changed: +changed[i], locked: lock[i] })).filter((n) => !gone.has(n.id)))`;

export async function runNotesFind(args = {}, { run = exec } = {}) {
  const notes = JSON.parse(await jxa(READ, 30000, run)).filter((n) => !n.locked);
  if (args.add_to) return append(notes, args, run);
  if (args.delete) return remove(notes, [args.delete].flat(), run);
  const found = rankNotes(notes, args.query);
  if (!found.length) return { text: `ok: no note mentions “${args.query}” (${notes.length} notes looked at)` };
  const shown = found.slice(0, MAX_NOTES).map((n) => `## ${n.title} (changed ${new Date(n.changed).toLocaleDateString("en-CA")})\n${n.text.slice(0, MAX_CHARS)}${n.text.length > MAX_CHARS ? " …" : ""}`);
  return { text: `ok: ${found.length} note${found.length === 1 ? "" : "s"}${found.length > MAX_NOTES ? `, the best ${MAX_NOTES} follow` : ""}\n${shown.join("\n\n")}`, ...(args.query && found[0].id && { id: found[0].id }) };
}

/** Notes put in Recently Deleted by their titles: all of them, or none when one is not plain. */
async function remove(notes, titles, run) {
  const low = (s) => String(s).trim().toLowerCase(), picks = [];
  for (const t of titles) {
    const same = notes.filter((n) => low(n.title) === low(t)), some = same.length ? same : notes.filter((n) => low(t).length > 3 && low(n.title).includes(low(t)));
    if (some.length !== 1) return { text: `error: ${some.length ? `${some.length} notes` : "no note"} ${some.length ? `fit “${t}” (${some.slice(0, 5).map((n) => `“${n.title}”`).join(", ")})` : `is called “${t}”`}; nothing was deleted` };
    if (!picks.includes(some[0])) picks.push(some[0]);
  }
  if (!picks.length) return { text: "error: delete needs titles" };
  await osascript(`tell application id "com.apple.Notes"\n${picks.map((n) => `delete note id ${asq(n.id)}`).join("\n")}\nend tell`, 20000, run);
  const left = new Set(JSON.parse(await jxa(READ, 30000, run)).map((n) => n.id)), still = picks.filter((n) => left.has(n.id));
  const names = (xs) => xs.map((n) => `“${n.title}”`).join(", ");
  return { text: still.length ? `error: still there: ${names(still)}` : `ok: deleted ${names(picks)}; in Recently Deleted for 30 days` };
}

async function append(notes, args, run) {
  const same = notes.filter((n) => n.title.trim().toLowerCase() === String(args.add_to).trim().toLowerCase());
  const pick = same.length === 1 ? same : rankNotes(notes, args.add_to).slice(0, 1);
  if (!pick.length) return { text: `error: no note is called “${args.add_to}”` };
  if (!String(args.text ?? "").trim()) return { text: "error: text is required with add_to" };
  const [body, attached] = JSON.parse(await jxa(`const n = Application("Notes").notes.byId(${JSON.stringify(pick[0].id)}); let a = 0; try { a = n.attachments.length } catch (e) {} JSON.stringify([n.body(), a])`, 20000, run));
  if (spoiltByScript(body, attached)) {
    await jxa(`Application("Notes").notes.byId(${JSON.stringify(pick[0].id)}).show()`, 20000, run);
    if (same.length === 1) passNote(pick[0].text); // this very note was named: the hand may write where the script would have, once
    return { text: `error: “${pick[0].title}” holds a list, a table or a picture, which a script would spoil. It is open in Notes: click at its end and type there`, hand: { job: "add_to_note", title: pick[0].title, text: args.text, inList: /<\/[uo]l>\s*(?:<\/div>\s*)?$/i.test(body) } };
  }
  const html = String(args.text).trim().split(/\r?\n/).map((l) => `<div>${l.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") || "<br>"}</div>`).join("");
  const now = await jxa(`const n = Application("Notes").notes.byId(${JSON.stringify(pick[0].id)}); n.body = n.body() + ${JSON.stringify(html)}; n.plaintext()`, 20000, run);
  const last = String(args.text).trim().split(/\r?\n/).pop().trim();
  return { text: now.includes(last) ? `ok: added to the note “${pick[0].title}”` : "error: the note does not show the added text" };
}
