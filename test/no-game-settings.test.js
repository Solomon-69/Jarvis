// The app has no settings for single games (AGENTS.md, 30 December 2026).
import { test } from "node:test"; import assert from "node:assert/strict"; import { readFileSync, readdirSync } from "node:fs";
const dir = new URL("../app/Sources/OpenSkydive/", import.meta.url), GAMES = /geo ?guessr|poly ?track|fortnite|krillion|minecraft|roblox|\bchess\b|\b2048\b/i;
test("no settings screen names a game", () => {
  const files = readdirSync(dir).filter((f) => /Settings\w*\.swift$/.test(f)); assert.ok(files.length > 10);
  assert.deepEqual(files.filter((f) => GAMES.test(readFileSync(new URL(f, dir), "utf8"))), []);
});
test("the notes for 3D games name no game, and come in for a match against bots", async () => {
  const { parsePlaybook } = await import("../src/agent/playbooks.js"), book = parsePlaybook("game-3d", readFileSync(new URL("../skills/game-3d/SKILL.md", import.meta.url), "utf8"));
  assert.ok(!GAMES.test(book.body)); assert.ok(book.triggers.includes("bot lobby")); assert.ok(book.body.length < 8000);
});
