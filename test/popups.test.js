// Pop-ups inside web pages (src/popups/): what is found in a tree, which button is the way out, and what is never touched.
import test from "node:test";
import assert from "node:assert/strict";
import { wayOut } from "../src/popups/page.js";
import { clearPopups } from "../src/popups/clear.js";
import { afterOpen, clearInResult } from "../src/popups/watch.js";
import { awaitPage } from "../src/agent/weblink.js";

const page = (...lines) => ["Window: \"P\", App: Safari.", "0 standard window P", "\t1 html content Description: P", ...Array.from({ length: 30 }, (_, i) => `\t\t${i + 2} text Value: story ${i}`), ...lines].join("\n");
const COOKIE = "\t\t40 web dialog We use cookies";

test("refuses before it saves, saves before it accepts, and reads several languages", () => {
  assert.deepEqual(wayOut(page(COOKIE, "\t\t\t41 button Accept all", "\t\t\t42 button Reject all")), { index: 42, label: "reject all", how: "refuse", about: "we use cookies" });
  assert.equal(wayOut(page(COOKIE, "\t\t\t41 button Yay! free", "\t\t\t42 button Manage options")).how, "options");
  assert.equal(wayOut(page(COOKIE, "\t\t\t41 button Accept all", "\t\t\t42 button Confirm choices")).how, "save");
  assert.equal(wayOut(page(COOKIE, "\t\t\t41 button Accept all", "\t\t\t42 button Reject all and subscribe")).stuck, true, "accept or pay: a yes is the person's");
  for (const w of ["Tout refuser", "Continuer sans accepter", "Rechazar todo", "Alle ablehnen", "Necessary cookies only"]) assert.equal(wayOut(page(COOKIE, `\t\t\t41 button ${w}`))?.how, "refuse", w);
});

test("offers are closed; sign-ins, passwords and ordinary pages are left alone", () => {
  assert.equal(wayOut(page("\t\t40 web dialog Get 10% off", "\t\t\t41 button Sign up", "\t\t\t42 button No thanks")).label, "no thanks");
  assert.equal(wayOut(page("\t\t40 web dialog Get 10% off", "\t\t\t41 button Sign up")), null, "no way out: nothing is pressed");
  assert.equal(wayOut(page("\t\t40 web dialog Log in", "\t\t\t41 text field Password", "\t\t\t42 button Close")), null);
  assert.equal(wayOut(page("\t\t40 link Cookie settings", "\t\t41 link Privacy")), null, "a footer is no question");
  assert.equal(wayOut(page("\t\t40 button Decline", "\t\t41 text Value: cookies recipe")), null, "an invitation's Decline");
  assert.equal(wayOut(page("\t\t40 web dialog New event", "\t\t\t41 button Close"), { only: "cookies" }), null, "a window the agent opened");
});

test("a two-step question is cleared to the end, and the same button is not pressed for ever", async () => {
  const trees = [page(COOKIE, "\t\t\t41 button Manage options"), page(COOKIE, "\t\t\t41 button Confirm choices"), page()];
  const pressed = [], x = { ax: async () => trees[Math.min(pressed.length, 2)], click: async (_, i) => { pressed.push(i); } };
  const r = await clearPopups(x, "Safari", { sleep: async () => {} });
  assert.deepEqual([pressed.length, r.done.length, r.stuck], [2, 1, null]);
  let n = 0;
  await clearPopups({ ax: async () => page(COOKIE, "\t\t\t41 button Reject all"), click: async () => { n++; } }, "Safari", { sleep: async () => {} });
  assert.equal(n, 1);
});

test("what the user asked for stays open, and a result with a cookie question is read again", async () => {
  const offer = page("\t\t40 web dialog Our newsletter", "\t\t\t41 button Close"); let clicks = 0;
  const rt = { engine: { x: { ax: async () => offer, click: async () => { clicks++; } } }, run: (fn) => fn() };
  await afterOpen(rt, "A", { said: ["open the site and subscribe to the newsletter"], firstMs: 0, lateMs: 0 });
  assert.equal(clicks, 0);
  assert.equal(await clearInResult(rt, "A", offer), false);
});

test("a page named otherwise than its address counts once its name stays", async () => {
  let t = 0; const seq = [["A"], ["A", "neal.fun/deep-sea"]];
  const r = await awaitPage("Safari", ["A"], { host: "neal.fun", titles: async () => seq.shift() ?? ["A", "The Deep Sea"], now: () => t, sleep: async (ms) => { t += ms; } });
  assert.equal(r.title, "The Deep Sea");
  assert.ok(t < 2500);
});
