// Round r13, 27 Dec 2026: "turn each one the right way up, and name each after what's in it" left four new pictures beside the four old ones.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runFiles as files } from "../src/agent/native-tools/files.js";

test("a picture itself is turned and named anew, without a copy", { skip: process.platform !== "darwin" }, async (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "jarvis-turn-"))); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const make = (n) => execFileSync("/usr/bin/osascript", ["-l", "JavaScript", "-e", `ObjC.import("AppKit"); const r = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, 60, 20, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0); r.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $()).writeToFileAtomically(${JSON.stringify(join(dir, n))}, true);`]);
  const size = (n) => execFileSync("/usr/bin/sips", ["-g", "pixelWidth", "-g", "pixelHeight", join(dir, n)], { encoding: "utf8" }).match(/\d+$/gm).map(Number);
  make("scan 1.png"); make("scan 2.png");
  assert.match((await files({ action: "picture", path: "~/scan 1.png", turn: "right", itself: true, to: "House" }, { home: dir })).text, /^ok: .*itself is turned 90.*now called House\.png/);
  assert.match((await files({ action: "picture", path: "~/scan 2.png", turn: "left", itself: true }, { home: dir })).text, /^ok: /);
  assert.deepEqual(readdirSync(dir).sort(), ["House.png", "scan 2.png"]);
  assert.deepEqual([size("House.png"), size("scan 2.png")], [[20, 60], [20, 60]]);
  assert.match((await files({ action: "picture", path: "~/scan 2.png", turn: "left", itself: true, to: "House.png" }, { home: dir })).text, /already there/);
  assert.match((await files({ action: "picture", path: "~/scan 2.png", itself: true }, { home: dir })).text, /^error: say how/);
});
