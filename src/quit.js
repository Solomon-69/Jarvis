// The {quit: true} step: quit the plan's app as its Quit menu command does, so every window and tab
// closes (native helper op `quit`, macOS). A pressed cmd+q goes the same way where the executor can
// quit: a background app ignores the chord (Chromium browsers want it held), and models keep
// pressing it to close an app. On macOS an app with one of its menus open ignores the quit request
// while the menu tracks, so an app still up after the first request gets one Escape and a second
// request (`x.quitEscape`). On Windows the helper closes the app's windows, and an app still up has
// most likely shown its own question (exit or minimize to tray? save?): Escape would cancel that
// question and a second close would raise it again, so the first answer stands and the question
// stays on screen for the planner to observe and answer.
import { cloudAppFor } from "./agent/cloud-game.js";
const QUIT_CHORD = /^(cmd|command|super|meta)\+q$/i;
// After an app answered "still running", asking it again this soon only waits once more and
// re-raises the same question: the step fails at once and points at the question instead.
export const QUIT_ASKED_MS = 60_000;
const asked = new WeakMap(); // executor -> Map(lower-cased app -> {at, name})

// "Music > Quit Music" chosen in the menu bar quits too, and is checked in the same way: an app with a question open does not go.
const QUIT_MENU = /^[^>]+>\s*(?:quit|quitter|salir de)(?:\s(?!and\b|et\b|y\b)[^>]*)?$/i;

export const isQuitStep = (step, x) => "quit" in step || (typeof step.menu === "string" && !!x?.canQuit && QUIT_MENU.test(step.menu.trim())) || ("key" in step && !!x?.canQuit && QUIT_CHORD.test(String(step.key).replace(/\s+/g, "")));

// The app's own question after a quit ("Quit? [Cancel] [Quit]"): Solomon asked for exactly that, so its Quit is pressed at once, as long as nothing on it
// speaks of work that would be lost, and only when it can also be refused there (a lone "Exit" button is a part of the app, not a question).
// GeForce NOW, 30 Dec 2026: 12 s of waiting, the question answered by a second look, and every further quit refused for a minute.
const FIRST_WAIT_MS = 1200, SECOND_WAIT_MS = 2500;
const YES = /^(?:(?:yes, )?(?:quit|exit)(?: (?:now|anyway|app|game|application))?|quitter|quitter quand même|salir)$/i;
const NO = /^(?:cancel|no|stay|not now|keep playing|go back|annuler|non|rester|cancelar)$/i;
const LOSS = /unsaved|not (?:been )?saved|\bsav(?:e|ing)\b|\blos[et]\b|discard|download|upload|recording|enregistr|perdu|guardar|perder/i;
const BUTTON = /^\s*(\d+)\s+button\s+(?:\([^)]*\)\s*)?(?:(?:Description|Title|Value):\s*)?([^,\n]+?)\s*(?:,.*)?$/;

/** The app's question after a quit: {yes: index of its Quit button, loss: it speaks of work that would be lost, words}, or null when there is none. */
export function quitQuestion(tree) {
  const lines = String(tree ?? "").split("\n"), buttons = lines.map((l, at) => ({ at, m: BUTTON.exec(l) })).filter((b) => b.m).map(({ at, m }) => ({ at, i: Number(m[1]), label: m[2].trim() }));
  let risky = null;
  for (const yes of buttons.filter((b) => YES.test(b.label))) {
    const no = buttons.find((b) => NO.test(b.label) && Math.abs(b.at - yes.at) <= NEAR);
    if (!no) continue;
    const near = lines.slice(Math.max(0, Math.min(yes.at, no.at) - NEAR), Math.max(yes.at, no.at) + 1);
    const words = near.map((l) => /\btext\b.*?Value: (.+)$/.exec(l)?.[1].trim()).filter(Boolean).join(" ").slice(-200);
    if (!LOSS.test(near.join("\n"))) return { yes: yes.i, loss: false, words };
    risky ??= { yes: yes.i, loss: true, words };
  }
  return risky;
}
/** The index of the Quit button of a question that may be answered without asking the user, or null. */
export const quitAnswer = (tree) => { const q = quitQuestion(tree); return q && !q.loss ? q.yes : null; };
const NEAR = 12; // lines of the tree between a question's words and its buttons

/** Something was done in the app since it last refused to quit: its question may be answered, so it may be asked again. */
export const quitAskedAnew = (x, app) => void asked.get(x)?.delete(String(app).toLowerCase());

