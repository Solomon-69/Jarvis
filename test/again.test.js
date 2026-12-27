// "Again" means the last request; right after a game the game, but not once something else was asked for (src/rules/again.js, fast/games/last.js).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isAgain, onceMore } from "../src/rules/again.js";
import { askedSince, forgetGames, played, playedLately } from "../src/fast/games/last.js";
import { sameSaved } from "../src/fast/steps.js";

test("every way to say it, and nothing more than it", () => {
  for (const t of ["Again.", "And again", "One more time", "Do that again please", "Once more, please.", "Same again", "Now play it again"]) assert.ok(onceMore(t) && isAgain(t), t);
  assert.ok(isAgain("Repeat that.") && !onceMore("Repeat that."));
  for (const t of ["Not again", "Send that again to Anna", "Again and again", "Open it again in Safari", "Say that again", "Play that song again"]) assert.ok(!isAgain(t), t);
});
test("the game counts until something else is asked for; a question changes nothing", async () => {
  Object.assign(process.env, { OPENSKYDIVE_LOG_DIR: mkdtempSync(join(tmpdir(), "again-")), OPENSKYDIVE_GAMES: "1" }); forgetGames();
  const t = Date.now(); await played({ page: async () => ({ title: "Number Memory" }) }, "Safari", "number", { of: "level", n: 3 }, t);
  assert.ok(playedLately(t + 1000));
  askedSince("How far did I get?", t + 2000); assert.ok(playedLately(t + 3000));
  askedSince("Open the weather tab", t + 4000); assert.ok(!playedLately(t + 5000));
  delete process.env.OPENSKYDIVE_GAMES; delete process.env.OPENSKYDIVE_LOG_DIR; forgetGames();
});
test("only the very file that was saved is moved to where it was asked for", () => {
  for (const [there, asked] of [["Report.pdf", "Report.pdf"], ["Electricity.pdf", "Electricity"], ["Letter.txt.rtf", "Letter.txt"], ["v1.2.pdf", "v1.2"]]) assert.ok(sameSaved(there, asked), there);
  for (const [there, asked] of [["Report.zip", "Report.pdf"], ["Report.zip", "Report"], ["Report 2.pdf", "Report.pdf"], ["Report.pdf", "Report.numbers"]]) assert.ok(!sameSaved(there, asked), there);
});
