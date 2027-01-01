// Words with a look (big, bold, in a colour) put into whatever app is open, as a person pastes them: Pages has no quick way to a colour, and looking for
// it with the mouse took over a minute (1 Jan 2027). What was on the clipboard is there again afterwards.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exec, jxa } from "../agent/native-tools/sh.js";
import { inline, writeText } from "../agent/native-tools/rich-text.js";

const BODY = 12, HEADS = [28, 20, 16], PASTED_MS = 450; // points; a pasted text is taken from the clipboard a moment after the keys
/** "# Museums in Porto", "{blue: words}", "**bold**" as a page of its own; `size` in points for all of it. */
export function styledPage(text, size) {
  const own = Number(size) > 0 ? Math.min(200, Number(size)) : 0;
  const lines = String(text).replace(/\r\n/g, "\n").split("\n").map((l) => {
    // The colour may stand round the heading mark or inside it.
    const m = /^(\{[^:{}]+:\s*)?(#{1,3})\s+(.+)$/.exec(l), words = m ? `${m[1] ?? ""}${m[3]}` : l, pt = own || (m ? HEADS[m[2].length - 1] : BODY);
    return `<p style="margin:0;font-family:Helvetica;font-size:${pt}pt">${m ? "<b>" : ""}${inline(words) || "<br>"}${m ? "</b>" : ""}</p>`;
  });
  return `<html><head><meta charset="utf-8"></head><body>${lines.join("\n")}</body></html>`;
}

const keep = (dir) => `ObjC.import("AppKit"); const pb = $.NSPasteboard.generalPasteboard, types = ObjC.deepUnwrap(pb.types) || [], got = [];
types.slice(0, 12).forEach((t, i) => { const d = pb.dataForType(t); if (d && !d.isNil() && d.writeToFileAtomically(${JSON.stringify(dir)} + "/" + i, true)) got.push([t, i]); }); JSON.stringify(got)`;
const give = (dir, list) => `ObjC.import("AppKit"); const pb = $.NSPasteboard.generalPasteboard; pb.clearContents;
${JSON.stringify(list)}.forEach(([t, i]) => { const d = $.NSData.dataWithContentsOfFile(${JSON.stringify(dir)} + "/" + i); if (d && !d.isNil()) pb.setDataForType(d, t); }); "ok"`;

/** `press()` pastes in the app. */
export async function pasteStyled(text, size, press, { run = exec, script = jxa, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "jarvis-styled-"));
  try {
    await writeText(join(dir, "s.rtf"), styledPage(text, size), run);
    const before = JSON.parse(String(await script(keep(dir), 8000)).trim() || "[]");
    try {
      await script(give(dir, [["public.rtf", "s.rtf"]]), 8000);
      await press();
      await wait(PASTED_MS);
    } finally { await script(give(dir, before), 8000); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
