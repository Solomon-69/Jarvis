// A designed presentation from the words of its slides (src/slides/): made as a file in seconds, then brought into Google Slides or opened in PowerPoint
// or Keynote. The last talk is kept, so that "make the third slide shorter" changes that slide and nothing else.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { platform } from "../../platform/index.js";
import { LOOKS } from "../../slides/looks.js";
import { changed, drawAll, lookFor, ready, sheet, toFile, withPhotos } from "../../slides/talk.js";
import { isOwnFile, rememberWritten } from "../../rules/own-files.js";
import { changeGoogle, intoGoogle } from "../../slides/google.js";
import { whichBrowser } from "../browser.js";
import { exec, openFileArgs, resolveHomePath } from "./sh.js";

export const SLIDES_HELP = `Makes a whole designed presentation with real photos in a few seconds, as a file: the look, places, sizes and photo credits are done for you. You write the content: one idea a slide, the title says the message ("Vesuvius buried a whole town", not "Vesuvius"), short sentences, different kinds one after the other, a photo on most slides, 6 to 12 slides unless they said how many.
Kinds: cover {photo}; grid {title, points: 2 to 6 of {head, text, photo}, so}; photo {title, photo, caption, points: 1 to 4 of {head, text, at}, so}, without points for a photo that stands alone with a few words; photos {title, photos: [{photo, caption}]}; facts {title, rows: [[name, value]], photo}; numbers {title, numbers: 1 to 4 of {n, text}, so}; points {title, points, so}; quote {text, by}; sources {lines}, last, with where the facts are from.
photo: the name of the English Wikipedia article that shows it ("Mount Etna"). so: what the slide means, in one sentence. at: [across, down] from 0 to 1, puts the point's number on the photo; only after you have seen it, with change. section, label: small words at the top.
The answer has a picture of all slides: look whether each photo shows the right thing and nothing is empty, and put it right with change: [{slide: 3, set: {…}}, {slide: 4, remove: true}, {after: 2, add: {…}}, {slide: 5, to: 2}]. for: google when they want Google Slides, else powerpoint or keynote. For Google Slides, first the slides and what has to be put right, then once show: true: it brings them in and checks the end by itself, so there is nothing to click and nothing to check in the page. After that every change goes into the same presentation at once.`;
export const SLIDES_PROPERTIES = {
  title: { type: "string" }, subtitle: { type: "string" }, by: { type: "string", description: "who gives the talk, or for whom" },
  look: { type: "string", enum: Object.keys(LOOKS), description: Object.entries(LOOKS).map(([k, l]) => `${k}: ${l.about}`).join("; ") },
  slides: { type: "array", items: { type: "object" } }, change: { type: "array", items: { type: "object" }, description: "changes to the talk made last" },
  show: { type: "boolean", description: "true: puts the talk made last into Google Slides in the browser, in the right account and with its name, all by itself (about 20 seconds)" },
  for: { type: "string", enum: ["google", "powerpoint", "keynote"] }, folder: { type: "string", description: "Documents when left out" },
};
const APPS = { powerpoint: "com.microsoft.Powerpoint", keynote: "com.apple.Keynote" };
const album = new Map(); // photos of this session: words -> photo
const kept = () => process.env.OPENSKYDIVE_TALK_FILE || join(platform.stateDir(), "talk.json");
const last = () => { try { return JSON.parse(readFileSync(kept(), "utf8")); } catch { return null; } };
const freeName = (dir, title) => { const base = String(title).replace(/[/:\\]/g, "-").replace(/^\.+/, "").trim().slice(0, 80) || "Presentation"; for (let i = 1; ; i++) { const f = join(dir, `${base}${i > 1 ? ` ${i}` : ""}.pptx`); if (!existsSync(f)) return f; } };

/** A picture of all slides, made by the Mac's own preview without a window. */
async function look(pages, style, run) {
  const dir = mkdtempSync(join(tmpdir(), "talk-"));
  try {
    writeFileSync(join(dir, "all.pptx"), sheet(pages, style));
    await run("/usr/bin/qlmanage", ["-t", "-s", "1800", "-o", dir, join(dir, "all.pptx")], { timeout: 15_000 });
    return readFileSync(join(dir, "all.pptx.png"));
  } catch { return null; } finally { rmSync(dir, { recursive: true, force: true }); }
}

const save = (talk) => writeFileSync(kept(), JSON.stringify(talk), { mode: 0o600 });
/** "1 Cover, 2 What they eat, …": so that nobody has to look into the file to know what is where. */
const titles = (slides) => slides.map((s, i) => `${i + 1} ${s.title || (s.kind === "cover" ? "cover" : s.text?.slice(0, 40) || s.kind)}`).join(", ");

