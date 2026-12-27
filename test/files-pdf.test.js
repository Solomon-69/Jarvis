import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { runFiles as files } from "../src/agent/native-tools/files.js";
import { pagesOf } from "../src/agent/native-tools/files-pdf.js";

const mac = process.platform === "darwin";
/** A small PDF with one line of text on each page. */
function paper(lines) {
  const objects = [`<< /Type /Catalog /Pages 2 0 R >>`, `<< /Type /Pages /Count ${lines.length} /Kids [${lines.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`];
  for (const [i, l] of lines.entries()) { const s = `BT /F1 24 Tf 72 700 Td (${l}) Tj ET`; objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`); }
  let out = "%PDF-1.4\n"; const at = objects.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = out.length;
  return `${out}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
}

test("pages are named as people name them", () => {
  assert.deepEqual(pagesOf("2-4, 7", 9), [1, 2, 3, 6]);
  assert.deepEqual(pagesOf("3 to 1 and last", 5), [2, 1, 0, 4]);
  assert.deepEqual(pagesOf(undefined, 3), [0, 1, 2]);
  assert.throws(() => pagesOf("4", 3), /no page “4”: the file has 3/);
});

test("PDFs are joined in order, pages taken out, and only its own PDF is written again", { skip: !mac }, async (t) => {
  const base = join(homedir(), ".cache"); mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, "jarvis-pdf-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "welcome.pdf"), paper(["Welcome"])); writeFileSync(join(dir, "map.pdf"), paper(["Map one", "Map two", "Map three"])); writeFileSync(join(dir, "theirs.pdf"), paper(["Theirs"]));
  const before = readFileSync(join(dir, "map.pdf"));
  const text = async (n) => (await files({ action: "read_pdf", path: join(dir, n) })).text.replace(/^.*?:\n/s, "").replace(/\s*\n---\n\s*/g, " / ").trim();
  const a = await files({ action: "pdf", path: dir, files: ["welcome", { file: "map.pdf", pages: "2-3" }], to: "booklet" });
  assert.match(a.text, /^ok: made .*booklet\.pdf, 3 pages from 2 files, in this order: welcome\.pdf; map\.pdf \(pages 2, 3 of 3\)/);
  assert.equal(await text("booklet.pdf"), "Welcome / Map two / Map three");
  const b = await files({ action: "pdf", path: dir, files: [{ file: "map.pdf", pages: "1" }, "welcome.pdf"], to: "booklet.pdf" });
  assert.match(b.text, /^ok: made/);
  assert.equal(await text("booklet.pdf"), "Map one / Welcome");
  assert.match((await files({ action: "pdf", path: dir, files: ["welcome.pdf"], to: "theirs" })).text, /already there/);
  assert.match((await files({ action: "pdf", path: dir, files: ["nothing.pdf"], to: "x" })).text, /error: not found: nothing\.pdf/);
  assert.equal(existsSync(join(dir, "x.pdf")), false);
  assert.deepEqual(readFileSync(join(dir, "map.pdf")), before);
});
