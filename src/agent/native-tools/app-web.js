// An app fetched from its page on GitHub, on the screen: every step is a click or a key in Safari, Finder and the menu bar, as a person does
// it, one straight after the other. What is on the disk is only looked at, to know when a step is through. A file is put in the bin or
// moved only after Finder shows exactly that one as selected.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { readLine } from "../../fast/slim.js";
import { applescript } from "../../osa/pool.js";
import { appHeard } from "../instant-apps.js";
import { openWeb } from "../weblink.js";
import { watchFirstOpen } from "../first-open.js";
import { setSubject } from "../subject.js";
import { runMac } from "./mac.js";

const APPS = "/Applications", DOWNLOADS = join(homedir(), "Downloads"), EVERY_MS = 40;
const nap = (ms) => new Promise((k) => setTimeout(k, ms));
const fail = (m) => { throw new Error(m); };

async function until(test, ms, what, signal) {
  for (const end = Date.now() + ms; ; ) {
    if (signal?.aborted) throw signal.reason ?? new Error("stopped");
    const r = await test();
    if (r) return r;
    if (Date.now() > end) fail(what);
    await nap(EVERY_MS);
  }
}
const lines = (tree) => String(tree).split("\n").map(readLine).filter(Boolean);
const words = (e) => [e.name, e.value].map((v) => String(v ?? "").trim());

let page = { key: "", at: 0 }; // the release page opened last, perhaps while the person was still speaking
const PAGE_MS = 20_000, keyOf = (owner, name) => `${owner}/${name}`.toLowerCase();
const openedPage = (owner, name) => { const yes = page.key === keyOf(owner, name) && Date.now() - page.at < PAGE_MS; if (yes) page = { key: "", at: 0 }; return yes; };
/** Opens an app's release page in Safari, and nothing more. */
export function openPage(owner, name) {
  page = { key: keyOf(owner, name), at: Date.now() };
  openWeb("Safari", { url: `https://github.com/${owner}/${name}/releases/latest` }).catch(() => { page = { key: "", at: 0 }; });
}
/** Words still being spoken that already name an app and GitHub: its page loads meanwhile. */
export function hearApp(text, owner, find) {
  const name = appHeard(String(text ?? ""), find);
  if (name && owner && page.key !== keyOf(owner, name)) openPage(owner, name);
}

/** The release page has done its work: only that tab of Safari goes, wherever it is, never another one. */
const closePage = (owner, name) => applescript(`tell application "Safari"
repeat with w in windows
repeat with i from (count of tabs of w) to 1 by -1
if URL of tab i of w starts with "https://github.com/${owner}/${name}/releases" then close tab i of w
end repeat
end repeat
end tell`, { timeout: 4000 }).catch(() => {});
/** The old copy, back from the bin: a reinstall that stops halfway must not cost the person their app. */
const bringBack = (app) => applescript(`tell application "Finder" to move item ${JSON.stringify(app)} of trash to (path to applications folder)`, { timeout: 5000 });

