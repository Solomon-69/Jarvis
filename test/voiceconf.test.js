import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanVoice, describeVoice, offered, macVoice, paceNote, speechConfig, voiceName, voiceState } from "../src/agent/voiceconf.js";

test("the voices of this Mac are offered; ids, names in any language, speakers and genders resolve", () => {
  assert.deepEqual(offered().map((x) => x.id), ["aurora", "willow", "lumen", "iris", "river", "atlas", "spark", "cedar"]);
  assert.deepEqual(cleanVoice({ name: "kore", pace: "slow" }), { name: "aurora", pace: "slow" });
  assert.deepEqual(cleanVoice({ name: "雪松" }), { name: "cedar" });
  assert.deepEqual(cleanVoice({ name: "寰宇的声音" }), { name: "atlas" });
  assert.deepEqual(cleanVoice({ name: "Atlas" }), { name: "atlas" });
  assert.deepEqual(cleanVoice({ name: "男声" }), { name: "river" }, "a male voice while on the female default");
  assert.deepEqual(cleanVoice({ name: "male" }, "river"), { name: "atlas" }, "another male voice than the current one");
  assert.deepEqual(cleanVoice({ name: "女声" }, "river"), { name: "aurora" });
  assert.deepEqual(cleanVoice({ name: "female" }), { name: "willow" }, "on the default, another female voice");
  assert.throws(() => cleanVoice({ name: "远山" }), /voice must be one of/);
  assert.throws(() => cleanVoice({ name: "Siri" }), /voice must be one of/);
  assert.throws(() => cleanVoice({ pace: "very" }), /pace must be one of/);
  assert.equal(cleanVoice({ name: "default", pace: "normal" }), null);
  assert.equal(voiceName("默认"), "");
});

test("each voice is a macOS one, per language; Gemini Live gets its own speaker", () => {
  assert.equal(macVoice({ name: "atlas" }), "Daniel");
  assert.equal(macVoice({}), "Samantha", "the default the apps show is the one that speaks");
  assert.equal(macVoice({}, true), "Tingting");
  assert.deepEqual(speechConfig({ name: "river" }), { speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Puck" } } } });
  assert.match(paceNote({ pace: "slow" }), /slowly/);
  assert.equal(paceNote({}), "");
  assert.equal(describeVoice("cedar"), "雪松（男声，本机，稳重）");
  assert.equal(describeVoice("", false), "Aurora (female, on this Mac, calm)");
});

test("GET /agent/voice lists the offered voices with name, gender and provider; the default is checked when none was picked", () => {
  const s = voiceState({});
  assert.equal(s.name, "aurora");
  assert.equal(s.voices.length, 8);
  assert.deepEqual(s.voices.find((x) => x.name === "cedar"), { name: "cedar", label: { en: "Cedar", "zh-Hans": "雪松", "zh-Hant": "雪松" }, style: { en: "Steady", "zh-Hans": "稳重", "zh-Hant": "穩重" }, gender: "male", provider: "mac" });
  assert.equal(voiceState({ voice: { name: "willow" } }).name, "willow");
});
