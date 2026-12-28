// Archives unpacked in one call: one of them or a whole folder of them, everything beside them or only what is wanted ("all the PDFs") together in
// one folder. A broken archive is named and the others go on. Nothing is written over, nothing leaves the folder it is meant for, the archives stay.
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statfsSync } from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";
import { notThere } from "../../rules/near-names.js";
import { exec, resolveHomePath } from "./sh.js";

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
  const js = `ObjC.import("Quartz"); function run(a) { return JSON.stringify(a.map((f) => { const d = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(f)); return d.isNil() ? 0 : Number(d.pageCount); })); }`;
  try { const n = JSON.parse(await run("/usr/bin/osascript", ["-l", "JavaScript", "-e", js, ...pdfs], { timeout: 20_000 })); return new Map(pdfs.map((f, i) => [f, n[i]])); } catch { return new Map(); }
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
    } catch (e) { broken.push(`${name}: ${String(e.message).split("\n").filter(Boolean).at(-1)?.slice(0, 160)}`); }
    finally { rmSync(tmp, { recursive: true, force: true }); }
  }
  const pages = await pageCounts(out.map((o) => o.at), run), line = (o) => `${relative(target, o.at)} (${pages.has(o.at) ? `${pages.get(o.at)} pages, ` : ""}from ${o.from})`;
  const bad = broken.length ? `\nBROKEN, nothing taken out (the others are done; tell the user, no need to try again):\n${broken.join("\n")}` : "";
  if (!out.length) return { text: broken.length ? `error: nothing could be unpacked${bad}` : `ok: unpacked ${archives.length}, but nothing in them matches ${asked.join(", ")}` };
  return { text: `ok: ${archives.length - broken.length} of ${archives.length} archives unpacked, ${out.length} files are now in ${target.replace(home, "~")}; the archives stay${bad}\n${out.slice(0, 300).map(line).join("\n")}` };
}