export async function runAppWeb({ name, owner, replace = false } = {}, ctx = {}) {
  const { rt, agent, signal } = ctx, engine = rt?.engine, x = engine?.x;
  if (!/^[\w][\w.+-]*$/.test(name ?? "") || !/^[\w-]+$/.test(owner ?? "")) return { text: "error: name and owner are needed" };
  const t0 = Date.now(), took = [], mark = (s) => { took.push(`${s} ${((Date.now() - t0) / 1000).toFixed(1)} s`); agent?.status?.("acting"); };
  const steps = async (app, list) => { const r = await engine.plan({ app, steps: list, state: "none" }, { signal, onStep: (s) => agent?.onStep?.(s) }); if (r?.ok === false) fail(r.failed?.error ?? `a step in ${app} did not go through`); };
  const tree = async () => lines(await x.ax("Finder").catch(() => ""));
  const is = (e, file) => words(e).some((w) => w === file || w === `${file}.app`);
  /** A file by typing its name, as in any Finder window; only when Finder then shows exactly that one as selected (its path bar names what
   * is out of sight). A name that cannot be typed so, or another file that begins the same way: by its path. */
  const pick = async (path, folder) => {
    const file = basename(path, ".app"), keys = [...file.toLowerCase()];
    try {
      if (!/^[a-z\d]{2,12}$/.test(keys.join(""))) fail("a name that cannot be typed so");
      await steps("Finder", [{ menu: `Go > ${folder}` }]);
      await until(async () => (await tree()).some((e) => /window/.test(e.role) && e.name === folder), 1500, `Finder did not show ${folder}`, signal);
      await steps("Finder", keys.slice(0, 4).map((key) => ({ key }))); // Finder needs no more, and what it chose is checked
      await until(() => chosen(path), 500, `${file} is not selected in Finder`, signal);
    } catch (e) { if (signal?.aborted) throw e; await goTo(path); }
  };
  /** Is this very file the one selected? Its row, or the last words of the path bar. */
  const chosen = async (path) => {
    const file = basename(path, ".app"), els = await tree();
    return els.some((e) => e.states.includes("selected") && is(e, file)) || is(els.filter((e) => e.role === "text" && words(e).some(Boolean)).at(-1) ?? {}, file);
  };
  const inApplications = async (file, command) => { await pick(join(APPS, `${file}.app`), "Applications"); await steps("Finder", [command]); };
  /** A file by its path: Go to Folder selects it, wherever it is in a long list. The path bar names it when it is out of sight. */
  const goTo = async (path) => {
    const box = (els) => els.find((e) => /^PathTextField$/i.test(e.id)), file = basename(path, ".app");
    await steps("Finder", [{ menu: "Go > Go to Folder…" }]);
    const field = await until(async () => box(await tree()), 1500, "Finder did not show Go to Folder", signal);
    mark("path box");
    await steps("Finder", [{ type: path, target: field.n, replace: true }, { key: "Return" }]);
    mark("path typed");
    await until(async () => !box(await tree()) && chosen(path), 2500, `${file} is not selected in Finder`, signal);
  };
  let binned = false;
  const app = `${name}.app`, there = join(APPS, app), here = join(DOWNLOADS, app);
  try {
    if (existsSync(here)) fail(`${app} is in the Downloads folder already`);
    if (existsSync(there) && !replace) fail(`${name} is installed already`);
    if (!openedPage(owner, name)) openPage(owner, name);
    if (existsSync(there)) { // one thing at a time: the old copy goes, then the new one comes
      const quit = await x.op("quit", { app: name, timeout_ms: 6000 }, 8000).catch(() => null); // one that is not open has nothing to quit
      if (quit?.state === "running") fail(`${name} did not close: it may be asking something`);
      mark("closed");
      binned = true;
      await inApplications(name, { menu: "File > Move to Trash" });
      await until(() => !existsSync(there), 3000, `${name} did not go to the bin`, signal);
      mark("deleted");
    }
    const isLink = (e) => /link/.test(e.role) && words(e).some((w) => w.startsWith(`${name}-mac.zip`));
    const link = await until(async () => lines(await x.ax("Safari").catch(() => "")).find(isLink), 8000, `the page has no ${name}-mac.zip`, signal);
    await steps("Safari", [{ click: link.n }]);
    mark("download pressed");
    await until(() => existsSync(join(here, "Contents", "Info.plist")), 20_000, `the download of ${name} did not arrive`, signal);
    mark("downloaded");
    await pick(here, "Downloads");
    mark("found");
    await steps("Finder", [{ key: "cmd+c" }, { menu: "Go > Applications" }, { key: "cmd+alt+v" }]);
    mark("moved");
    await until(() => existsSync(there) && !existsSync(here), 5000, `${name} did not arrive in Applications`, signal);
    mark("installed");
    // macOS may ask whether the app may open (first-open.js answers it) or not: the menu bar says when the app is really there.
    watchFirstOpen(`install ${name} from github`, x, { log: (m) => rt.log?.(m), every: EVERY_MS });
    await inApplications(name, { menu: "File > Open" });
    mark("open pressed");
    const on = await runMac({ do: "menu_icon", app: name, want: "on" }, ctx);
    if (!/^ok/.test(on.text)) fail(on.text.replace(/^error:\s*/, ""));
    mark("on");
    setSubject({ app: name });
    closePage(owner, name); // not waited for
    rt.log?.(`app from the web ${name}: ${took.join(", ")}`);
    return { app: name, text: `ok: ${name} is installed from GitHub. ${on.text.replace(/^ok:\s*/, "")}` };
  } catch (e) {
    rt.log?.(`app from the web ${name} stopped: ${took.join(", ")}: ${e.message}`);
    closePage(owner, name);
    const back = binned && !existsSync(there) ? await bringBack(app).then(() => existsSync(there), () => false) : null;
    const old = back === null ? "" : back ? ` The old copy of ${name} is back in Applications.` : ` ${name} is not installed now; its old copy is in the bin.`;
    return { text: `error: ${e.message}.${old} Done so far: ${took.join(", ") || "nothing"}` };
  }
}
