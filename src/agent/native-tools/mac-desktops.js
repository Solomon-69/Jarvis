// Desktops, Mission Control, the menus of the Dock, and things that only show for a moment (the emoji picker, the screen saver). Each looks at
// the screen itself afterwards (native/Sources/OSDNative/Spaces.swift) and says what is there; without that it is not called done.
import { execFile } from "node:child_process";
import { frontApp } from "../../executor/pen.js";
import { helper } from "./mac.js";

const EVERY_MS = 40, SHOWS_MS = 2500;
const ok = (text) => ({ text: `ok: ${text}` });
const many = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const owners = async (rt) => (await helper(rt)("owners", {})).windows ?? [];

/** Does `act`, then waits for a window that was not on the screen before and belongs to an app `whose` matches. */
export async function appears(rt, whose, act, ms = SHOWS_MS) {
  const before = new Set(await owners(rt));
  await act();
  for (let left = ms; left > 0; left -= EVERY_MS) {
    const come = (await owners(rt)).find((w) => !before.has(w) && whose.test(w));
    if (come) return come.replace(/#\d+$/, "");
    await new Promise((done) => setTimeout(done, EVERY_MS));
  }
  return null;
}

const APPS_VIEW = /^(?:Apps|Launchpad|Spotlight|Siri)#/;

/** Closes what covers the screen: the view with all apps (Escape, then looked at again), else Mission Control. */
async function closeView(rt) {
  const open = async () => (await owners(rt)).some((w) => APPS_VIEW.test(w));
  if (!(await open())) { await helper(rt)("spaces", { do: "hide" }); return ok("Mission Control is closed."); }
  await helper(rt)("systemkey", { code: 53, mods: [] });
  for (let left = SHOWS_MS; left > 0; left -= EVERY_MS) {
    if (!(await open())) return ok("The view with all apps is closed.");
    await new Promise((done) => setTimeout(done, EVERY_MS));
  }
  return { text: "error: the view with all apps is still on the screen" };
}

/** A menu of the app in front (or the Apple menu) opened to be seen, else the menu of an icon at the right of the menu bar. */
async function openMenu(name, rt) {
  const app = (await frontApp())?.bundle;
  try {
    const r = await helper(rt)("menu", { app, path: [name] });
    if (r.opened) return ok(`The ${r.chose} menu is open: ${r.items.slice(0, 12).join(", ")}.`);
  } catch (e) { if (!/not-found|no single/.test(e.message)) throw e; }
  const icon = await helper(rt)("menubar", { name, keep: true });
  return ok(`${icon.app}'s menu is open: ${icon.items.slice(0, 12).join(", ")}.`);
}

export async function views({ view = "all", name }, { rt }) {
  if (view === "close") return closeView(rt);
  if (view === "menu") { await helper(rt)("systemkey", { code: 53, mods: [] }); return ok("The menu is closed."); }
  if (view === "open_menu") return openMenu(name, rt);
  if (view === "all") {
    const r = await helper(rt)("spaces", { do: "show" });
    return ok(`Mission Control is open: ${many(r.windows, "window")} and ${many(r.desktops, "desktop")} on the screen.`);
  }
  if (view === "apps") {
    // macOS 27 draws it as Siri's window; opening it a second time would close it.
    const whose = APPS_VIEW;
    if ((await owners(rt)).some((w) => whose.test(w))) return ok("The view with all apps is on the screen.");
    const by = await appears(rt, whose, () => new Promise((done, fail) => execFile("/usr/bin/open", ["-a", "Apps"], (e) => (e ? fail(e) : done()))));
    return by ? ok("The view with all apps is on the screen.") : { text: "error: the view with all apps did not show" };
  }
  // The program "Mission Control" takes "1" and "2" for these no longer (macOS 27): the helper asks the Dock and looks at the screen.
  if (view === "windows_back") return ok((await helper(rt)("spaces", { do: "desktop_off" })).was ? "Your windows are back." : "Your windows are on the screen.");
  await helper(rt)("spaces", { do: view === "desktop" ? "desktop" : "app_windows" });
  return ok(view === "desktop" ? "The desktop shows." : "All windows of this app show.");
}

export async function desktop({ to = "next" }, { rt }) {
  const r = await helper(rt)("spaces", { do: to === "new" ? "add" : to });
  if (to === "remove") return ok(`The last desktop is gone: ${many(r.desktops, "desktop")} left. Its windows moved to another one.`);
  return ok(to === "new" ? `A new desktop is there: ${many(r.desktops, "desktop")} now.` : `Desktop ${r.desktop} of ${r.desktops} is on the screen.`);
}

export async function dockMenu({ app }, { rt }) {
  const { items } = await helper(rt)("dockmenu", { name: app });
  return ok(`The Dock menu of ${app} is open: ${items.join(", ")}.`);
}

export async function emoji(_args, { rt }) {
  const by = await appears(rt, /character|emoji/i, () => helper(rt)("systemkey", { code: 49, mods: ["ctrl", "cmd"] }));
  return by ? ok(`The emoji picker is open (${by} is on the screen).`) : { text: "error: the emoji picker did not show" };
}

/** Do Not Disturb (the Focus used last), in Control Center: on, off, or on and off again. */
export async function focus({ state = "on" }, { rt }) {
  const to = (want) => helper(rt)("control", { part: "controlcenter-focus-modes", want });
  if (state !== "cycle") { const r = await to(state === "on"); return ok(`Do Not Disturb is ${r.on ? "on" : "off"} now, as Control Center shows (it was ${r.was ? "on" : "off"}).`); }
  const first = await to(true), then = await to(false);
  return ok(`Do Not Disturb went ${first.on ? "on" : "off"} and is ${then.on ? "on" : "off"} again, as Control Center showed.`);
}
