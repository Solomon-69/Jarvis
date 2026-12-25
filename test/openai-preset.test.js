// Presets of Settings > Model > Any other AI (RelayEdit.Known): the makers' own addresses are filled in, in a field the user sees and
// can change, so only a key is left to paste. The service itself never falls back to an address: an empty one is refused, and
// the one given is saved and tested verbatim.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { providerOp } from "../src/provider-ops.js";
import { resetOpenAICompatCache } from "../src/relay/openai-compat.js";

test("each preset fills in its maker's own https address, and the sheet shows it", () => {
  const swift = readFileSync("app/Sources/OpenSkydive/RelaySheet.swift", "utf8");
  const urls = [...swift.matchAll(/case \.(\w+): return "(https?:[^"]+)"/g)].map((m) => [m[1], new URL(m[2]).host]);
  assert.deepEqual(urls, [["openai", "api.openai.com"], ["gemini", "generativelanguage.googleapis.com"], ["openrouter", "openrouter.ai"]]);
  assert.match(swift, /TextField\([^\n]*\$edit\.baseUrl/);
});

test("providers.set refuses empty base_url (no broken config, no fallback) and saves user-supplied relay URL verbatim", async () => {
  resetOpenAICompatCache();
  const dir = mkdtempSync(join(tmpdir(), "osd-openai-preset-"));
  const file = join(dir, "config.json");
  const prevKeys = process.env.OPENSKYDIVE_KEYS_FILE;
  process.env.OPENSKYDIVE_KEYS_FILE = join(dir, "keys.json");
  writeFileSync(file, JSON.stringify({ provider: "local-qwen4", providers: [{ name: "local-qwen4", baseUrl: "http://127.0.0.1:8130/v1", model: "qwen4" }] }));
  const rt = { cfg: { file, providers: [{ name: "local-qwen4" }], provider: { name: "local-qwen4" } }, log: () => {} };
  const srv = createServer(async (req, res) => {
    let raw = ""; for await (const c of req) raw += c;
    if (req.url === "/v1/models") return res.end(JSON.stringify({ data: [{ id: "gpt-6.2-sol" }] }));
    if (req.url === "/v1/responses") {
      return res.end(JSON.stringify({ id: "resp_r", status: "completed", model: "gpt-6.2-sol", output: [{ type: "message", content: [{ type: "output_text", text: "OK" }] }] }));
    }
    res.writeHead(404).end();
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const relayUrl = `http://127.0.0.1:${srv.address().port}/v1`;
  try {
    const empty = await providerOp(rt, "set", { name: "openai", base_url: "", model: "gpt-6.2-sol", format: "openai", api_key: "sk-test", use: true });
    assert.equal(empty.ok, false);
    assert.equal(JSON.parse(readFileSync(file, "utf8")).providers.length, 1, "empty base_url must not write a broken provider");

    const ok = await providerOp(rt, "set", { name: "openai", base_url: relayUrl, model: "gpt-6.2-sol", format: "openai", api_key: "sk-test", use: true });
    assert.equal(ok.ok, true);
    assert.equal(ok.switched, "both");
    const saved = JSON.parse(readFileSync(file, "utf8")).providers.find((p) => p.name === "openai");
    assert.equal(saved.baseUrl, relayUrl, "user-supplied Base URL must be saved verbatim");
  } finally {
    if (prevKeys === undefined) delete process.env.OPENSKYDIVE_KEYS_FILE; else process.env.OPENSKYDIVE_KEYS_FILE = prevKeys;
    srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
