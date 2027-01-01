// Whole jobs done the way a hand does them: menus, buttons, typing, opening a file. A script needs the person's permission for each app
// it talks to (macOS asks once for every one): without it, or when the script failed, the hand does the job (quickest.js).
import { wordsIn } from "../rules/word-count.js";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { icsEvent } from "../agent/native-tools/calendar.js";
import { decimalMark, localRows } from "../platform/number-format.js";
import { dataOf } from "./plan.js";
import { rememberNote } from "../rules/own-files.js";
import { boxSteps, hasBoxes, unboxed } from "../rules/checklist.js";
import { exec } from "../agent/native-tools/sh.js";
import { fromMarks, isMarked, unmarked, writeText } from "../agent/native-tools/rich-text.js";
import { pasteStyled } from "./styled.js";
import { madeTable } from "../agent/native-tools/which-table.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const lineOf = (tree, re) => String(tree).split("\n").find((l) => re.test(l));

/** Runs steps in one app; throws with what failed. `wrote` in the error: something may already stand on the screen. */
async function steps(run, app, list) {
  const r = await run.execute("act", { app, steps: list, state: "settled" }), d = dataOf(r);
  if (r.isError || !d || d.failed) throw Object.assign(new Error(d?.failed?.error ?? r.content[0].text), { wrote: (d?.failed?.i ?? 0) > 0 });
  return d.state ?? "";
}
async function open(run, args) {
  const r = await run.execute("open_app", args);
  if (r.isError || /^error/.test(r.content[0].text)) throw new Error(r.content[0].text);
}
/** A file of its own in a folder of its own, so the window gets a plain name and nothing is written over. */
const temp = (name, text) => { const f = join(mkdtempSync(join(tmpdir(), "jarvis-")), name); writeFileSync(f, text); return f; };
const plain = (s) => String(s ?? "").replace(/[\\/:*?"<>|\n\r]+/g, " ").trim().slice(0, 60);
const csv = (rows) => rows.map((r) => r.map((v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\n");

const SHOWN_MS = 6000, LOOK_MS = 200, CHOOSER = /ID: open-panel\b/, START = /^\s*\d+ button .*ID: _NS:33\b/m;
/** Does a window of `app` hold this new page? Its own "Open" box or its chooser of templates in front keeps a file from opening: "created" was said twice while
 * no table was there, and finding that out took 85 s (lakes, 28 Dec 2026). Such a box is cancelled and the file opened once more. */
async function isThere(run, app, name, again) {
  const x = run.rt?.engine?.x, words = String(name).normalize("NFC");
  if (typeof x?.ax !== "function") return true;
  let tried = false;
  for (let t = 0; t < SHOWN_MS; t += LOOK_MS) {
    const tree = String(await x.ax(app).catch(() => "")).normalize("NFC"), box = CHOOSER.test(tree) || START.test(tree);
    if (!box && tree.includes(words)) return true;
    const cancel = box && !tried && lineOf(tree, /^\s*\d+ button .*(?:ID: _NS:12\b|\b(?:Cancel|Annuler|Abbrechen|Cancelar|Annulla)\b)/);
    if (cancel) { tried = true; await steps(run, app, [{ click: Number(cancel.trim().split(" ")[0]) }]).catch(() => {}); await again(); }
    await wait(LOOK_MS);
  }
  return false;
}

/** The first line is the title, the rest is plain text: typed in one go, all of a note with ten facts stood there in title letters (28 Dec 2026). Shift-Command-B
 * is Notes' own "Body", for whoever has set new notes to begin with something else. */
export const titled = (said) => { const [first, ...rest] = said.split("\n"); return rest.length ? [{ type: first }, { key: "return" }, { key: "cmd+shift+b" }, { type: rest.join("\n") }] : [{ type: said }]; };

/** Apple's own page apps with their format panel open and nothing to format in it: no cursor and nothing chosen. Without the panel it cannot be told. */
export const nothingChosen = (tree) => /radio button .*Value: 1\b/.test(tree) && /element Description: \S/.test(tree) && !/^\s*\d+ (?:pop ?up button|combo ?box|text field|stepper|incrementor|slider|colou?r well)\b/im.test(String(tree));

const BOX_MS = 8000; // Calendar starts, reads the file and asks
const HAND = {
  /** A note of its own. The fixed rule lets text only into a note that is still empty, so a "New Note" that did nothing harms no other note. */
  async new_note({ text }, run) {
    const said = String(text ?? "").trim();
    if (!said) return null;
    await open(run, { app: "Notes" });
    await steps(run, "Notes", [{ menu: "File > New Note" }]);
    // The title goes in first, by itself, while the rule still sees an empty note. From then on the note is known by that title: before, the rule took it
    // for one of the person's own and the list under the title was missing (30 Dec 2026).
    const list = hasBoxes(said) ? boxSteps(said) : titled(said), cut = list.findIndex((s) => s.type) + 1;
    let tree = await steps(run, "Notes", list.slice(0, cut));
    if (cut < list.length) {
      rememberNote(list[cut - 1].type);
      try { tree = await steps(run, "Notes", list.slice(cut)); } catch (e) { throw Object.assign(e, { wrote: true }); }
    }
    rememberNote(said.split("\n").map(unboxed).join("\n"));
    const first = said.split("\n")[0].slice(0, 40);
    return tree.includes(first) ? { text: `ok: a new note says “${said.length > 120 ? `${said.slice(0, 120)}…` : said}”` } : { text: `ok: typed a new note that starts “${first}”; look at it to be sure` };
  },
  /** At the end of a note that a script would spoil; the script has shown it (notes-find.js). */
  async add_to_note({ text, title, inList }, run) {
    await open(run, { app: "Notes" });
    await steps(run, "Notes", [{ click: "text area" }, { key: "cmd+down" }, { type: "\n" }, ...boxSteps(String(text).trim(), inList)]);
    return { text: `ok: added at the end of the note “${title}”, where its list goes on` };
  },
  async textedit({ action, text, save_path }, run) {
    if (action !== "write_document" || save_path || typeof text !== "string") return null;
    await open(run, { app: "TextEdit" });
    await steps(run, "TextEdit", [{ menu: "File > New" }, { type: text }]);
    return { text: `ok: a new TextEdit document holds the text (${wordsIn(text)} words)` };
  },
  /** Pages opens a text file as a new document of its own; one with headings, a table or colours as a Word page, which it turns into its own. */
  async pages({ action, text, app, size }, run) {
    if (typeof text !== "string" || !text) return null;
    if (action === "styled") {
      const to = app || "Pages";
      // Keys alone do not put the cursor into a page that was just opened: the heading landed in a box of its own under the table (1 Jan 2027).
      if (/^(?:pages|numbers|keynote)\b/i.test(to) && nothingChosen(await run.rt?.engine?.x?.ax?.(to).catch(() => ""))) return { text: `error: no cursor is in the page of ${to}, so nothing was put in. Click into the text there first (observe with picture shows where), go to the place (cmd+up: the top), then do this again` };
      // Pages gives words pasted into a line the look of that line, and keeps their own only with the end of a paragraph: so with one, which then goes again.
      const ends = /\bpages\b/i.test(to) && !text.endsWith("\n");
      await pasteStyled(ends ? `${text}\n` : text, size, () => steps(run, to, [{ key: "cmd+v" }, ...(ends ? [{ key: "delete" }] : [])]));
      return { text: `ok: “${unmarked(text).replace(/^#+\s*/gm, "").slice(0, 80)}” was put in at the cursor in ${to} with that look` };
    }
    if (action !== "write_document") return null;
    const name = plain(unmarked(text.split("\n").find((l) => l.trim())).replace(/^[#\s|*]+/, "").split("|")[0].trim()) || "Text";
    if (isMarked(text)) {
      const file = temp(`${name}.docx`, ""), show = () => open(run, { app: "Pages", file });
      await writeText(file, fromMarks(text, { heading: true }), exec);
      await show();
      return await isThere(run, "Pages", name, show) ? { text: `ok: a new Pages document “${name}” is open with its headings, table and colours. That is all of it: do not make it again` } : { text: `error: Pages was given “${name}” but shows no window with it` };
    }
    await open(run, { app: "Pages", file: temp(`${name}.txt`, text) });
    return { text: `ok: a new Pages document “${name}” is open and holds the text` };
  },
  /** Numbers opens a list of rows as a new document with one table. */
  async numbers({ action, rows, title }, run) {
    if (action !== "create_table" || !Array.isArray(rows) || !rows.length || !rows.every((r) => Array.isArray(r) && r.length)) return null;
    const name = plain(title) || "Table";
    const file = temp(`${name}.csv`, csv(localRows(rows, await decimalMark()))), show = () => open(run, { app: "Numbers", file });
    await show();
    if (!await isThere(run, "Numbers", name, show)) return { text: `error: Numbers was given the table “${name}” but shows no window with it, so it is NOT there. Do not call this again for it: Numbers may have to be quit and opened first, and if that does not help, make the table in TextEdit (write_document) and say so` };
    madeTable(name);
    return { text: `ok: created Numbers document “${name}” with a ${rows.length}x${Math.max(...rows.map((r) => r.length))} table, open in Numbers` };
  },
  /** Calendar takes an event from a file, and asks which calendar when there are several. */
  async calendar(args, run) {
    if (args.action !== "add") return null;
    const e = icsEvent(args), x = run.rt.engine.x;
    await open(run, { app: "Calendar", file: temp(`${plain(args.title)}.ics`, e.ics) });
    // Its box is a window of its own, which the tree of the front window does not show. "Added" only when the box has gone (it stood
    // open once while the answer said that the event was in); Calendar may still be starting, so there is time for it to come.
    for (const end = Date.now() + BOX_MS; Date.now() < end; await wait(150)) {
      const box = (await x.popups?.("Calendar") ?? []).find((p) => p.buttons?.includes("OK") && p.buttons.length > 1 && !p.password);
      if (box && !args.calendar) {
        const how = (await x.popupPress("Calendar", box, "OK"))?.result;
        return { text: how === "closed" ? `ok: added ${e.said}` : `error: Calendar still asks which calendar ${e.said} goes in (OK: ${how}). It is not added yet: answer that box, do not add the event again.` };
      }
      const tree = await x.ax("Calendar").catch(() => ""), ok = lineOf(tree, /^\s*\d+ button (?:OK|Add|Ajouter|Añadir)\b/);
      if (ok) {
        const pick = lineOf(tree, /^\s*\d+ pop ?up button/), list = [];
        if (args.calendar && pick) list.push({ click: Number(pick.trim().split(" ")[0]), option: args.calendar });
        await steps(run, "Calendar", [...list, { click: Number(ok.trim().split(" ")[0]) }]);
        return { text: `ok: added ${e.said}` };
      }
    }
    return { text: `unsure: Calendar opened ${e.said} and showed no box. Look at that day before saying it is added; do not add it again.` };
  },
};

/** The answer of a job done by hand, or null: do it the other way. `name` and `args` as the tool was called. */
export async function byHand(run, name, args = {}) {
  const job = Object.hasOwn(HAND, name) ? HAND[name] : null;
  if (!job || process.platform !== "darwin") return null;
  run.whole = (run.whole ?? 0) + 1; // new words wait until it is done: an event was entered twice when they cut it in half (27 Dec 2026)
  try { return await job(args, run); } catch (e) {
    if (e.code === "rule") throw e;
    run.rt?.log?.(`by hand: ${name}: ${e.message}`);
    // Words may already stand somewhere: doing it a second time could make two.
    return e.wrote ? { text: `error: ${name} by hand stopped half way: ${e.message}. Observe the app and finish it there` } : null;
  } finally { run.whole -= 1; }
}
