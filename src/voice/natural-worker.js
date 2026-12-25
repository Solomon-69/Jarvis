// The child process that speaks (natural.js): loads Supertonic once, then turns each text into PCM16 mono at 24 kHz.
//   {id, load: {runtime, dir}} -> {id}      {id, say: {text, sid, speed, lang}} -> {id, pcm} | {id, error}
import { createRequire } from "node:module";
import { join } from "node:path";

const RATE = 24000, STEPS = 5;
let sherpa = null, tts = null;

function load({ runtime, dir }) {
  sherpa = createRequire(join(runtime, "node_modules", "cielito-voice.cjs"))("sherpa-onnx-node");
  const at = (f) => join(dir, f);
  tts = new sherpa.OfflineTts({ maxNumSentences: 1, model: { numThreads: 4, provider: "cpu", debug: false, supertonic: {
    durationPredictor: at("duration_predictor.int8.onnx"), textEncoder: at("text_encoder.int8.onnx"), vectorEstimator: at("vector_estimator.int8.onnx"),
    vocoder: at("vocoder.int8.onnx"), ttsJson: at("tts.json"), unicodeIndexer: at("unicode_indexer.bin"), voiceStyle: at("voice.bin") } } });
}

/** Float samples at `from` Hz as PCM16 at 24 kHz; averaging over each step keeps the high end from folding back. */
export function toPcm(samples, from) {
  const step = from / RATE, out = Buffer.alloc(Math.floor(samples.length / step) * 2);
  for (let i = 0; i < out.length / 2; i++) {
    const a = i * step, b = Math.min(samples.length, a + step);
    let sum = 0, weight = 0;
    for (let j = Math.floor(a); j < b; j++) { const w = Math.min(j + 1, b) - Math.max(j, a); sum += samples[j] * w; weight += w; }
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, weight ? sum / weight : 0)) * 32767), i * 2);
  }
  return out;
}

process.on("message", async ({ id, load: l, say }) => {
  try {
    if (l) { load(l); return process.send({ id }); }
    const generationConfig = new sherpa.GenerationConfig({ sid: say.sid, numSteps: STEPS, speed: say.speed, extra: { lang: say.lang } });
    const a = await tts.generateAsync({ text: say.text, generationConfig, enableExternalBuffer: false });
    process.send({ id, pcm: toPcm(a.samples, a.sampleRate) });
  } catch (e) { process.send({ id, error: e.message }); }
});
process.on("disconnect", () => process.exit(0));
