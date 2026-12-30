// close_all and hide_all: every app is asked to quit at the same moment, and what each one asks is answered as it appears. Saving comes first:
// a new document gets a clear name in Documents. Nothing is thrown away and nothing is forced to end: an app that would lose something stays
// open, and the answer says which one and why. Finder stays, and so does Jarvis unless the person asked it to close as well.
import { exec, jxa } from "./sh.js";
import { watchesMac } from "../keeps-open.js";
import { existsSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const OWN = "com.solomon.macpilot", FINDER = "com.apple.finder";
const LOOK_MS = 120, MOST_MS = 20_000, STUCK_MS = 4000, PRESSES = 12, DOCS = 40;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const LIST = `ObjC.import("AppKit"); JSON.stringify(ObjC.unwrap($.NSWorkspace.sharedWorkspace.runningApplications).filter((a) => a.activationPolicy == 0).map((a) => ({ name: ObjC.unwrap(a.localizedName), id: ObjC.unwrap(a.bundleIdentifier) || "", front: !!a.active })))`;

const SAVE = /^(?:save(?: and (?:quit|close))?|save all|save changes|keep changes|keep|enregistrer(?: et (?:quitter|fermer))?|tout enregistrer|guardar(?: y (?:salir|cerrar))?|sichern)(?:…|\.\.\.)?$/i;
const REVIEW = /^(?:review(?: changes)?|v[ée]rifier(?: les modifications)?|revisar(?: cambios)?)(?:…|\.\.\.)?$/i;
const GOES = /^(?:quit(?: anyway| now)?|close(?: all)?(?: \d+)?(?: tabs?| windows?)?|leave(?: page)?|exit|ok|quitter|fermer|salir|cerrar)$/i;
const LATER = /^(?:not now|never(?: for this (?:website|site))?|no thanks?|don['’]t save)$/i;
const CANCEL = /^(?:cancel|annuler|cancelar|not now|later|close|done)$/i;
/** What would be lost, or cut off, by going on. */
const LOSES = /\b(?:sessions?|not (?:be |been )?sent|unsent|terminat\w*|killed|unsaved|lose|lost|not (?:been )?saved|discard|downloads?|downloading|uploads?|uploading|exports?|exporting|render(?:ing)?|recording|in progress|still (?:working|running)|will (?:stop|be (?:stopped|interrupted|cancel+ed)))\b|perd|en cours|perder|en curso/i;

/** What to do with one box of an app that is closing: { press }, { cancel }, { save: true } or { stay: why }. */
export function answerFor(box) {
  const buttons = box.buttons ?? [], find = (re) => buttons.find((b) => re.test(b.trim())), words = `${box.title ?? ""} ${box.text ?? ""}`.trim();
  if (box.password) return { stay: "it asks for the password" };
  if (/\b(?:password|passkey|credit card|log ?in details)\b/i.test(words)) return find(LATER) ? { press: find(LATER) } : { stay: "it asks about a password" };
  const saves = find(SAVE);
  if (saves) return { press: saves };
  if (find(REVIEW)) return { press: find(REVIEW) };
  if (LOSES.test(words)) return { stay: words.slice(0, 90) };
  if (find(GOES)) return { press: find(GOES) };
  return find(CANCEL) ? { cancel: find(CANCEL) } : null;
}

const stamp = (d = new Date()) => `${d.getDate()} ${d.toLocaleString("en-GB", { month: "short" })} ${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`;
/** "TextEdit document 26 Dec 17.42", and a number when there is one of that name. */
export function clearName(app, dir, now = new Date(), there = existsSync, endings = ["", ".rtf", ".txt", ".pages", ".numbers", ".key", ".docx", ".xlsx", ".png", ".rtfd"]) {
  const base = `${app} document ${stamp(now)}`;
  for (let i = 1; ; i++) { const n = i === 1 ? base : `${base} (${i})`; if (!endings.some((e) => there(join(dir, n + e)))) return n; }
}

/** Where macOS puts a new document of an app: the folders its save panel may have shown. */
const placesOf = (app) => ["Documents", `Library/Mobile Documents/${app.id.replaceAll(".", "~")}/Documents`, "Library/Mobile Documents/com~apple~CloudDocs", "", "Desktop", "Downloads"].map((p) => join(homedir(), p));
/** Brings the saved document to Documents, once it is on the disk. Returns its name, and its folder when it could not be found or moved. */
export async function toDocuments(app, file, place, { dir = join(homedir(), "Documents"), places = placesOf(app), wait = pause } = {}) {
  for (let i = 0; i < 25; i++) {
    const at = places.map((p) => join(p, file)).find((p) => existsSync(p));
    if (at === join(dir, file)) return { file };
    if (at) { try { renameSync(at, join(dir, file)); return { file }; } catch { return { file, place }; } }
    await wait(80);
  }
  return { file, place };
}

/** Closes one app; resolves null once it is gone, else why it stays open. */
export async function closeOne(x, app, { savePanel = async () => false, now = Date.now, wait = pause, most = MOST_MS } = {}) {
  const running = async () => { try { return (await x.op("pid", { app: app.id || app.name }, 2000)).pid > 0; } catch { return true; } };
  const ask = () => x.quit(app.id || app.name, 500).catch((e) => ({ state: "refused", why: e.message }));
  const from = now(), seen = new Map();
  let state = await ask(), asked = now(), moved = now(), presses = 0, docs = 0;
  while (now() - from < most + docs * 1500) {
    if (state.state === "quit" || state.state === "not-running" || !(await running())) return null;
    if (state.state === "refused") { // an app that is still starting says no to it; a moment later it does as asked
      if (/part of macOS/.test(state.why) || now() - moved > STUCK_MS) return state.why;
      await wait(LOOK_MS * 2); state = await ask(); asked = now(); continue;
    }
    // A panel that wants a name for a new document gets a clear one, in Documents. It is found in a moment; other boxes take longer to read.
    if (await savePanel(app).catch(() => false)) { moved = now(); asked = now(); if (++docs > DOCS) return "it has too many new documents"; continue; }
    const boxes = (await x.popups(app.id || app.name)).filter((p) => p.kind !== "banner" && (!p.app || p.app.toLowerCase() === String(app.id).toLowerCase()));
    const box = boxes.at(-1), what = box && answerFor(box);
    if (what?.stay) return what.stay;
    const times = box ? seen.get(box.id) ?? 0 : 0;
    if (box && what && times < 2 && presses < PRESSES) {
      seen.set(box.id, times + 1); presses++; moved = now();
      await x.popupPress(box.app, box, what.press ?? what.cancel).catch(() => null);
      if (what.cancel) { state = await ask(); asked = now(); }
      continue;
    }
    if (now() - moved > STUCK_MS) return box ? `it asks: ${`${box.title ?? ""} ${box.text ?? ""}`.trim().slice(0, 90) || box.buttons?.join(", ")}` : state.state === "hangs" ? "it is frozen and answers nothing" : "it does not answer";
    if (!box && now() - asked > 1500) { state = await ask(); asked = now(); } else await wait(LOOK_MS);
  }
  return "it takes too long";
}

const list = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
const same = (app, names) => names.some((n) => [app.name, app.id].some((v) => String(v).toLowerCase() === String(n).toLowerCase()));

/** The apps named in "close TextEdit and Safari", as far as they run. */
async function named(x, names, all) {
  const out = await Promise.all(names.map(async (n) => all.find((a) => same(a, [n])) ?? ((await x.op("pid", { app: n }, 2000).catch(() => ({}))).pid > 0 ? { name: n, id: n } : null)));
  return out.filter(Boolean);
}

/** `only`: these apps and no others, with the same care for what is not saved. */
export async function closeAll({ keep = [], only = null, front = false, self = false } = {}, { run = exec, rt, find = LIST } = {}) {
  const x = rt?.executor;
  if (typeof x?.quit !== "function") return { text: "error: Jarvis's helper is not running" };
  const look = async () => JSON.parse(await jxa(find, 5000, run)).filter((a) => a.id !== OWN && a.id !== FINDER), all = await look();
  const theirs = only ? await named(x, only, all) : all.filter((a) => !same(a, keep) && !(front && a.front) && !watchesMac(a)), dir = join(homedir(), "Documents"), files = [], names = new Set();
  const savePanel = async (app) => { // false: the box is no save panel, and its button is simply pressed
    const name = clearName(app.name, dir, new Date(), (p) => existsSync(p) || names.has(p)); // two at the same moment get two names
    names.add(join(dir, name));
    const r = await x.op("save_sheet", { app: app.id || app.name, name }, 6000);
    if (r.saved) files.push({ app, file: r.name, place: r.place });
    return r.sheet && r.saved;
  };
  const close = async (apps) => (await Promise.all(apps.map(async (app) => ({ app, why: await closeOne(x, app, { savePanel }).catch((e) => e.message) })))).filter((r) => r.why);
  let left = await close(theirs);
  // Looked at once more: an app that was still starting can be there after all.
  const still = (await look()).filter((a) => !left.some((l) => l.app.id === a.id) && theirs.some((t) => t.id === a.id));
  if (still.length) { rt.log?.(`close all: there again: ${still.map((a) => a.name).join(", ")}`); left = [...left, ...await close(still)]; }
  const saved = await Promise.all(files.map((f) => toDocuments(f.app, f.file, f.place))), here = saved.filter((f) => !f.place).map((f) => f.file), there = saved.filter((f) => f.place);
  const kept = all.filter((a) => !theirs.includes(a)).map((a) => a.name);
  const also = (here.length ? ` Saved in Documents: ${list(here)}.` : "") + there.map((f) => ` ${f.file} is saved in ${f.place}.`).join("");
  for (const l of left) rt.log?.(`close all: ${l.app.name} stays: ${l.why}`);
  if (self) rt.leave?.();
  if (only && !left.length) return { text: `ok: ${only.length > theirs.length && !theirs.length ? `${list(only)} ${only.length > 1 ? "were" : "was"} not open.` : `${list(theirs.map((a) => a.name))} ${theirs.length > 1 ? "are" : "is"} closed.`}${also}` };
  if (!left.length) return { text: `ok: ${theirs.length ? (kept.length ? `Everything is closed but ${list(kept)}.` : "Everything is closed.") : "Nothing else was open."}${also}` };
  return { text: `${left.length < theirs.length ? "ok" : "error"}: ${left.length < theirs.length ? `${only ? list(theirs.filter((t) => !left.some((l) => l.app === t)).map((a) => a.name)) + " closed. " : "The rest is closed. "}` : ""}${left.map((l) => `${l.app.name} is still open: ${l.why.replace(/[.\s]+$/, "")}.`).join(" ")}${also}` };
}

/** Hides every app but those to keep; the first of them comes to the front. */
export async function hideAll({ keep = [], front = false } = {}, { run = exec } = {}) {
  const names = JSON.stringify(keep.map((k) => k.toLowerCase()));
  const r = JSON.parse(await jxa(`ObjC.import("AppKit"); const keep = ${names}, n = (a) => (ObjC.unwrap(a.localizedName) || "").toLowerCase(), i = (a) => (ObjC.unwrap(a.bundleIdentifier) || "").toLowerCase();
    const all = ObjC.unwrap($.NSWorkspace.sharedWorkspace.runningApplications).filter((a) => a.activationPolicy == 0 && i(a) !== "${OWN}"), front = ObjC.unwrap($.NSWorkspace.sharedWorkspace.frontmostApplication.bundleIdentifier);
    const kept = all.filter((a) => keep.some((k) => k === n(a) || k === i(a)) || (${!!front} && (ObjC.unwrap(a.bundleIdentifier) || "") === front));
    if (kept.length && !kept.some((a) => a.active)) { kept[0].unhide; kept[0].activateWithOptions(3); }
    const gone = all.filter((a) => !kept.includes(a)); gone.forEach((a) => a.hide); JSON.stringify({ gone: gone.length, kept: kept.map((a) => ObjC.unwrap(a.localizedName)) })`, 5000, run));
  return { text: `ok: ${r.kept.length ? `Only ${list(r.kept)} ${r.kept.length > 1 ? "are" : "is"} on the screen.` : "Everything is hidden."}` };
}
