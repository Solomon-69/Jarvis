import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findBin } from "../src/channel/hidden.js";

const env = { HOME: "/h" };
const only = (...paths) => (p) => paths.includes(p);
const noNvm = () => { throw new Error("ENOENT"); };

describe("findBin", () => {
  it("finds a program in each version manager and package place", () => {
    for (const dir of [".volta/bin", ".npm-global/bin", ".bun/bin", ".asdf/shims", ".local/share/mise/shims"]) {
      const p = `/h/${dir}/claude`;
      assert.equal(findBin("claude", env, only(p), [], noNvm), p);
    }
  });

  it("takes nvm's newest Node, by number", () => {
    const at = (v) => `/h/.nvm/versions/node/${v}/bin/codex`;
    assert.equal(findBin("codex", env, only(at("v9.0.0"), at("v22.1.0")), [], () => ["v9.0.0", "v22.1.0"]), at("v22.1.0"));
  });

  it("keeps the usual places first and says null when there is none", () => {
    assert.equal(findBin("agy", env, only("/h/.local/bin/agy", "/h/.bun/bin/agy"), [], noNvm), "/h/.local/bin/agy");
    assert.equal(findBin("agy", env, () => false, [], noNvm), null);
  });
});

describe("findBin in a temp home", () => {
  it("finds Claude Code installed by a version manager on disk", () => {
    const home = mkdtempSync(join(tmpdir(), "osd-bin-"));
    const bin = join(home, ".local/share/mise/shims");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "claude-temp-home"), "");
    assert.equal(findBin("claude-temp-home", { HOME: home }), join(bin, "claude-temp-home"));
  });
});
