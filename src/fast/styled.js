// Words with a look (big, bold, in a colour) put into whatever app is open, as a person pastes them: Pages has no quick way to a colour, and looking for
// it with the mouse took over a minute (1 Jan 2027). What was on the clipboard is there again afterwards.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { jxa } from "../agent/native-tools/sh.js";
import { colourOf } from "../agent/native-tools/rich-text.js";

const BODY = 12, HEADS = [28, 20, 16], PASTED_MS = 450; // points; a pasted text is taken from the clipboard a moment after the keys
const TOKEN = /\{([a-z]+|#[\da-f]{6}):\s*|\}|\*\*/gi;
const rtf = (s) => [...s].map((c) => (/[\\{}]/.test(c) ? `\\${c}` : c === "\t" ? "\\tab " : c.charCodeAt(0) < 128 ? c : [...Array(c.length).keys()].map((i) => `\\u${(c.charCodeAt(i) << 16) >> 16}?`).join(""))).join("");

/** Pages gives words pasted into a line the look of that line. As a paragraph of their own they keep it, but only what differs from most of that paragraph:
 * so a longer plain word rides along behind them, and both paragraph ends and that word go again (`RIDDEN`). Without a size they take the line's own. */
const RIDER = 7;
export const RIDDEN = [{ key: "delete" }, { key: "alt+delete" }, { key: "delete" }, { key: "ctrl+a" }, { key: "delete" }];

/** "# Museums in Porto", "{blue: words}", "**bold**" as RTF; `size` in points for all of it. Its last line has no end: one word put in place of another
 * must not break the line there (the macOS converter adds one, and makes every size a third bigger). */
export function styledText(text, size, { rider = false } = {}) {
  const own = Number(size) > 0 ? Math.min(200, Number(size)) : 0, colours = [];
  const number = (c) => { const i = colours.indexOf(c); return i < 0 ? colours.push(c) : i + 1; };
  const line = (l) => {
    // The colour may stand round the heading mark or inside it.
    const m = /^(\{[^:{}]+:\s*)?(#{1,3})\s+(.+)$/.exec(l), words = m ? `${m[1] ?? ""}${m[3]}` : l, at = own || (m ? HEADS[m[2].length - 1] : BODY);
    let bold = false, paint = [], from = 0, out = "";
    const put = (s) => { if (s) out += `{\\f0\\fs${Math.round(at * 2)}${m || bold ? "\\b" : ""}\\cf${paint.at(-1) ?? 0} ${rtf(s)}}`; };
    for (const t of words.matchAll(TOKEN)) {
      const colour = t[1] && colourOf(t[1]);
      if ((t[1] && !colour) || (t[0] === "}" && !paint.length)) continue; // words, not a mark
      put(words.slice(from, t.index)); from = t.index + t[0].length;
      if (colour) paint = [...paint, number(colour)]; else if (t[0] === "}") paint = paint.slice(0, -1); else bold = !bold;
    }
    put(words.slice(from));
    return out;
  };
  const lines = String(text).replace(/\r\n/g, "\n").split("\n").map(line);
  const table = colours.map((c) => `\\red${parseInt(c.slice(0, 2), 16)}\\green${parseInt(c.slice(2, 4), 16)}\\blue${parseInt(c.slice(4), 16)};`).join("");
  return `{\\rtf1\\ansi\\uc1{\\fonttbl{\\f0\\fswiss Helvetica;}}{\\colortbl;${table}}${rider ? "\\par\n" : ""}${lines.join("\\par\n")}${rider ? `{\\f0\\fs${2 * (own ? RIDER : BODY)}\\cf0  ${"x".repeat(Math.max(...lines.map((l) => l.length)))}}\\par\n` : ""}}`;
}

const keep = (dir) => `ObjC.import("AppKit"); const pb = $.NSPasteboard.generalPasteboard, types = ObjC.deepUnwrap(pb.types) || [], got = [];
types.slice(0, 12).forEach((t, i) => { const d = pb.dataForType(t); if (d && !d.isNil() && d.writeToFileAtomically(${JSON.stringify(dir)} + "/" + i, true)) got.push([t, i]); }); JSON.stringify(got)`;
const give = (dir, list) => `ObjC.import("AppKit"); const pb = $.NSPasteboard.generalPasteboard; pb.clearContents;
${JSON.stringify(list)}.forEach(([t, i]) => { const d = $.NSData.dataWithContentsOfFile(${JSON.stringify(dir)} + "/" + i); if (d && !d.isNil()) pb.setDataForType(d, t); }); "ok"`;

/** `press()` pastes in the app. */
export async function pasteStyled(text, size, press, { rider, script = jxa, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "jarvis-styled-"));
  try {
    writeFileSync(join(dir, "s.rtf"), styledText(text, size, { rider }), "latin1");
    const before = JSON.parse(String(await script(keep(dir), 8000)).trim() || "[]");
    try {
      await script(give(dir, [["public.rtf", "s.rtf"]]), 8000);
      await press();
      await wait(PASTED_MS);
    } finally { await script(give(dir, before), 8000); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
