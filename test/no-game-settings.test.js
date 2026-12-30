// The app has no settings for single games (AGENTS.md, 30 December 2026).
import { test } from "node:test"; import assert from "node:assert/strict"; import { readFileSync, readdirSync } from "node:fs";
const dir = new URL("../app/Sources/OpenSkydive/", import.meta.url), GAMES = /geo ?guessr|poly ?track|fortnite|krillion|minecraft|roblox|\bchess\b|\b2048\b/i;
test("no settings screen names a game", () => {
  const files = readdirSync(dir).filter((f) => /Settings\w*\.swift$/.test(f)); assert.ok(files.length > 10);
  assert.deepEqual(files.filter((f) => GAMES.test(readFileSync(new URL(f, dir), "utf8"))), []);
});
