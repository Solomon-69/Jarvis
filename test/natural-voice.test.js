import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NaturalVoice, pieces } from "../src/voice/natural.js";
import { toPcm } from "../src/voice/natural-worker.js";

test("a line is spoken sentence by sentence, short ones together", () => {
  assert.deepEqual(pieces("Done. Your three trips are in a new document. Lisbon and Oslo overlap in March."), ["Done. Your three trips are in a new document.", "Lisbon and Oslo overlap in March."]);
  assert.deepEqual(pieces("Okay"), ["Okay"]);
});

test("44.1 kHz samples become 24 kHz PCM16 of the same length and level", () => {
  const pcm = toPcm(new Float32Array(44100).fill(0.5), 44100);
  assert.equal(pcm.length, 48000);
  assert.equal(pcm.readInt16LE(24000), Math.round(0.5 * 32767));
});

test("a failed worker is an error, and the next line starts a new one", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nv-")), worker = join(dir, "w.mjs");
  writeFileSync(worker, `process.on("message", (m) => { if (m.load) return process.send({ id: m.id }); if (m.say.text === "die") process.exit(1); process.send({ id: m.id, pcm: Buffer.from(m.say.text) }); });`);
  const v = new NaturalVoice({ voices: { dir, runtimeDir: () => dir }, worker });
  assert.equal(String(await v.synthesize("hi")), "hi");
  await assert.rejects(v.synthesize("die"), /stopped/);
  assert.equal(String(await v.synthesize("again")), "again");
  v.stop();
});
