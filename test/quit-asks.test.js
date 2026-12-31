// An app that is still running after a quit request (it asks first: exit or minimize to tray? save?).
// macOS answers with Escape and a second request; Windows keeps the app's question on screen; and a
// repeated quit of the same app soon after fails at once instead of waiting and re-raising it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../src/engine.js";
import { quitStep, quitAnswer, QUIT_ASKED_MS } from "../src/quit.js";

function fakeX({ quitEscape = false, states = ["running"] } = {}) {
  const calls = [];
  return {
    calls, canQuit: true, quitEscape,
    async quit(app) { calls.push(["quit", app]); return { state: states.length > 1 ? states.shift() : states[0], name: app, waited_ms: 5000 }; },
    async key(app, k) { calls.push(["key", app, k]); return "ok"; },
    async ax() { return "0 standard window"; },
    async frame() { return Buffer.alloc(0); },
  };
}
const on = async () => {};

test("macOS: a quit still running gets one Escape and a second request", async () => {
  const x = fakeX({ quitEscape: true, states: ["running", "quit"] });
  const r = await new Engine(x, {}).plan({ app: "Notes", steps: [{ quit: true }], state: "none" });
  assert.equal(r.ok, true);
  assert.deepEqual(x.calls, [["quit", "Notes"], ["key", "Notes", "Escape"], ["quit", "Notes"]]);
});

test("Windows: a quit still running is asked once, with no Escape that would cancel the app's question", async () => {
  const x = fakeX();
  const r = await new Engine(x, {}).plan({ app: "Player", steps: [{ quit: true }], state: "none" });
  assert.equal(r.ok, false);
  assert.deepEqual(x.calls, [["quit", "Player"]]);
  assert.match(r.failed.error, /still running 5 s after it was asked to quit: .*minimize to tray.*Observe it and answer that dialog; do not call quit_app on it again/);
  assert.doesNotMatch(r.failed.error, /after Escape/);
});

test("a second quit of an app that just answered still running fails at once, until the window passes", async () => {
  let t = 1000;
  const now = () => t;
  const x = fakeX();
  await assert.rejects(quitStep(x, "Player", on, now), /still running/);
  t += 12_000;
  await assert.rejects(quitStep(x, "player", on, now), /was asked to quit 12 s ago and was still running, so it is not asked again: .*Observe it/);
  assert.equal(x.calls.length, 1, "the helper was not asked again");
  t += QUIT_ASKED_MS;
  await assert.rejects(quitStep(x, "Player", on, now), /still running 5 s/);
  assert.equal(x.calls.length, 2);
});

test("a quit that goes through clears the memory, and other apps are not held back", async () => {
  let t = 0;
  const now = () => t;
  const state = { Player: "running", Editor: "quit" };
  const x = { canQuit: true, async quit(app) { return { state: state[app], name: app }; } };
  await assert.rejects(quitStep(x, "Player", on, now), /still running/);
  assert.match(await quitStep(x, "Editor", on, now), /quit Editor: all its windows and tabs are closed/);
  state.Player = "quit";
  t = QUIT_ASKED_MS + 1;
  assert.match(await quitStep(x, "Player", on, now), /quit Player/);
  state.Player = "running";
  t += 1;
  await assert.rejects(quitStep(x, "Player", on, now), /still running 5 s after/, "a quit that went through left no memory");
});

test("an app that hangs is given a second, longer wait, gets no Escape, and is named as hanging", async () => {
  const x = fakeX({ quitEscape: true, states: ["hangs"] });
  const r = await new Engine(x, {}).plan({ app: "Chess", steps: [{ quit: true }], state: "none" });
  assert.equal(r.ok, false);
  assert.match(JSON.stringify(r), /Chess hangs/);
  assert.deepEqual(x.calls, [["quit", "Chess"], ["quit", "Chess"]]);
});

test("an app whose windows are gone but which takes its time to end is quit: nobody waits for it", async () => {
  const x = fakeX({ quitEscape: true, states: ["closing"] });
  assert.match(await quitStep(x, "Stocks", async () => {}), /windows are closed/);
});

