import { test } from "node:test";
import assert from "node:assert/strict";
import { cloudAppFor, cloudNote } from "../src/agent/cloud-game.js";

test("a game without an app of its own is played through GeForce NOW, where that is installed", () => {
  assert.equal(cloudAppFor("Fortnite", () => true), "GeForceNOW");
  assert.equal(cloudAppFor(" rocket league ", () => true), "GeForceNOW");
  assert.equal(cloudAppFor("Fortnite", () => false), null);
  assert.equal(cloudAppFor("Notes", () => true), null);
  assert.equal(cloudAppFor("Fortnite Tracker", () => true), null);
  assert.equal(cloudAppFor(undefined, () => true), null);
});

test("the note says where to go on and that no word of the game's picture can be waited for", () => {
  assert.match(cloudNote("Fortnite"), /^ok: Fortnite has no app of its own.*GeForceNOW.*only a picture/);
});
