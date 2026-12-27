import { test } from "node:test";
import assert from "node:assert/strict";
import { DelegateOutcome } from "../src/agent/delegate-verdict.js";
import { GoesOn } from "../src/agent/goes-on.js";
import { Unseen } from "../src/maps/unseen.js";

const worked = (n = 3) => { const g = new GoesOn(); for (let i = 0; i < n; i += 1) g.tool("act"); return g; };
const GAME = ["Let's try for a flawless score. All five rounds should give five thousand. If one round goes wrong, begin a fresh game straight away."];

test("a goal that was to be reached is not given up: the answer goes back every time something was tried in between", () => {
  const g = worked(), said = GAME;
  for (let i = 0; i < 5; i += 1) { assert.match(g.against("Not done: I can't place it closely enough, so I've stopped there.", { said }), /Go on now/); for (let k = 0; k < 3; k += 1) g.tool("act"); }
  assert.match(g.against("Not done: still open", { said }), /Go on now/);
  assert.equal(g.against("Not done: still open", { said }), null, "nothing tried since: it may end");
});

test("“I didn't get it, and I'm stopping here” is no success", () => {
  const v = (t) => new DelegateOutcome().verdict(t, true, GAME).ok;
  assert.equal(v("I didn't get you 25,000, and I'm stopping here. A hard round takes me 5 to 15 minutes."), false);
  assert.equal(v("All set except one: I stopped there."), false);
  assert.equal(v("The music is stopped and the timer is set."), true);
  assert.equal(v("I didn't touch the other files. The folder is sorted."), true);
});

test("an offer to do less does not end it, a question about something that is missing does", () => {
  const less = "I haven't got 25,000: five near-perfect rounds in a row is beyond what I can reliably do. Only you can change the goal: shall I play one full game for the best score I can instead?";
  assert.match(worked().against(less, { said: GAME }), /The goal stays as they said it/);
  assert.equal(worked().against("Which of the two maps do you mean?", { said: GAME }), null);
  assert.equal(worked().against("It asks for a password. Shall I wait?", { said: ["Move the photos"] }), null);
});

test("an ordinary task gets one more way, then its honest end", () => {
  const g = worked(), said = ["Move the photos into the album"];
  assert.match(g.against("Couldn't find the album.", { said }), /one more way/);
  for (let k = 0; k < 4; k += 1) g.tool("act");
  assert.equal(g.against("Couldn't find the album.", { said }), null);
});

test("what only the user can do ends at once, and so does an answer without any work", () => {
  for (const t of ["Not done: the site asks for your password.", "Not done: it wants you to sign in first.", "Which of the two calendars do you mean?", "Not done: that needs a paid subscription."]) assert.equal(worked().against(t, { said: GAME }), null, t);
  assert.equal(new GoesOn().against("I can't do that.", { said: GAME }), null);
  assert.equal(worked().against("Not done: x", { said: GAME, refused: true }), null);
});

test("street names that a game tells only to screen readers are taken out, and only there", () => {
  const u = new Unseen(), tree = 'Window: "A Diverse World - Game - GeoGuessr", App: Safari.\n3571 button "Go Northwest, Ulica Matije Gupca"\n3572 button "Go Southwest"\n12 text "Ghana, Nkawkaw"';
  assert.equal(u.clean("Safari", { text: tree }).text, 'Window: "A Diverse World - Game - GeoGuessr", App: Safari.\n3571 button "Go Northwest"\n3572 button "Go Southwest"\n12 text "Ghana, Nkawkaw"');
  assert.deepEqual(u.clean("Safari", { label: "Go West, N6", n: 3 }), { label: "Go West", n: 3 });
  const maps = 'Window: "Google Maps", App: Safari.\n5 button "Go North, High Street"';
  assert.equal(u.clean("Safari", { text: maps }).text, maps);
  assert.deepEqual(u.clean("Safari", { label: "Go West, N6" }), { label: "Go West, N6" });
});
