// What has to be on the screen before a test: a phrase like "undo that" or "fix the spelling in this note" acts on what is in front, and that
// must be a file of the test run, never something of the person's own. Boxes the list talks about are made here as well.
import { openTarget } from "../platform/newest.js";
import { existsSync, writeFileSync, readdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
import { exec } from "../agent/native-tools/sh.js";
import { applescript } from "../osa/pool.js";
import { setSubject } from "../agent/subject.js";

const POINTS = /\b(?:this|it|that|these|here|all|undo|type|replace|find the word|page|line)\b/i;
const box = (text, buttons, title) => () => {
  const script = `display dialog ${JSON.stringify(text)} with title ${JSON.stringify(title)} buttons {${buttons.map((b) => JSON.stringify(b)).join(", ")}} giving up after 70`;
  applescript(script, { timeout: 75_000 }).catch(() => {}); // not waited for: it ends when a button is pressed
};
const show = (file, app) => async (dir) => {
  const f = join(dir, file);
  if (!existsSync(f)) throw new Error(`${file} is not there`);
  await exec("/usr/bin/open", [...openTarget(app), f], { timeout: 10_000 });
  setSubject({ file: f, app });
};
/** A page of our own in Safari, written into the test folder: a cookie banner, words to bookmark, a video. */
const PAGE = (body) => `<!doctype html><meta charset="utf-8"><title>Jarvis Test page</title><style>body{font:18px system-ui;margin:40px;max-width:720px}#c{position:fixed;left:0;right:0;bottom:0;padding:24px;background:#222;color:#fff}</style>${body}`;
const BANNER = PAGE('<h1>Herons</h1><p>A page to test with.</p><div id="c" role="dialog" aria-label="Cookies">We use cookies. <button onclick="c.remove()">Accept all</button> <button onclick="c.remove()">Reject all</button></div>');
const FILM = PAGE('<h1>Herons in flight</h1><video controls width="640" src="Jarvis%20Test%20clip.mov"></video><script>const v=document.querySelector("video");v.muted=true;v.loop=true;v.play()</script>');
const page = (file, html) => async (dir) => { writeFileSync(join(dir, file), html); await show(file, "Safari")(dir); };
const picture = (file) => async (dir) => setSubject({ file: join(dir, file), folder: dir });
const SCENES = [
  { say: /\bnext safari window\b/i, make: async (dir, say) => { await say("Open a new Safari window"); } },
  { say: /^do (?:that|it) again\b/i, make: async (_dir, say) => { const ask = "What is 17 times 23?", r = await say(ask); return { before: { say: ask, text: String(r?.text ?? "") } }; } },
  { say: /\bmy desktop\b/i, make: show("test.txt", "TextEdit") }, // windows have to be there to move away
  { cat: /web/i, say: /\bbanner\b|\bcookies?\b/i, make: page("Jarvis Test banner.html", BANNER) },
  { cat: /web/i, say: /\bbookmark\b/i, make: page("Jarvis Test page.html", PAGE("<h1>Herons</h1><p>A page to test with.</p>")) },
  { cat: /web/i, say: /\bskip \d+ seconds\b/i, make: page("Jarvis Test film.html", FILM) },
  { say: /\beject\b/i, make: (dir) => exec("/usr/bin/hdiutil", ["attach", "-quiet", "-noverify", join(dir, "Jarvis Test disk.dmg")], { timeout: 30_000 }) },
  { cat: /pop-?up|dialog/i, say: /\bintro\b/i, make: box("Welcome to the Jarvis test. Here is what is new.", ["Continue", "Skip"], "Jarvis Test welcome") },
  { cat: /pop-?up|dialog/i, say: /^not now$/i, make: box("Do you like the Jarvis test? Rate it.", ["Rate", "Not Now"], "Jarvis Test rating") },
  { cat: /pop-?up|dialog/i, say: /\bmiddle button\b/i, make: box("Jarvis test: three buttons.", ["Left", "Middle", "Right"], "Jarvis Test buttons") },
  { cat: /pop-?up|dialog/i, say: /\bthat notification\b/i, make: () => applescript('display notification "Close me" with title "Jarvis Test"', { timeout: 5000 }) },
  { cat: /preview|pdf/i, say: /\b(?:photo|picture)\b|background/i, make: picture("Jarvis Test animal.png") },
  { cat: /preview|pdf/i, say: /\b(?:image)\b/i, make: picture("Jarvis Test words.png") },
  { cat: /preview|pdf/i, say: /\bcrop\b/i, make: show("Jarvis Test animal.png", "Preview") },
  { cat: /preview|pdf/i, make: show("Jarvis Test one.pdf", "Preview") },
  { cat: /typing|clipboard/i, points: true, make: show("test.txt", "TextEdit") },
  { cat: /windows/i, say: /\bthis\b/i, make: show("test.txt", "TextEdit") },
  { cat: /^\d+\. apps/i, say: /\bthis\b/i, make: show("test.txt", "TextEdit") },
];

export const sceneOf = (t) => SCENES.find((s) => (!s.cat || s.cat.test(t.cat)) && (!s.say || s.say.test(t.say)) && (!s.points || POINTS.test(t.say))) ?? null;

/** Sets the scene for a test. Throws when it cannot: the test is then not run, rather than run on something else. */
export async function setScene(t, dir, say = async () => {}) {
  const s = sceneOf(t);
  if (!s) return;
  const made = await s.make(dir, say);
  await new Promise((ok) => setTimeout(ok, 700)); // until the window is up
  return made;
}

// A test that leaves something changed is followed by the words that change it back.
const BACK = [[/\bfull screen\b/i, "Leave full screen"]];
const SOUND = /\bvolume\b|\bmute\b|\bsound\b|\blouder\b|\bquieter\b/i;
/** Apps whose windows a test may leave open, and the names of the files it shows in them. */
const CLOSES = new Set(["Finder", "Preview", "QuickTime Player", "TextEdit", "Safari"]), OURS = /\bJarvis Test\b|^test\.txt\b/i;
const idOf = (w) => `${w.app}|${w.title}|${w.id ?? ""}`;
const windows = async (op) => { try { return (await op("windows", { app: "Finder" }))?.windows ?? []; } catch { return []; } };
const hides = (run) => run("/usr/bin/defaults", ["read", "com.apple.dock", "autohide"]).then((v) => /^\s*(?:1|true)/i.test(v), () => false);
let left = [];
/** Closes the windows of test files that earlier tests opened, and nothing else. In Safari only the tab goes. */
export async function closeLeft({ script = applescript, op = async () => null } = {}) {
  for (const { app, title } of left.splice(0)) {
    if (app !== "Safari") { try { await op("closewindows", { app, title }); } catch { /* it stays */ } continue; }
    await script(`tell application "Safari"\nrepeat with w in windows\nclose (every tab of w whose name is ${JSON.stringify(title)})\nend repeat\nend tell`, { timeout: 4000 }).catch(() => {});
  }
}
/** What a test may leave changed, noted before it runs: the returned function puts it back. `say` runs a phrase. */
export async function putBackLater(t, say, { script = applescript, op = async () => null, run = (c, a) => exec(c, a, { timeout: 3000 }) } = {}) {
  const light = /\bbrightness\b/i.test(t.say) ? (await op("brightness", { step: 0 }).catch(() => null))?.now ?? null : null;
  const dock = /\bdock\b/i.test(t.say) ? await hides(run) : null;
  const before = new Set((await windows(op)).map(idOf));
  const words = BACK.find(([re]) => re.test(t.say))?.[1];
  const was = SOUND.test(t.say) ? /(\d+)\|(true|false)/.exec(await script('set v to get volume settings\nreturn (output volume of v as text) & "|" & (output muted of v as text)', { timeout: 4000 }).catch(() => "")) : null;
  return async () => {
    if (was) await script(`set volume output volume ${was[1]} output muted ${was[2]}`, { timeout: 4000 }).catch(() => {});
    if (light !== null) { const now = (await op("brightness", { step: 0 })).now; await op("brightness", { step: light - now }); }
    if (words) await say(words);
    if (dock !== null && dock !== (await hides(run))) await op("systemkey", { code: 2, mods: ["cmd", "alt"] }).catch(() => {}); // the Dock's own shortcut
    // The next test may need what this one left in front, so only what an earlier test left goes now.
    await closeLeft({ script, op });
    left = (await windows(op)).filter((w) => !before.has(idOf(w)) && CLOSES.has(w.app) && OURS.test(w.title));
  };
}

/** "Sort the folder by file type" sorts the list and the results too: what was in the folder before comes back to its place. */
export function putInPlace(dir, names) {
  const dirs = readdirSync(dir).filter((n) => !n.startsWith(".") && statSync(join(dir, n)).isDirectory());
  for (const n of names) {
    if (existsSync(join(dir, n))) continue;
    const at = dirs.find((d) => existsSync(join(dir, d, n)));
    if (at) renameSync(join(dir, at, n), join(dir, n));
  }
}
