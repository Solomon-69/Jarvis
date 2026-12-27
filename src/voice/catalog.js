// Local voice input models: the sherpa-onnx runtime that runs them (its Node addon, from npm: the JS
// wrapper plus this platform's native package) and the built-in model catalog. Every archive is pinned
// by URL and checksum. The runtime runs inside the service's voice worker, so recognition stays on
// 127.0.0.1 and nothing listens on the network. A model folder is recognised by its files, so a user's
// own sherpa-onnx streaming model works too.

import { CHIP_FILES, CHIP_SIZE, chipEar, PRINT_FILES, PRINT_SIZE } from "./chip-model.js";

const RELEASE = "https://github.com/k2-fsa/sherpa-onnx/releases/download";
const NPM = "https://registry.npmjs.org";
// npm's mainland China mirror serves the same tarballs (the pinned sha512 is checked either way): the origin
// measured about 320 KB/s from Hangzhou, the mirror about 16 MB/s.
const NPM_MIRROR = "https://registry.npmmirror.com";
export const RUNTIME_VERSION = "2.0.4";

const PACKAGES = {
  "sherpa-onnx-node": { size: 75280, sha512: "VAwp1vsgjFH7k9OyLiAldKujzEGW7fUqXxBLgYfxIA4nQoJL5sHbpuMA+xfT0bo6XIIlOMPQUMTHaVR96++BhA==" },
  "sherpa-onnx-darwin-arm64": { size: 36968201, sha512: "s4NckU2HXB+cdWVELMnSGcTEzPUXB4lHGipESIuCWnUdsLWE68YmGuxczykgaWqci5uHFp2Szd19YRcjsSAv4Q==" },
  "sherpa-onnx-darwin-x64": { size: 40578989, sha512: "5xy7EAeHETMxumpvH9XVNCu6ObK9SuSdqgYUoU73Ov3POAh7VM0axUGjPrfenRrdfkoomcs2jaTg48NvHama1Q==" },
  "sherpa-onnx-win-x64": { size: 24531005, sha512: "Lf1A2KpglbuiGpGDZYmZmsCmo52VzpKJD/3UU2ZGbva1vx2SdrOy6regSTJEJ5+qLS+eyJTYZ6O78gwWNFPR3g==" },
};

/** The npm packages that make up the runtime here (wrapper first), or null on a platform without one. */
export function runtimeFor(platform = process.platform, arch = process.arch) {
  const native = `sherpa-onnx-${platform === "win32" ? "win" : platform}-${arch}`;
  if (!PACKAGES[native]) return null;
  const pkgs = ["sherpa-onnx-node", native].map((name) => {
    const path = `/${name}/-/${name}-${RUNTIME_VERSION}.tgz`;
    return { name, url: NPM + path, mirrors: [NPM_MIRROR + path], ...PACKAGES[name] };
  });
  // Silero VAD cuts the audio into utterances for the whole-utterance (offline) models.
  pkgs.push({ name: "silero_vad.onnx", raw: true, url: `${RELEASE}/asr-models/silero_vad.onnx`, size: 643854,
    sha256: "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6" });
  return { id: `sherpa-onnx-${RUNTIME_VERSION}`, packages: pkgs, size: pkgs.reduce((n, p) => n + p.size, 0) };
}

/**
 * Built-in models, the ones to try first at the top. `engine` says how one runs (detect.js): "online" streams words as the user talks;
 * the others decode each utterance once the user pauses. `words` is how many of 100 were right and `delay` how many seconds a
 * sentence of five took (none for a streaming model), measured on an M3 with 2 threads over 37 recordings of real phone calls
 * (PolyAI/minds14) in the model's first language of English and Chinese; docs/voice-models.md has every figure. accuracy and speed are the
 * same in 1-5 steps for older apps. `badge` is the card's highlight, `detail` its line (the apps translate both); `brand` names the
 * maker's mark (app resources Brands/<brand>.png).
 */
const EU = ["en", "fr", "es", "bg", "hr", "cs", "da", "nl", "et", "fi", "de", "el", "hu", "it", "lv", "lt", "mt", "pl", "pt", "ro", "ru", "sk", "sl", "sv", "uk"];
/** On a Mac with Apple's chip: it runs on the Neural Engine, so the processor stays free (measured 26 Dec 2026: half the time and an eighth of the processor work). */
const CHIP = { id: "parakeet-ultra", engine: "neural", name: "Parakeet Ultra", badge: "Best on this Mac", recommended: true,
  languages: EU, punctuation: true, accuracy: 5, speed: 5, words: 94, delay: 0.1, brand: "nvidia",
  detail: "Runs on this Mac's own AI chip: the fewest mistakes, and next to no wait. 25 European languages.",
  files: [...CHIP_FILES, ...PRINT_FILES], size: CHIP_SIZE + PRINT_SIZE };