const QUESTION = "0 standard window GeForce NOW\n\t805 heading Quit game?\n\t\t806 button CANCEL\n\t\t807 button QUIT\n";

test("the app's own Quit question is answered at once: the user asked for exactly that", async () => {
  const x = { ...fakeX({ quitEscape: true, states: ["running", "quit"] }), async ax() { return QUESTION; } };
  x.click = async (app, i) => { x.calls.push(["click", app, i]); };
  assert.match(await quitStep(x, "GeForceNOW", on), /no longer running/);
  assert.deepEqual(x.calls, [["quit", "GeForceNOW"], ["click", "GeForceNOW", 807], ["quit", "GeForceNOW"]]);
});

test("a question about unsaved work, one with no way back, and a mere Exit button are left alone", () => {
  assert.equal(quitAnswer(QUESTION), 807);
  assert.equal(quitAnswer(QUESTION.replace("Quit game?", "You have unsaved changes")), null);
  assert.equal(quitAnswer(QUESTION.replace("Quit game?", "2 downloads are running")), null);
  assert.equal(quitAnswer("0 standard window\n\t5 button Exit\n\t6 button Settings"), null);
  assert.equal(quitAnswer("0 standard window\n\t5 button Save\n\t6 button Don't Save\n\t7 button Cancel"), null);
  assert.equal(quitAnswer("\t5 button Description: Quit\n\t6 button Description: Cancel"), 5);
});

test("after a click in the app it may be asked to quit again at once", async () => {
  const x = { ...fakeX({ states: ["running", "quit"] }) };
  x.click = async (app, i) => { x.calls.push(["click", app, i]); return "ok"; };
  const e = new Engine(x, {});
  assert.equal((await e.plan({ app: "Player", steps: [{ quit: true }], state: "none" })).ok, false);
  await e.plan({ app: "Player", steps: [{ click: 7 }], state: "none" });
  assert.equal((await e.plan({ app: "Player", steps: [{ quit: true }], state: "none" })).ok, true);
});

test("an app that was closed and opened again may be asked at once: the memory belongs to the old process", async () => {
  const x = fakeX({ states: ["running", "quit"] }), first = x.quit;
  x.quit = async (app) => ({ ...(await first(app)), pid: 2 ** 22 + 12345 }); // no such process
  await assert.rejects(quitStep(x, "Player", on), /still running/);
  assert.match(await quitStep(x, "Player", on), /^quit Player/);
});

test("a question about unsaved work is told at once in its own words, with no Escape and no second request", async () => {
  const x = fakeX({ quitEscape: true });
  x.click = async (app, i) => { x.calls.push(["click", app, i]); return "ok"; };
  x.ax = async () => "0 standard window Pad\n\t1 sheet\n\t\t2 text Value: You have unsaved changes\n\t\t3 button Cancel\n\t\t4 button Quit\n";
  await assert.rejects(quitStep(x, "Pad", on), /asks first: "You have unsaved changes"/);
  assert.deepEqual(x.calls, [["quit", "Pad"]]);
});

test("an app that is already ending when it is asked again counts as quit", async () => {
  const x = fakeX({ quitEscape: true }); let n = 0;
  x.click = async () => "ok"; x.ax = async () => QUESTION;
  x.quit = async (app) => { n++; if (n === 1) return { state: "running", name: app }; if (n === 2) throw new Error("native quit: Player refused to quit"); return { state: "not-running" }; };
  assert.match(await quitStep(x, "Player", on), /^quit Player/);
});

test("a question that stands is told at once, with its words: no Escape that would answer it, no second request", async () => {
  const x = fakeX({ quitEscape: true });
  x.click = async () => "ok";
  x.quit = async (app) => { x.calls.push(["quit", app]); return { state: "running", name: app, asks: "Save the changes? [Cancel] [Save]" }; };
  await assert.rejects(quitStep(x, "Editor", on), /still open and asks first: "Save the changes\? \[Cancel\] \[Save\]".*tell the user/);
  assert.deepEqual(x.calls, [["quit", "Editor"]]);
});
