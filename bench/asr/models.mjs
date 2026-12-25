// Measures one voice model: words wrong per 100 and how many times faster than speech it runs, over recordings with known words.
//   cd <work dir with clips.json: [{lang, wav (16 kHz mono), ref}]>
//   VOICE_RUNTIME=<state dir>/voice/runtime/sherpa-onnx-<version> node bench/asr/models.mjs <id> <archive url> <engine|-> <langs, comma separated>
// The clips of docs/voice-models.md are PolyAI/minds14 (train split, rows 40 on: 5 en-US, 5 en-GB, 9 each of fr-FR, es-ES, zh-CN).
import { createRequire } from "node:module"; import { readFileSync, existsSync, mkdirSync, rmSync, appendFileSync } from "node:fs"; import { execFileSync } from "node:child_process"; import { join } from "node:path";
import { detectModel } from "../../src/voice/detect.js";
const sherpa = createRequire(process.env.VOICE_RUNTIME + "/node_modules/x.cjs")("sherpa-onnx-node");
const clips = JSON.parse(readFileSync("clips.json", "utf8"));
const norm = (s, l) => { s = s.toLowerCase().normalize("NFKC").replace(/[’']/g, l === "en" ? "" : " ").replace(/[^\p{L}\p{N}\s]/gu, " "); return l === "zh" ? [...s.replace(/\s/g, "")] : s.split(/\s+/).filter(Boolean); };
const dist = (a, b) => { let p = b.map((_, i) => i + 1); p.unshift(0); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; };
export function run(id, dir, engine, langs, modelConfigOf) {
  const d = modelConfigOf ? modelConfigOf(dir) : detectModel(dir, engine); if (!d) return console.log(id, "NOT DETECTED");
  const common = { featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { ...d.modelConfig, numThreads: 2, provider: "cpu", debug: 0 } };
  const t0 = Date.now(), rec = d.mode === "offline" ? new sherpa.OfflineRecognizer(common) : new sherpa.OnlineRecognizer({ ...common, enableEndpoint: false }), load = Date.now() - t0;
  const E = {}, N = {}; let ms = 0, sec = 0, sample = "";
  for (const c of clips.filter((x) => langs.includes(x.lang))) {
    const w = sherpa.readWave(c.wav), s = rec.createStream(), t = Date.now(); s.acceptWaveform({ samples: w.samples, sampleRate: w.sampleRate });
    if (d.mode === "offline") rec.decode(s); else { s.acceptWaveform({ samples: new Float32Array(16000), sampleRate: 16000 }); s.inputFinished(); while (rec.isReady(s)) rec.decode(s); }
    ms += Date.now() - t; sec += w.samples.length / w.sampleRate; const text = rec.getResult(s).text, r = norm(c.ref, c.lang);
    E[c.lang] = (E[c.lang] ?? 0) + dist(r, norm(text, c.lang)); N[c.lang] = (N[c.lang] ?? 0) + r.length; if (c.lang === langs[0]) sample = text;
  }
  const out = { id, load, x: Math.round(sec * 1000 / ms), err: Object.fromEntries(Object.keys(E).map((l) => [l, Math.round(100 * E[l] / N[l])])), sample: sample.slice(0, 90) };
  appendFileSync("results.jsonl", JSON.stringify(out) + "\n"); console.log(JSON.stringify(out));
}
const [, , id, url, engine, langs] = process.argv, dir = "m/" + id; mkdirSync(dir, { recursive: true });
if (!existsSync(dir + "/.ok")) { execFileSync("curl", ["-sSfL", "-o", dir + "/a.tar.bz2", url]); console.log(id, "sha", execFileSync("shasum", ["-a", "256", dir + "/a.tar.bz2"]).toString().slice(0, 64)); execFileSync("tar", ["xjf", dir + "/a.tar.bz2", "-C", dir]); rmSync(dir + "/a.tar.bz2"); execFileSync("touch", [dir + "/.ok"]); }
const omni = (dir) => { const f = execFileSync("find", [dir, "-name", "*.onnx"]).toString().trim().split("\n"), t = execFileSync("find", [dir, "-name", "tokens.txt"]).toString().trim(); return { mode: "offline", modelConfig: { omnilingual: { model: f.find((x) => /int8/.test(x)) ?? f[0] }, tokens: t } }; };
run(id, dir, engine === "-" ? null : engine, langs.split(","), engine === "omni" ? omni : null);