/** The models of this computer: the one for the chip first where there is one, and then it is the one to recommend. */
export const modelsHere = (ear = chipEar()) => (ear ? [CHIP, ...MODELS.map((m) => ({ ...m, recommended: false }))] : MODELS);

export const MODELS = [
  { id: "parakeet-tdt-0.6b-v3", engine: "nemo-transducer", name: "Parakeet v3", badge: "Best for European languages", recommended: true,
    languages: EU, punctuation: true, accuracy: 4, speed: 5, words: 91, delay: 0.2, brand: "nvidia",
    detail: "NVIDIA's model for 25 European languages. It finds which one you speak by itself.",
    url: `${RELEASE}/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2`,
    size: 488140948, sha256: "45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d" },
  { id: "parakeet-unified-en-0.6b", engine: "nemo-transducer", name: "Parakeet Unified", badge: "Most accurate in English",
    languages: ["en"], punctuation: true, accuracy: 5, speed: 5, words: 94, delay: 0.2, brand: "nvidia",
    detail: "NVIDIA's newest English model. Very few mistakes, and hardly any wait.",
    url: `${RELEASE}/asr-models/sherpa-onnx-nemo-parakeet-unified-en-0.6b-int8-non-streaming.tar.bz2`,
    size: 501143838, sha256: "b27b56caa981ab573c6768ba1fb54a00775b34634ac69d8950059f0b3f790eeb" },
  { id: "parakeet-110m-en", engine: "nemo-transducer", name: "Parakeet 110M", badge: "Fastest in English",
    languages: ["en"], punctuation: true, accuracy: 4, speed: 5, words: 91, delay: 0.1, brand: "nvidia",
    detail: "Small, and nearly as accurate as models five times its size.",
    url: `${RELEASE}/asr-models/sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8.tar.bz2`,
    size: 108035095, sha256: "f628312e9fdf8686374cb01a69425c41732529d540860311f16f37cbc32cfe9b" },
  { id: "nemotron-asr-0.6b", engine: "online", name: "Nemotron Speech", badge: "Live in 35 languages",
    languages: ["en", "fr", "es", "de", "it", "ar", "ja", "ko", "pt", "ru", "hi", "zh", "vi", "he", "nl", "cs", "da", "pl", "no", "sv", "th", "tr", "bg", "el", "et", "fi", "hr", "hu", "lt", "lv", "ro", "sk", "uk", "mt", "sl"], punctuation: true, accuracy: 4, speed: 5, words: 87, brand: "nvidia",
    detail: "Words appear as you talk, in whichever of its languages you speak.",
    url: `${RELEASE}/asr-models/sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-560ms-int8-2026-06-11.tar.bz2`,
    size: 475271763, sha256: "c6bf5e0df765f9d5b43bc9e0536d4b4b3e7d40bdf5ecf13e45f134c51c05ae3a" },
  { id: "x-asr-zh-en", engine: "online", name: "X-ASR live", badge: "Best for Chinese and English",
    languages: ["zh", "en"], punctuation: true, accuracy: 4, speed: 5, words: 92, brand: "k2-fsa",
    detail: "Words appear as you talk, with both languages mixed in one sentence.",
    url: `${RELEASE}/asr-models/sherpa-onnx-x-asr-160ms-streaming-zipformer-transducer-zh-en-punct-int8-2026-06-05.tar.bz2`,
    size: 133898007, sha256: "8a6fca056e1a342546edd78be4d50274e2c01898e7b8ae8fc336f6410319c399" },
  { id: "x-asr-zh-en-offline", engine: "transducer-offline", name: "X-ASR", badge: "Fast and accurate",
    languages: ["zh", "en"], punctuation: true, accuracy: 5, speed: 5, words: 91, delay: 0.1, brand: "k2-fsa",
    detail: "Chinese and English mixed, a whole sentence at a time. Light on memory.",
    url: `${RELEASE}/asr-models/sherpa-onnx-x-asr-zipformer-transducer-zh-en-punct-int8-2026-06-03.tar.bz2`,
    size: 136396739, sha256: "5d02c36d7b44e886b7c8f0d8e051f8713acab96c264bb6ef9e718be39a6a2224" },
  { id: "kroko-en", engine: "online", name: "Kroko English", badge: "Small and live",
    languages: ["en"], punctuation: true, accuracy: 4, speed: 5, words: 90, brand: "k2-fsa",
    detail: "Words appear as you talk, from the smallest download here.",
    url: `${RELEASE}/asr-models/sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06.tar.bz2`,
    size: 57267600, sha256: "c8676e5ff9ac2a85296e53ee0fd4d5fb1db6770e7a7647166eeafe349ade6834" },
  { id: "kroko-fr", engine: "online", name: "Kroko French", badge: "Small and live",
    languages: ["fr"], punctuation: true, accuracy: 4, speed: 5, brand: "k2-fsa",
    detail: "Words appear as you talk. As accurate in French as models eight times its size.",
    url: `${RELEASE}/asr-models/sherpa-onnx-streaming-zipformer-fr-kroko-2025-08-06.tar.bz2`,
    size: 57220361, sha256: "e6ffd3dc43725cd6c8137b05c739f15607d0df946b9b90eb141e10059efca024" },
  { id: "kroko-es", engine: "online", name: "Kroko Spanish", badge: "Small and live",
    languages: ["es"], punctuation: true, accuracy: 4, speed: 5, brand: "k2-fsa",
    detail: "Words appear as you talk. As accurate in Spanish as models four times its size.",
    url: `${RELEASE}/asr-models/sherpa-onnx-streaming-zipformer-es-kroko-2025-08-06.tar.bz2`,
    size: 124394665, sha256: "31b2230a95d23290b308b393da930015a4b2105cb3abb9367aed35f7fcf29cf1" },
  { id: "conformer-en-de-es-fr", engine: "nemo-transducer", name: "FastConformer", badge: "Four languages, small",
    languages: ["en", "fr", "es", "de"], punctuation: true, accuracy: 3, speed: 5, words: 88, delay: 0.1, brand: "nvidia",
    detail: "English, French, Spanish and German in a small download.",
    url: `${RELEASE}/asr-models/sherpa-onnx-nemo-fast-conformer-transducer-en-de-es-fr-14288-int8.tar.bz2`,
    size: 106902947, sha256: "69416bd0845a8c1e78a110e7a6434fcf94af0c0c905d4d4d288e42d7b013af74" },
  { id: "qwen3-asr-0.6b", engine: "qwen3-asr", name: "Qwen3-ASR", badge: "Knows your vocabulary",
    languages: ["zh", "en", "yue", "ja", "ko"], punctuation: true, accuracy: 5, speed: 4, words: 94, delay: 1, brand: "qwen", vocabulary: true,
    detail: "Uses your own list of names and terms. Needs about 2 GB of memory.",
    url: `${RELEASE}/asr-models/sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25.tar.bz2`,
    size: 878702423, sha256: "393f8a14e2f5fb96746aaab342997a40641001fbd5bf9592a080a8329178ee96" },
  { id: "sense-voice", engine: "sense-voice", name: "SenseVoice Small", badge: "Five Asian languages and English",
    languages: ["zh", "en", "yue", "ja", "ko"], punctuation: true, accuracy: 4, speed: 5, words: 81, delay: 0.1, brand: "funaudiollm",
    detail: "Made for Chinese, Cantonese, Japanese and Korean.",
    url: `${RELEASE}/asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09.tar.bz2`,
    size: 165783878, sha256: "7305f7905bfcf77fa0b39388a313f3da35c68d971661a65475b56fb2162c8e63" },
  { id: "whisper-turbo", engine: "whisper", name: "Whisper large-v3 turbo", badge: "Most languages",
    languages: ["mul"], punctuation: true, accuracy: 5, speed: 1, words: 92, delay: 4.6, brand: "openai",
    detail: "OpenAI's open model. Accurate, but slow on a Mac without a fan.",
    url: `${RELEASE}/asr-models/sherpa-onnx-whisper-turbo.tar.bz2`,
    size: 563790207, sha256: "b11acbbcd660b44a8e0df33724feb5aaa709cf65668f2823d59f656312544f22" },
  { id: "whisper-base", engine: "whisper", name: "Whisper base", badge: null,
    languages: ["mul"], punctuation: true, accuracy: 3, speed: 4, words: 85, delay: 0.5, brand: "openai",
    detail: "A small Whisper, for languages the others do not know.",
    url: `${RELEASE}/asr-models/sherpa-onnx-whisper-base.tar.bz2`,
    size: 207557382, sha256: "911b2083efd7c0dca2ac3b358b75222660dc09fb716d64fbfc417ba6c99ff3de" },
  { id: "zipformer-zh-14m", engine: "online", name: "Zipformer Chinese 14M", badge: "Smallest for Chinese",
    languages: ["zh"], punctuation: false, accuracy: 3, speed: 5, words: 66, brand: "k2-fsa",
    detail: "Small and live, for Chinese only.",
    url: `${RELEASE}/asr-models/sherpa-onnx-streaming-zipformer-zh-14M-2023-02-23.tar.bz2`,
    size: 74004050, sha256: "2cbd71b640d9c37d3784f29367333a4577b0398b62e9deeed418170b081cba8b" },
];

export { detectModel } from "./detect.js";
