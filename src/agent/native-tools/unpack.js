// Archives unpacked in one call: one of them or a whole folder of them, everything beside them or only what is wanted ("all the PDFs") together in
// one folder. A broken archive is named and the others go on. Nothing is written over, nothing leaves the folder it is meant for, the archives stay.
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statfsSync } from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";
import { notThere } from "../../rules/near-names.js";
import { exec, jxa, resolveHomePath } from "./sh.js";

const ARCHIVE = /\.(?:zip|tar|tgz|tbz2?|txz|tar\.(?:gz|bz2|xz)|7z|rar)$/i, MOST = 200, TIME = 120_000;
const wild = (p) => new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i");
const rubbish = (n) => n === "__MACOSX" || n.startsWith("._") || n === ".DS_Store";
const stem = (n) => n.replace(ARCHIVE, "");

/** Every real file below `dir`; links are left out, because they can point anywhere. */
export function filesBelow(dir) {
  return readdirSync(dir).filter((n) => !rubbish(n)).sort().flatMap((n) => { const f = join(dir, n), s = lstatSync(f); return s.isDirectory() ? filesBelow(f) : s.isFile() ? [f] : []; });
}
/** A name that is still free in `dir`: "guide.pdf", else "guide (Roses).pdf", else "guide (Roses 2).pdf". */
function free(dir, name, from) {
  const ext = extname(name), base = basename(name, ext);
  for (let i = 0; i < 1000; i++) { const n = i ? `${base} (${from}${i > 1 ? ` ${i}` : ""})${ext}` : name; if (!existsSync(join(dir, n))) return join(dir, n); }
  throw new Error(`no free name for ${name}`);
}
/** Path -> number of pages, for the PDFs among the files. */
export async function pageCounts(files, run = exec) {
  const pdfs = files.filter((f) => /\.pdf$/i.test(f)).slice(0, 500);
  if (!pdfs.length) return new Map();
  const js = `ObjC.import("Quartz"); JSON.stringify(${JSON.stringify(pdfs)}.map((f) => { const d = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(f)); return d.isNil() ? 0 : Number(d.pageCount); }))`;
  try { const n = JSON.parse(await jxa(js, 20_000, run)); return new Map(pdfs.map((f, i) => [f, n[i]])); } catch { return new Map(); }
}
/** What is wrong with an archive in plain words. A cut-off one is cut off for every program: said so, nobody tries it with a second one. */
export function whyBroken(message) {
  if (/truncated|unexpected end|end-of-central/i.test(message)) return "the file is cut off in the middle (checked: no program can open it, a fresh copy is needed)";
  if (/passphrase|password|encrypt/i.test(message)) return "it is locked with a password";
  const lines = message.split("\n").map((l) => l.replace(/^bsdtar: /, "").trim()).filter((l) => l && !/^(?:Command failed|Error exit delayed)/.test(l));
  return (lines[0] ?? "it could not be opened").slice(0, 160);
}
async function takeOut(file, tmp, run) {
  const listed = await run("/usr/bin/bsdtar", ["-tvf", file], { timeout: TIME });
  const bytes = listed.split("\n").reduce((sum, l) => sum + (Number(l.trim().split(/\s+/)[4]) || 0), 0), disk = statfsSync(tmp);
  if (bytes > (disk.bavail * disk.bsize) / 2) throw new Error("it would fill the disk");
  await run("/usr/bin/bsdtar", ["-xf", file, "-C", tmp], { timeout: TIME });
}

export async function unpack({ path, names, to }, { run = exec, home }) {
  if (!path) return { text: "error: unzip needs path: the archive, or the folder with the archives" };
  const src = resolveHomePath(path, { home, searchDesktop: true });
  if (!existsSync(src)) return { text: notThere("file", src, { home }) };
  const folder = lstatSync(src).isDirectory(), dir = folder ? src : dirname(src), asked = (Array.isArray(names) ? names : names ? [names] : []).map(String);
  const which = asked.filter((n) => ARCHIVE.test(n)).map((n) => wild(basename(n))), wanted = asked.filter((n) => !ARCHIVE.test(n)).map((n) => wild(basename(n)));
  const archives = (folder ? readdirSync(src).filter((n) => !n.startsWith(".") && ARCHIVE.test(n) && (!which.length || which.some((w) => w.test(n)))).sort() : [basename(src)]).slice(0, MOST);
  if (!archives.length || (!folder && !ARCHIVE.test(src))) return { text: `error: no archive ${folder ? "in" : "at"} ${src.replace(home, "~")}` };
  const target = to ? resolveHomePath(/^[~/]/.test(to) ? to : /^(?:Desktop|Documents|Downloads)(?:\/|$)/i.test(to) ? join(home, to) : join(dir, to), { home }) : dir;
  const out = [], broken = [];
  mkdirSync(target, { recursive: true });
  for (const name of archives) {
    const tmp = mkdtempSync(join(target, ".unpack-"));
    try {
      await takeOut(join(dir, name), tmp, run);
      if (wanted.length) for (const f of filesBelow(tmp).filter((x) => wanted.some((w) => w.test(basename(x))))) { const at = free(target, basename(f), stem(name)); renameSync(f, at); out.push({ at, from: name }); }
      else {
        const top = readdirSync(tmp).filter((n) => !rubbish(n)), one = top.length === 1, at = free(target, one ? top[0] : stem(name), "unpacked");
        if (one) renameSync(join(tmp, top[0]), at); else { mkdirSync(at); for (const n of top) renameSync(join(tmp, n), join(at, n)); }
        out.push(...(lstatSync(at).isDirectory() ? filesBelow(at) : [at]).map((f) => ({ at: f, from: name })));
      }
    } catch (e) { broken.push(`${name}: ${whyBroken(`${e.message}\n${e.stderr ?? ""}`)}`); }
    finally { rmSync(tmp, { recursive: true, force: true }); }
  }
  const pages = await pageCounts(out.map((o) => o.at), run), line = (o) => `${relative(target, o.at)} (${pages.has(o.at) ? `${pages.get(o.at)} pages, ` : ""}from ${o.from})`;
  const bad = broken.length ? `\nDAMAGED, so nothing came out of it; the others are done and the job is finished: tell the user in one sentence:\n${broken.join("\n")}` : "";
  if (!out.length) return { text: broken.length ? `error: nothing could be unpacked${bad}` : `ok: unpacked ${archives.length}, but nothing in them matches ${asked.join(", ")}` };
  return { text: `ok: ${archives.length - broken.length} of ${archives.length} archives unpacked, ${out.length} files are now in ${target.replace(home, "~")}; the archives stay${bad}\n${out.slice(0, 300).map(line).join("\n")}` };
}
