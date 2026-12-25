import { test } from "node:test";
import assert from "node:assert/strict";
import { SpokenLines } from "../src/agent/tts.js";
import { synthesize, wavSamples, RATE } from "../src/agent/mac-voice.js";
import { VoiceOut } from "../src/agent/voiceout.js";
import { writeFileSync } from "node:fs";

// A RunManager stand-in: one run, the voice channel, a synthesizer that records what it was asked to say.
function harness({ live = false, speak = true, synth, voice } = {}) {
  const cast = [];
  const runs = { runs: new Map([["r1", { instruction: "打开计算器", speak, live }]]), rt: { cfg: { agent: { voice } } }, cast: (ev) => cast.push(ev) };
  runs.voice = new VoiceOut({ cast: (ev) => cast.push(ev), runOf: () => null });
  const said = [];
  const make = async (text, o) => { said.push({ text, ...o }); return synth ? synth() : Buffer.from("AAAA", "base64"); };
  return { lines: new SpokenLines(runs, { synth: make }), cast, said };
}

test("a line is synthesized on this Mac in the picked voice, and plays as voice events", async () => {
  const { lines, cast, said } = harness({ voice: { name: "atlas", pace: "slow" } });
  await lines.say("r1", "好的，正在打开计算器");
  await lines.say("r1", "Opening it now");
  assert.deepEqual(said.map((x) => [x.voice, x.pace]), [["Reed (Chinese (China mainland))", "slow"], ["Daniel", "slow"]]);
  assert.deepEqual(cast.map((e) => [e.gen, e.text ?? e.audio]), [[1, "好的，正在打开计算器"], [1, "AAAA"], [2, "Opening it now"], [2, "AAAA"]]);
});

test("a long line is sent in half-second pieces", async () => {
  const { lines, cast } = harness({ synth: () => Buffer.alloc(RATE * 2 + 10) });
  await lines.say("r1", "x");
  assert.deepEqual(cast.filter((e) => e.audio).map((e) => Buffer.from(e.audio, "base64").length), [RATE, RATE, 10]);
});

test("only runs that asked for voice and have no live voice of their own speak", () => {
  assert.equal(harness().lines.wants("r1"), true);
  assert.equal(harness({ live: true }).lines.wants("r1"), false);
  assert.equal(harness({ speak: false }).lines.wants("r1"), false);
});

test("a voice that cannot be made stays silent and tells the app once", async () => {
  const { lines, cast } = harness({ synth: () => { throw new Error("no voice"); } });
  await lines.say("r1", "one");
  await lines.say("r1", "two");
  assert.deepEqual(cast, [{ type: "voice", run_id: "r1", error: "speech_failed" }]);
});

test("a final event of a voiced run speaks the answer cut for speech", async () => {
  const { lines, said } = harness();
  lines.observe({ type: "final", run_id: "r1", ok: true, text: "**结果** 是 5499。" });
  await lines.queues.get("r1");
  assert.equal(said.at(-1).text, "结果 是 5499。");
});

test("a preview returns the voice's whole sample", async () => {
  const { lines, said } = harness();
  assert.deepEqual(await lines.preview("iris"), { audio: "AAAA", rate: RATE });
  assert.equal(said[0].voice, "Tessa");
  assert.deepEqual(await harness({ synth: () => { throw new Error("x"); } }).lines.preview("iris"), { error: "speech_failed" });
});

test("a live run's words without audio are spoken without casting the words again, only when the app wants voice", async () => {
  const { lines, cast, said } = harness({ live: true });
  await lines.unvoiced("r1", "计算结果是 5,499。", 7);
  assert.equal(said[0].text, "计算结果是 5,499。");
  assert.deepEqual(cast.map((e) => [e.gen, e.text ?? e.audio]), [[7, "AAAA"]], "only the audio, under the live generation's number");
  const quiet = harness({ live: true, speak: false });
  await quiet.lines.unvoiced("r1", "不出声");
  assert.equal(quiet.said.length, 0);
});

test("a line that only repeats the one before would be muted, so it is not made", async () => {
  const { lines, said } = harness();
  for (let i = 0; i < 3; i++) await lines.say("r1", "好的，按你说的改");
  assert.equal(said.length, 1);
  await lines.say("r1", "还在处理，请稍等");
  await lines.say("r1", "好的，按你说的改");
  assert.equal(said.length, 3, "a line said again after another one is heard, so it is spoken");
});

test("the text goes to `say` on stdin, never as an argument, and the WAV file's samples come back", async () => {
  const wav = Buffer.concat([Buffer.from("RIFF\0\0\0\0WAVEJUNK\x02\0\0\0xxdata\x04\0\0\0", "latin1"), Buffer.from([1, 2, 3, 4])]);
  let got;
  const pcm = await synthesize("-o /tmp/evil", { voice: "Daniel", pace: "fast" }, async (args, text) => { got = { args, text }; writeFileSync(args[args.indexOf("-o") + 1], wav); });
  assert.deepEqual([...pcm], [1, 2, 3, 4]);
  assert.equal(got.text, "-o /tmp/evil");
  assert.ok(!got.args.includes("-o /tmp/evil"));
  assert.deepEqual(got.args.slice(0, 4), ["-v", "Daniel", "-r", "230"]);
  assert.throws(() => wavSamples(Buffer.from("nope")), /not a WAV/);
});

test("the natural voice speaks each language as itself, is asked twice, and the Mac's own voice never steps in for it", async () => {
  const asked = [], { lines, cast, said } = harness();
  let failing = true;
  lines.natural = { state: () => ({ supported: true, installed: true }), speaks: () => true, stop() {}, synthesize: async (text, o) => { asked.push(o.lang); if (failing) { failing = false; throw new Error("gone"); } return Buffer.alloc(4); } };
  await lines.speak("r1", "The note is open in Notes.");
  await lines.speak("r1", "La note est dans le dossier.");
  await lines.speak("r1", "La nota está en el documento.");
  assert.deepEqual(asked, ["en", "en", "fr", "es"]);
  assert.equal(said.length, 0);
  assert.ok(cast.length > 0);
});

test("without the natural voices a line starts their download and stays silent", async () => {
  let fetched = 0;
  const { lines, cast, said } = harness();
  lines.natural = { state: () => ({ supported: true, installed: false }), install: () => { fetched++; }, speaks: () => false };
  await lines.speak("r1", "Notes is open.");
  assert.deepEqual([fetched, said.length, cast.length], [1, 0, 0]);
});
