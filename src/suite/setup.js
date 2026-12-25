// The files a test run needs, made fresh in the test folder: a text file, two PDFs (one with a box to fill in), two pictures, a short film
// and a small disk image. Everything is drawn or written here; nothing is downloaded, and a file that is there already is kept.
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exec } from "../agent/native-tools/sh.js";

/** A small PDF, one page for each list of lines; `field` puts a text box with that name on the first page. */
export function pdf(pages, field) {
  const objs = [], add = (s) => objs.push(s);
  const esc = (t) => t.replace(/[\\()]/g, "\\$&"), kid = (i) => 4 + i * 2, box = 4 + pages.length * 2;
  add(`<< /Type /Catalog /Pages 2 0 R${field ? ` /AcroForm << /Fields [${box} 0 R] /NeedAppearances true /DR << /Font << /F1 3 0 R >> >> /DA (/F1 14 Tf 0 g) >>` : ""} >>`);
  add(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${kid(i)} 0 R`).join(" ")}] >>`);
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  pages.forEach((lines, i) => {
    const text = `BT /F1 18 Tf 72 740 Td 26 TL ${lines.map((l) => `(${esc(l)}) Tj T*`).join(" ")} ET`;
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${kid(i) + 1} 0 R${field && !i ? ` /Annots [${box} 0 R]` : ""} >>`);
    add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
  });
  if (field) add(`<< /Type /Annot /Subtype /Widget /FT /Tx /T (${esc(field)}) /TU (${esc(field)}) /Rect [72 560 360 590] /F 4 /DA (/F1 14 Tf 0 g) /MK << /BC [0 0 0] >> /P 4 0 R >>`);
  let out = "%PDF-1.5\n";
  const at = objs.map((o, i) => { const n = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; });
  const x = out.length;
  return `${out}xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
}

/** A picture of words, drawn as a PDF page and turned into a PNG by macOS. */
async function words(file, lines, run) {
  const tmp = join(tmpdir(), `jarvis-words-${process.pid}.pdf`);
  writeFileSync(tmp, pdf([lines]));
  // Through JPEG first: a page turned straight into a PNG has a see-through background, and black on nothing cannot be read.
  try { await run("/usr/bin/sips", ["-s", "format", "jpeg", "--resampleWidth", "1200", tmp, "--out", `${file}.jpg`]); await run("/usr/bin/sips", ["-s", "format", "png", `${file}.jpg`, "--out", file]); } finally { rmSync(tmp, { force: true }); rmSync(`${file}.jpg`, { force: true }); }
}
/** A photo with one clear subject: the first of macOS's own account pictures of animals. */
async function animal(file, run) {
  const dir = ["/Library/User Pictures/Animals", "/System/Library/User Pictures/Animals"].find((d) => existsSync(d));
  const all = dir ? readdirSync(dir).filter((n) => /\.(?:heic|tiff?|png|jpe?g)$/i.test(n)).sort() : [];
  if (!all.length) throw new Error("macOS has no animal pictures here");
  await run("/usr/bin/sips", ["-s", "format", "png", join(dir, all.find((n) => /cat|dog|owl|penguin/i.test(n)) ?? all[0]), "--out", file]);
}

/** Makes what is missing in `dir`; returns {made, missing: [{file, why}]}. */
export async function makeFiles(dir, { run = exec } = {}) {
  mkdirSync(dir, { recursive: true });
  const made = [], missing = [];
  const text = (t) => (f) => writeFileSync(f, t);
  const jobs = {
    "test.txt": text("Jarvis Test\nThis is a test file. The word banana is only in here.\nHelo wrld, this lne has mistaks.\n"),
    "Jarvis Test one.pdf": text(pdf([["Jarvis Test one, page 1", "Name:", "", "Highlight this line."], ["Jarvis Test one, page 2"]], "Name")),
    "Jarvis Test two.pdf": text(pdf([["Jarvis Test two, page 1"]])),
    "Jarvis Test words.png": (f) => words(f, ["Jarvis Test", "Read these words"], run),
    "Jarvis Test animal.png": (f) => animal(f, run),
    "Jarvis Test clip.mov": (f) => run("/usr/sbin/screencapture", ["-x", "-v", "-V6", f], { timeout: 30_000 }),
    "Jarvis Test disk.dmg": (f) => run("/usr/bin/hdiutil", ["create", "-quiet", "-size", "8m", "-fs", "HFS+", "-volname", "Jarvis Test Disk", f], { timeout: 60_000 }),
  };
  for (const [name, make] of Object.entries(jobs)) {
    const file = join(dir, name);
    if (existsSync(file)) continue;
    try { await make(file); if (!existsSync(file)) throw new Error("it was not made"); made.push(name); } catch (e) { missing.push({ file: name, why: e.message }); }
  }
  return { made, missing };
}