/** Into Google Slides: a new presentation the first time, later only the slides that changed. */
async function put(talk, { rt, agent: job, signal, google = { intoGoogle, changeGoogle } }) {
  if (!rt?.engine) return { ok: false, text: "error: the browser cannot be used here" };
  const app = (await whichBrowser("open_app")).app, there = talk.google;
  job?.status?.("acting", "slides");
  try {
    const done = there ? await google.changeGoogle(rt.engine, app, there.url, talk.file, there.marks, talk.marks, { signal }) : await google.intoGoogle(rt.engine, app, talk.file, talk.deck.title, { signal, log: rt.log, empty: talk.empty, made: (url) => save({ ...talk, empty: url }) });
    save({ ...talk, empty: undefined, google: { url: done.url, marks: talk.marks } });
    return { ok: true, text: `It is in Google Slides now, in front in the browser, with the name “${talk.deck.title}”: ${done.url}. All ${talk.marks.length} slides are in: nothing more to check there.` };
  } catch (e) {
    if (e.name === "AbortError" || signal?.aborted) throw e;
    const how = e.login ? "Call login for the browser, then slides with show: true again." : "Look at the page. When nothing of it is there, call slides with show: true once more; else finish it there by hand with File > Import slides > Upload.";
    return { ok: false, text: `error: ${e.message}. The file is ready: ${talk.file}. ${how}` };
  }
}

export async function runSlides(args = {}, deps = {}) {
  const { run = exec, home = homedir(), signal, get } = deps, before = last(), changing = args.change && !args.slides;
  if (args.show && !args.slides && !args.change) return before?.file && existsSync(before.file) ? { text: (await put(before, deps)).text.replace(/^It/, "ok: It") } : { text: "error: there is no finished talk yet: give title and slides first" };
  if (changing && !before) return { text: "error: there is no talk yet: give title and slides" };
  if (!changing && !(Array.isArray(args.slides) && args.slides.length)) return { text: "error: slides are needed: a list of slides, each with its kind" };
  const { title, subtitle, by, look: named, for: target } = { ...(changing && { ...before.deck, for: before.for }), ...Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined)) };
  if (!String(title ?? "").trim()) return { text: "error: title is required" };
  const deck = { title, subtitle, by, look: named }, to = Object.hasOwn(APPS, target) ? target : "google", mine = changing ? before.file : undefined; // a new talk never takes the file of the one before
  const talk = { deck, for: to, ...(changing && before.google && { google: before.google }), ...(changing && before.empty && { empty: before.empty }) };
  const keep = (file) => save({ ...talk, slides, file });
  let slides;
  const style = lookFor(named, { own: to !== "google" }), seen = lookFor(named, { own: true });
  try {
    slides = changing ? changed(before.slides, args.change) : args.slides;
    const { slides: full, missing } = await withPhotos(ready(slides), album, { signal, ...(get && { get }) }), pages = drawAll(style, deck, full);
    const dir = resolveHomePath(args.folder || "~/Documents", { home, searchDesktop: true });
    mkdirSync(dir, { recursive: true });
    const again = mine && existsSync(mine) && isOwnFile(mine) && !args.folder, file = again ? mine : freeName(dir, title); // what they changed in it themselves is theirs
    // Written beside it and swapped: PowerPoint may be reading the file at this moment ("found a problem with content", 27 Dec 2026).
    const half = join(dirname(file), `.${basename(file)}.half`);
    writeFileSync(half, toFile(deck, pages, style));
    renameSync(half, file);
    rememberWritten(file);
    talk.marks = pages.map((p) => p.mark());
    keep(file);
    const online = to === "google" && (args.show || talk.google) ? await put({ ...talk, slides, file }, deps) : null;
    const image = await look(drawAll(seen, deck, full), seen, run);
    let shut = image ? "" : " There is no picture of it this time: open it to look at it.";
    const opening = to !== "google" && !again && !process.env.OPENSKYDIVE_NO_OPEN;
    if (opening) await run("/usr/bin/open", ["-g", ...await openFileArgs(file, { app: APPS[to] })]).then(() => { shut += ` It is open in ${to === "keynote" ? "Keynote" : "PowerPoint"} already: do not open it again.`; }, (e) => { shut += ` It could not be opened: ${e.message}`; });
    const next = again && to !== "google" ? " Its window still shows the slides from before: close it there without saving and open the file again (open_app with app and file)." : online ? `\n${online.text}` : to === "google" ? " It is not in Google Slides yet: when the picture is right, call slides once more with show: true and nothing else." : "";
    return { text: `ok: ${pages.length} slides saved as ${file.replace(home, "~")}: ${titles(full)}.${missing.length ? `\nWithout a photo: ${missing.join("; ")}` : ""}${next}${shut}`, image, file };
  } catch (e) {
    if (e.name === "AbortError" || signal?.aborted) throw e;
    if (!slides) return { text: `error: nothing was changed. ${e.message}` };
    keep(mine);
    return { text: `error: no file yet. ${e.message}\nEverything sent so far is kept, with these numbers: send only change for what is wrong.` };
  }
}
