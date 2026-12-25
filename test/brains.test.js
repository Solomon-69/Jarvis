import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchModel } from "../src/brains/download.js";
import { BRAINS, fit, recommend, totalSize } from "../src/brains/catalog.js";
import { Brains } from "../src/brains/brains.js";
import { savePick, pickedBrain } from "../src/brains/routes.js";
import { hubFiles, searchHub } from "../src/brains/hub.js";

const tmp = () => mkdtempSync(join(tmpdir(), "brains-"));
const DATA = Buffer.alloc(300_000, "abcdefghij");
const SHA = createHash("sha256").update(DATA).digest("hex");

/** Serves DATA with ranges; the first `cuts` answers end halfway. */
async function server(cuts = 0) {
  const seen = [];
  const s = createServer((req, res) => {
    const from = Number(/bytes=(\d+)-/.exec(req.headers.range ?? "")?.[1] ?? 0);
    seen.push(from);
    res.writeHead(from ? 206 : 200, { "content-length": DATA.length - from });
    if (cuts-- > 0) { res.write(DATA.subarray(from, from + 100_000)); setTimeout(() => res.destroy(), 30); } else res.end(DATA.subarray(from));
  });
  s.unref();
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${s.address().port}/m.gguf`, seen, close: () => { s.close(); s.closeAllConnections(); } };
}

test("a broken download goes on from where it stopped and is checked whole", async () => {
  const s = await server(2), dest = join(tmp(), "m.gguf");
  await fetchModel(s.url, dest, { sha256: SHA, size: DATA.length, waitMs: 1 });
  s.close();
  assert.equal(readFileSync(dest).equals(DATA), true);
  assert.equal(s.seen[0], 0);
  assert.ok(s.seen.length === 3 && s.seen[2] > s.seen[1]);
});

test("a cancelled download keeps its part and a damaged one is thrown away", async () => {
  const s = await server(), dest = join(tmp(), "m.gguf");
  writeFileSync(`${dest}.part`, DATA.subarray(0, 50_000));
  await assert.rejects(fetchModel(s.url, dest, { sha256: SHA, size: DATA.length, signal: AbortSignal.abort() }));
  assert.equal(existsSync(`${dest}.part`), true);
  await assert.rejects(fetchModel(s.url, dest, { sha256: "0".repeat(64), size: DATA.length }), /damaged/);
  assert.equal(existsSync(dest) || existsSync(`${dest}.part`), false);
  s.close();
});

test("every suggested model is pinned, and each Mac gets one that leaves room", () => {
  for (const b of BRAINS) for (const f of b.files) assert.match(f.sha256, /^[0-9a-f]{64}$/, b.id);
  for (const gb of [8, 16, 24, 32, 64]) {
    const e = BRAINS.find((b) => b.id === recommend(gb));
    assert.equal(fit(e.load, gb), "good", `${gb} GB: ${e.id}`);
  }
  assert.equal(fit(12, 8), "no");
});

test("search and files read Hugging Face's answers", async () => {
  const pages = {
    "/api/models": [{ id: "a/B-GGUF", pipeline_tag: "text-generation", tags: ["license:mit"], downloads: 5 }, { id: "a/img", pipeline_tag: "text-to-image", tags: [] }, { id: "x/g", gated: "manual", pipeline_tag: "text-generation" }],
    "/api/models/a/B-GGUF/tree/main": [{ path: "B-Q4_K_M.gguf", size: 9, lfs: { oid: "1" } }, { path: "B-UD-IQ2_M.gguf", size: 5, lfs: { oid: "2" } }, { path: "mmproj-F16.gguf", size: 1, lfs: { oid: "3" } }, { path: "README.md", size: 1 }],
  };
  const fetchImpl = async (u) => ({ ok: true, json: async () => pages[new URL(u).pathname] });
  assert.deepEqual((await searchHub("b", { fetchImpl })).map((m) => [m.repo, m.name, m.licence]), [["a/B-GGUF", "B", "mit"]]);
  const f = await hubFiles("a/B-GGUF", { fetchImpl });
  assert.deepEqual(f.files.map((x) => x.quant), ["UD-IQ2_M", "Q4_K_M"]);
  assert.equal(f.mmproj.file, "mmproj-F16.gguf");
  await assert.rejects(hubFiles("../../etc", { fetchImpl }), /not a Hugging Face/);
});

test("a downloaded model is listed, used, saved as the brain and removed", async () => {
  const s = await server(), dir = tmp(), started = [];
  const catalog = [{ id: "m1", name: "M One", repo: "a/b", load: 1, minGB: 8, smart: 3, fast: 3, files: [{ file: "m.gguf", size: DATA.length, sha256: SHA }] }];
  const engine = { url: "http://127.0.0.1:1/v1", model: null, async start(bin, m) { started.push(m.file); this.model = m; this.state = "ready"; }, stop() { this.model = null; } };
  const b = new Brains({ dir, memGB: 16, catalog, engine, supported: true, fetchImpl: (_, o) => fetch(s.url, o) });
  b.getRuntime = async () => {};
  b.binary = () => "/bin/echo";
  b.install("m1");
  assert.equal(b.list().models[0].state, "downloading");
  assert.equal(await b.jobs.get("m1").done, true);
  assert.equal(b.list().models[0].installed, true);
  await b.use("m1");
  assert.equal(b.list().models[0].running, "ready");
  const rt = { cfg: { file: join(dir, "config.json"), providers: [{ name: "x", baseUrl: "http://x" }], agent: {} } };
  savePick(rt, b, "m1");
  const saved = JSON.parse(readFileSync(rt.cfg.file, "utf8"));
  assert.equal(saved.agent.provider, "on-this-mac");
  assert.deepEqual(saved.providers.map((p) => p.name), ["x", "on-this-mac"]);
  assert.equal(pickedBrain(rt), "m1");
  b.remove("m1");
  assert.equal(b.list().models[0].installed, false);
  s.close();
  assert.equal(totalSize(catalog[0]), DATA.length);
});
