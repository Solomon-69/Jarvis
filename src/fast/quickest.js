// Which way first for a whole job: the app's own script, or menus and typing (by-hand.js). A script does a note in 0.1 s where the menus take
// two to three seconds, so it goes first wherever the person has already let Jarvis control that app. Where they have not, nobody is asked:
// the hand does it. When one way fails the other is tried at once, unless something may already be written: twice would make two.
import { mayNow } from "../agent/native-tools/may-script.js";
import { byHand } from "./by-hand.js";

const SCRIPTED = { new_note: "com.apple.Notes", textedit: "com.apple.TextEdit", numbers: "com.apple.Numbers", pages: "com.apple.Pages" };
const HALF_DONE = /note was made|timed? ?out|does not read back|half way/i;

/** `script()` runs the tool itself. */
export async function quickest(run, name, args, script) {
  const app = Object.hasOwn(SCRIPTED, name) ? SCRIPTED[name] : null;
  if (!app || !(await mayNow(app))) return (await byHand(run, name, args)) ?? script();
  const r = await script();
  if (!/^error/.test(r.text) || HALF_DONE.test(r.text)) return r;
  run.rt?.log?.(`script: ${name}: ${r.text.slice(0, 160)}; by hand now`);
  return (await byHand(run, name, args)) ?? r;
}
