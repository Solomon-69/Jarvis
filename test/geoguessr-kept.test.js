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

test("a spot counts as matched only on a map that shows streets, with two things, and never as a guess by region", async () => {
  const { isMatched } = await import("../src/agent/native-tools/geo.js"), two = ["the bend beside the chapel", "the bridge over the Orb"];
  assert.equal(isMatched({ matched: two }, 16), true);
  assert.equal(isMatched({ matched: two }, 9), false);
  assert.equal(isMatched({ matched: two }, null), false);
  assert.equal(isMatched({ matched: two.slice(1) }, 16), false);
  assert.equal(isMatched({ matched: two, because: "Nothing unique to match, so this is a regional guess." }, 16), false);
});
