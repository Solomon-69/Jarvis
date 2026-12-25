// New files out of old ones, in one call and without an app: a zip of files or a folder, and a picture turned, resized or saved in another
// format. Inside the home folder only; what is there already is never replaced, and the original is never changed.
import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { resolveHomePath } from "./sh.js";

const short = (p, home) => p.replace(home, "~");
const wild = (p) => new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i");
/** `to` as a full path: a name alone goes beside the original. */
const place = (to, beside, home) => resolveHomePath(/[/\\]/.test(to) ? to : join(beside, to), { home });

/** {path: folder or file, names?: some files of the folder, to?: the zip}. */
export async function zip({ path, names, to }, { run, home }) {
  if (!path) return { text: "error: zip needs path: a folder, a file, or the folder the names are in" };
  const src = resolveHomePath(path, { home, searchDesktop: true });
  if (!existsSync(src)) return { text: `error: not found: ${path}` };
  const list = Array.isArray(names) && names.length ? names : null;
  const from = list ? src : dirname(src), what = list ? readdirSync(src).filter((n) => !n.startsWith(".") && list.some((p) => wild(basename(String(p))).test(n))) : [basename(src)];
  if (!what.length) return { text: `error: nothing in ${short(src, home)} matches ${list.join(", ")}` };
  const name = to ? (/\.zip$/i.test(to) ? to : `${to}.zip`) : `${statSync(src).isDirectory() ? basename(src) : basename(src, extname(src))}.zip`;
  const out = place(name, list ? src : from, home);
  if (existsSync(out)) return { text: `error: ${short(out, home)} is already there: use another name` };
  await run("/usr/bin/bsdtar", ["--no-mac-metadata", "--exclude", ".DS_Store", "-a", "-cf", out, "-C", from, ...what.map((n) => `./${n}`)], { timeout: 120_000 });
  return { text: `ok: made ${short(out, home)} with ${what.join(", ")}` };
}

const TURN = { right: 90, left: 270, around: 180 }, FORMAT = { jpg: "jpeg", jpeg: "jpeg", png: "png", heic: "heic", tiff: "tiff", tif: "tiff", gif: "gif", bmp: "bmp", pdf: "pdf" };
/** {path, turn?: right | left | around, width?, to?: "turned.jpg"}; the ending of `to` says the format. */
export async function picture({ path, turn, width, to }, { run, home }) {
  const src = path ? resolveHomePath(path, { home, searchDesktop: true }) : "";
  if (!src || !existsSync(src) || statSync(src).isDirectory()) return { text: `error: picture not found: ${path ?? "path is required"}` };
  const angle = TURN[turn] ?? Number(turn ?? 0);
  if (!Number.isFinite(angle)) return { text: "error: turn is right, left or around" };
  const ext = extname(src), name = to ? (extname(to) ? to : `${to}${ext}`) : `${basename(src, ext)}-${angle ? "turned" : width ? `${width}` : "copy"}${ext}`;
  const format = FORMAT[extname(name).slice(1).toLowerCase()];
  if (!format) return { text: `error: ${extname(name)} is not a picture format this makes (${Object.keys(FORMAT).join(", ")})` };
  const out = place(name, dirname(src), home);
  if (existsSync(out)) return { text: `error: ${short(out, home)} is already there: use another name` };
  await run("/usr/bin/sips", [...(angle ? ["-r", String(angle)] : []), ...(width > 0 ? ["--resampleWidth", String(Math.round(width))] : []), "-s", "format", format, src, "--out", out], { timeout: 60_000 });
  if (!existsSync(out)) return { text: "error: the picture could not be made" };
  return { text: `ok: made ${short(out, home)}${angle ? `, turned ${angle} degrees to the right` : ""}; the original is as it was` };
}