const stillRunning = (name, waited, escaped) => new Error(`${name} is still running ${waited} s after it was asked to quit${escaped ? ", also after Escape" : ""}: ` +
  "it is most likely asking something first (exit or minimize to tray? unsaved changes? close all tabs?). Observe it and answer that dialog; " +
  "do not call quit_app on it again. Until it quits, do not tell the user it is closed");

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** Another request while the app may already be ending: then macOS says it "refused", or that nothing runs any more; both mean it is going or gone. */
async function quitAgain(x, app, name, ms) {
  for (let tries = 0; ; tries++) {
    try { const r = await x.quit(app, ms); return r.state === "not-running" ? { ...r, state: "quit", name } : r; }
    catch (e) { if (tries >= 5 || !/refused to quit/.test(e.message)) throw e; await pause(200); }
  }
}
/** Is that very process still there? One that was closed and opened again has a new number, and may be asked. */
const alive = (pid) => { if (!pid) return true; try { process.kill(pid, 0); return true; } catch (e) { return e.code !== "ESRCH"; } };

export async function quitStep(x, app, on, now = Date.now) {
  await on("quit", null, null, app);
  if (!x.canQuit || !x.quit) throw new Error("quitting an app is not available with this executor: click its window's close button instead");
  if (!asked.has(x)) asked.set(x, new Map());
  const memo = asked.get(x), key = String(app).toLowerCase(), last = memo.get(key);
  if (last && now() - last.at < QUIT_ASKED_MS && alive(last.pid)) {
    throw new Error(`${last.name} was asked to quit ${Math.round((now() - last.at) / 1000)} s ago and was still running, so it is not asked again: ` +
      "it is most likely showing a question (exit or minimize to tray? save?). Observe it and answer that dialog. Until it quits, do not tell the user it is closed");
  }
  let r = await x.quit(app, x.quitEscape ? FIRST_WAIT_MS : SECOND_WAIT_MS), escaped = false;
  const name = r.name ?? app;
  if (r.state === "hangs" && x.quitEscape) r = await quitAgain(x, app, name, SECOND_WAIT_MS); // it may only be busy closing
  if (r.state === "hangs") {
    throw new Error(`${r.name ?? app} hangs: it answers nothing, so it could not be quit. Leave it, go on with the rest, and tell the user it is still open and may need Force Quit`);
  }
  if (r.state === "running" && x.click && x.ax) {
    const q = quitQuestion(await x.ax(app).catch(() => ""));
    if (q?.loss) {
      memo.set(key, { at: now(), name, pid: r.pid });
      throw new Error(`${name} is still open and asks first: "${q.words}". Quitting now could lose that, so its Quit button was not pressed. Leave the question on the screen and tell the user what it asks`);
    }
    // It asks something else (save? which account?): asked again or sent away with Escape it only asks the same once more. What it says is told at once.
    if (!q && r.asks) {
      memo.set(key, { at: now(), name, pid: r.pid });
      throw new Error(`${name} is still open and asks first: "${r.asks}". The question stays on the screen. If the user already said what to answer, press that button with act; otherwise do not look again, tell the user what it asks`);
    }
    try {
      if (q) { await x.click(app, q.yes); await pause(150); }
      if (q || x.quitEscape) r = await quitAgain(x, app, name, q ? undefined : SECOND_WAIT_MS); // Windows: a second request would raise its question again
    } catch { /* the question stays, and is reported below */ }
  }
  if (r.state === "running" && x.key && x.quitEscape) {
    escaped = true;
    try { await x.key(app, "Escape"); r = await quitAgain(x, app, name); } catch { /* keep the first answer */ }
  }
  if (r.state === "running") {
    memo.set(key, { at: now(), name, pid: r.pid });
    throw stillRunning(r.name ?? app, Math.round((r.waited_ms ?? 5000) / 1000), escaped);
  }
  memo.delete(key);
  if (r.state === "not-running" && cloudAppFor(app)) return `${app} is no app of its own here: it runs inside ${cloudAppFor(app)}, so quit that, and both are closed`;
  if (r.state === "not-running") return `${app} was not running: nothing to quit`;
  if (r.state === "closing") return `quit ${r.name ?? app}: its windows are closed, and it ends by itself in a moment`;
  return `quit ${r.name ?? app}: all its windows and tabs are closed and it is no longer running`;
}
