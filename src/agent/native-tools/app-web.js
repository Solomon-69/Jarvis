// An app fetched from its page on GitHub, on the screen: every step is a click or a key in Safari, Finder and the menu bar, as a person does
// it, one straight after the other. What is on the disk is only looked at, to know when a step is through. A file is put in the bin or
// moved only after Finder shows exactly that one as selected.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { readLine } from "../../fast/slim.js";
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

export async function runAppWeb({ name, owner, replace = false } = {}, ctx = {}) {
  const { rt, agent, signal } = ctx, engine = rt?.engine, x = engine?.x;
  if (!/^[\w][\w.+-]*$/.test(name ?? "") || !/^[\w-]+$/.test(owner ?? "")) return { text: "error: name and owner are needed" };
  const t0 = Date.now(), took = [], mark = (s) => { took.push(`${s} ${((Date.now() - t0) / 1000).toFixed(1)} s`); agent?.status?.("acting"); };
  const steps = async (app, list) => { const r = await engine.plan({ app, steps: list, state: "none" }, { signal, onStep: (s) => agent?.onStep?.(s) }); if (r?.ok === false) fail(r.failed?.error ?? `a step in ${app} did not go through`); };
  const tree = async () => lines(await x.ax("Finder").catch(() => ""));
  const is = (e, file) => words(e).some((w) => w === file || w === `${file}.app`);
  /** An app in the Applications folder: shown there, clicked, and only then the command. */
  const inApplications = async (file, command) => {
    await steps("Finder", [{ menu: "Go > Applications" }]);
    const hit = await until(async () => { const els = await tree(); return els.some((e) => /window/.test(e.role) && e.name === "Applications") && els.find((e) => !/window|menu|button|text/.test(e.role) && is(e, file)); }, 3000, `${file} did not show in Applications`, signal);
    await steps("Finder", [{ click: hit.n }]);
    await until(async () => (await tree()).some((e) => e.states.includes("selected") && is(e, file)), 1500, `${file} is not selected in Finder`, signal);
    await steps("Finder", [command]);
  };
  /** A file by its path: Go to Folder selects it, wherever it is in a long list. The path bar names it when it is out of sight. */
  const goTo = async (path) => {
    const box = (els) => els.find((e) => /^PathTextField$/i.test(e.id)), file = basename(path, ".app");
    await steps("Finder", [{ menu: "Go > Go to Folder…" }]);
    const field = await until(async () => box(await tree()), 1500, "Finder did not show Go to Folder", signal);
    await steps("Finder", [{ type: path, target: field.n, replace: true }, { key: "Return" }]);
    mark("path typed");
    await until(async () => { const els = await tree(); return !box(els) && els.some((e) => (e.states.includes("selected") || e.role === "text") && is(e, file)); }, 2500, `${file} is not selected in Finder`, signal);
  };
  const app = `${name}.app`, there = join(APPS, app), here = join(DOWNLOADS, app);
  try {
    if (existsSync(here)) fail(`${app} is in the Downloads folder already`);
    if (existsSync(there) && !replace) fail(`${name} is installed already`);
    openWeb("Safari", { url: `https://github.com/${owner}/${name}/releases/latest` }).catch(() => {});
    if (existsSync(there)) { // one thing at a time: the old copy goes, then the new one comes
      const quit = await x.op("quit", { app: name, timeout_ms: 2500 }, 5000).catch(() => null); // one that is not open has nothing to quit
      if (quit?.state === "running") fail(`${name} did not close: it may be asking something`);
      mark("closed");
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
    await goTo(here);
    mark("found");
    for (const step of [{ key: "cmd+c" }, { menu: "Go > Applications" }, { key: "cmd+alt+v" }]) await steps("Finder", [step]);
    mark("moved");
    await until(() => existsSync(there) && !existsSync(here), 5000, `${name} did not arrive in Applications`, signal);
    mark("installed");
    const first = watchFirstOpen(`install ${name} from github`, x, { log: (m) => rt.log?.(m), every: EVERY_MS });
    await inApplications(name, { menu: "File > Open" });
    await Promise.race([first, nap(6000)]);
    mark("opened");
    const on = await runMac({ do: "menu_icon", app: name, want: "on" }, ctx);
    if (!/^ok/.test(on.text)) fail(on.text.replace(/^error:\s*/, ""));
    mark("on");
    setSubject({ app: name });
    rt.log?.(`app from the web ${name}: ${took.join(", ")}`);
    return { app: name, text: `ok: ${name} is installed from GitHub. ${on.text.replace(/^ok:\s*/, "")}` };
  } catch (e) { rt.log?.(`app from the web ${name} stopped: ${took.join(", ")}: ${e.message}`); return { text: `error: ${e.message}. Done so far: ${took.join(", ") || "nothing"}` }; }
}
