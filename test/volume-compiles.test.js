// The script for the volume must be one that AppleScript takes: "set before to …" was none ("before" is a word of its own), and from 31 December
// 2026 on every "volume to 30" ended in System Settings. Compiled only, never run.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runMacSettings } from "../src/agent/native-tools/macsettings.js";

test("every volume script compiles", { skip: process.platform !== "darwin" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "volume-"));
  try {
    for (const volume of ["0", "30", "100%", "up", "down", "mute", "unmute", "read"]) {
      const scripts = [];
      await runMacSettings({ volume }, { said: [], run: async (_bin, args) => { scripts.push(args.find((a) => /get volume settings/.test(a))); return "30,false,20"; } });
      assert.ok(scripts.filter(Boolean).length, volume);
      for (const s of scripts.filter(Boolean)) execFileSync("/usr/bin/osacompile", ["-o", join(dir, "a.scpt"), "-e", s], { stdio: "pipe" });
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
