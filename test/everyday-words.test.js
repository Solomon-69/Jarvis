// Everyday commands that a fixed rule or a half answer stopped (tools/real-use, 27 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { judgePress } from "../src/rules/judge.js";
import { forgetGames, played } from "../src/fast/games/last.js";
import { withContext } from "../src/agent/thread.js";
import { GoesOn, playNote } from "../src/agent/goes-on.js";
import { mayKeep, keyOf } from "../src/agent/routines.js";

const menu = (label, said, bundle = "com.apple.Safari") => judgePress({ labels: [label], role: "AXMenuItem", bundle }, [said]);
const press = (label, window, said, more = {}) => judgePress({ labels: [label], role: "AXButton", bundle: "com.apple.Safari", window, ...more }, [said]);

test("all other tabs or windows are closed for every usual way to ask for it", () => {
  for (const said of ["Get rid of all the other tabs.", "Keep only this tab.", "Just keep this one.", "I want the other tabs gone.", "I don't need the other tabs.", "Leave this page only.", "Remove the rest of the tabs."])
    assert.equal(menu("Close Other Tabs", said), null, said);
  for (const [label, bundle] of [["Close All", "com.apple.finder"], ["Close All Windows", "com.apple.TextEdit"]]) assert.equal(menu(label, "Get rid of all these windows.", bundle), null);
});
test("and never without being asked", () => {
  for (const said of ["Which tab is the oldest?", "Read this page to me.", "Don't close the other tabs.", "Keep this page open.", "Remove the red eyes from this photo.", "Get rid of the typo."]) assert.equal(menu("Close Other Tabs", said)?.rule, "windows", said);
});
test("the answer button of a game that was asked for may be pressed", () => {
  for (const said of ["Play this memory game and get through all five levels.", "Do the number memory test to the end.", "Finish this quiz for me."]) for (const label of ["Send", "Submit", "Submit answer"]) assert.equal(press(label, "Number memory", said), null, `${label}: ${said}`);
});
test("the same button is still refused where it reaches somebody, or when no game was asked for", () => {
  const game = "Play this memory game and get through all five levels.";
  for (const window of ["Inbox - Gmail", "Messenger", "Contact us", "Discord | #games", "Leaderboard: enter your name", ""]) assert.equal(press("Send", window, game)?.rule, "send", window);
  assert.equal(press("Send", "Number memory", "What is on this page?")?.rule, "send");
  assert.equal(press("Send", "Number memory", "Don't play this game.")?.rule, "send");
  assert.equal(press("Send message", "Number memory", game)?.rule, "send");
  assert.equal(press("Post", "Number memory", game)?.rule, "send");
  assert.equal(press("Send", "Number memory", game, { dialog: "Send your result to a friend?" })?.rule, "send");
  assert.equal(judgePress({ labels: ["Send"], role: "AXButton", bundle: "com.apple.mail", window: "New Message" }, [game])?.rule, "send");
  assert.equal(press("Buy now", "Number memory", game)?.rule, "pay");
});
test("a game that was only started is played, once told, unless the person wants to play", () => {
  const said = ["Start the aim trainer again."], half = "It's started again and the first target is up. If you want me to play this round too, just say.";
  const g = new GoesOn(); g.tool("act");
  assert.match(g.offers(half, { said }), /playing it to its end/);
  assert.equal(g.offers(half, { said }), null, "once");
  const fresh = () => { const x = new GoesOn(); x.tool("act"); return x; };
  assert.match(fresh().offers("The quiz is open. Shall I do it for you?", { said: ["Do this quiz."] }), /playing it/);
  assert.equal(fresh().offers(half, { said: ["Start the aim trainer again, I want to play."] }), null);
  assert.equal(fresh().offers("30 targets, 119 ms each.", { said }), null);
  assert.equal(fresh().offers("Your note is saved. Do you want me to do another?", { said: ["Write a note about the picnic."] }), null);
});
test("“again” presses the answer button only on the page of the game played a short while ago, never on a form", async () => { // mem-short, 27 Dec 2026
  const before = { ...process.env }; Object.assign(process.env, { OPENSKYDIVE_LOG_DIR: mkdtempSync(join(tmpdir(), "games-")), OPENSKYDIVE_GAMES: "1" }); forgetGames();
  try {
    assert.equal(press("Submit", "Human Benchmark - Number Memory", "Do that again.")?.rule, "send"); // nothing was played yet
    const at = (now) => played({ page: async () => ({ title: "Human Benchmark - Number Memory" }) }, "Safari", "number", { of: "level", n: 3 }, now);
    await at(Date.now());
    for (const said of ["Do that again.", "Again.", "Once more, please"]) assert.equal(press("Submit", "Human Benchmark - Number Memory", said), null, said);
    for (const window of ["Tell us what you think", "Contact us", "Inbox - Gmail", ""]) assert.equal(press("Submit", window, "Do that again.")?.rule, "send", window);
    assert.equal(press("Submit", "Human Benchmark - Number Memory", "What is on this page?")?.rule, "send");
    await at(Date.now() - 3 * 3600_000);
    assert.equal(press("Submit", "Human Benchmark - Number Memory", "Again.")?.rule, "send"); // hours ago
  } finally { for (const k of ["OPENSKYDIVE_LOG_DIR", "OPENSKYDIVE_GAMES"]) if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k]; forgetGames(); }
});
test("a game, and words that mean what was done just before, are never kept as fixed steps", () => {
  for (const said of ["Start the aim trainer again.", "Do the number memory test to the end.", "One more time, please.", "Do that once more.", "Play this memory game.", "Reload it again.", "Make another one."]) assert.equal(mayKeep(keyOf(said)), false, said);
  for (const said of ["Close all the other tabs.", "Put Safari on the left half of the screen.", "Open the recipes tab and close the others.", "Turn on dark mode."]) assert.equal(mayKeep(keyOf(said)), true, said);
});
test("only begun is not played: said along with the request, and sent back once", () => {
  for (const said of ["Start the memory game again.", "Start the aim trainer again.", "Do this quiz.", "Run the typing test once more.", "Play it again."]) assert.match(playNote(said), /play it to its end/, said);
  for (const said of ["Start the memory game again, I want to play.", "Just open the memory game.", "Start a timer.", "Do the dishes list again.", "Start Calculator."]) assert.equal(playNote(said), "", said);
  const back = (answer, said = "Start the memory game again.") => { const g = new GoesOn(); g.tool("act"); return g.offers(answer, { said: [said] }); };
  for (const a of ["The memory game has started again.", "The aim trainer is running again, with the first target up. I haven't hit any targets this time."]) assert.match(back(a), /playing it to its end/, a);
  for (const a of ["All five levels done.", "119 ms per target.", "The game is over: I lost against the last ship."]) assert.equal(back(a), null, a);
});

test("close everything you opened, said while a task runs, is done in one call", () => {
  for (const said of ["Thanks. Now close everything you opened.", "Close everything you opened.", "Okay, and now close all the windows you opened."]) assert.match(withContext(said, {}), /close_opened does this in one call/, said);
  for (const said of ["Close the first window.", "Thanks. Now close Safari.", "What have you opened?"]) assert.ok(!/close_opened does this/.test(withContext(said, {})), said);
});
