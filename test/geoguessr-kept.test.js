// What GeoGuessr keeps between starts goes into the state folder (until 29 Dec 2026 the folder's name was asked of the wrong thing, the error was
// swallowed, and nothing was ever kept).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { platform } from "../src/platform/index.js";

test("own games, found maps and notes are written without OPENSKYDIVE_LOG_DIR", async () => {
  delete process.env.OPENSKYDIVE_LOG_DIR;
  const dir = mkdtempSync(join(tmpdir(), "state-")), was = platform.stateDir;
  platform.stateDir = () => dir;
  try {
    const { startedGame } = await import("../src/agent/geoguessr/own-games.js"), { learnMap } = await import("../src/agent/geoguessr/maps.js"), { beginNotes } = await import("../src/agent/geoguessr/notes.js");
    startedGame("https://www.geoguessr.com/game/abcdefgh123"); assert.ok(existsSync(join(dir, "geoguessr-own.json")));
    assert.ok(learnMap("a map of my own street", "abc123")); beginNotes({}, {}); assert.ok(existsSync(join(dir, "geoguessr-rounds")));
  } finally { platform.stateDir = was; }
});

test("going for 5,000 a round ends under a minute, with the best spot there is", async () => {
  const { CAREFUL_MS, Clock } = await import("../src/agent/geoguessr/clock.js");
  let at = 1000; const c = new Clock({ now: () => at });
  c.round([]); c.slow = true; at = 41_000;
  assert.equal(c.up, false);
  at = 48_000;
  assert.equal(c.up, true);
  assert.ok(CAREFUL_MS + 10_000 < 60_000);
});

test("going for 5,000 a pin on a map without streets goes closer first, while there is time", async () => {
  const { closerFirst } = await import("../src/agent/native-tools/geo.js");
  assert.equal(closerFirst(11, 25), true);
  assert.equal(closerFirst(11, 8), false);
  assert.equal(closerFirst(15, 25), false);
});
