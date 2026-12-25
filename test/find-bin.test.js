import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findBin } from "../src/channel/hidden.js";

const env = { HOME: "/h" };
const only = (...paths) => (p) => paths.includes(p);
const noNvm = () => { throw new Error("ENOENT"); };

describe("findBin", () => {
  it("finds a program in each version manager and package place", () => {
    for (const dir of [".volta/bin", ".npm-global/bin", ".bun/bin", ".asdf/shims"]) {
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
