// What has to be on the screen before a test: a phrase like "undo that" or "fix the spelling in this note" acts on what is in front, and that
// must be a file of the test run, never something of the person's own. Boxes the list talks about are made here as well.
import { existsSync, readdirSync, renameSync, statSync } from "node:fs";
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
  await exec("/usr/bin/open", ["-a", app, f], { timeout: 10_000 });
  setSubject({ file: f, app });
};
const picture = (file) => async (dir) => setSubject({ file: join(dir, file), folder: dir });
const SCENES = [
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
export async function setScene(t, dir) {
  const s = sceneOf(t);
  if (!s) return;
  await s.make(dir);
  await new Promise((ok) => setTimeout(ok, 700)); // until the window is up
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
