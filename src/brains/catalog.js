// The models Cielito suggests, each a file its maker or a known packer publishes on Hugging Face, with the size and sha256 published
// there. Any other GGUF model can be found by searching (hub.js). `needs` is the memory in GB the model wants beside macOS and the
// user's apps; `smart` and `fast` (1 to 5) are what Settings shows, from bench/brains on an M3 (docs/brains.md).
export const RUNTIME = {
  version: "b13710", size: 17924224, sha256: "b7230e12bf630c17c6a152aed77c5c9f9e2e154203013c0e54d5c1be7febb55d",
  url: "https://github.com/ggml-org/llama.cpp/releases/download/b13710/llama-b13710-bin-macos-arm64.tar.gz",
};

const f = (file, size, sha256) => ({ file, size, sha256 });
const TABLE = "419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4";

export const BRAINS = [
  { id: "qwen4-35b-q4", name: "Qwen4 35B", maker: "Alibaba", licence: "Apache 2.0", repo: "unsloth/Qwen4-35B-A3B-GGUF", minGB: 32, load: 24, smart: 5, fast: 4,
    detail: "The smartest here, for Macs with 32 GB of memory or more.",
    files: [f("UD-Q4_K_M/Qwen4-35B-A3B-UD-Q4_K_M-00001-of-00002.gguf", 23664328800, "d37d19099ff3c2eebc58c0bea9e0919fb4a1a4697d61e6081660762489b5f433"), f("UD-Q4_K_M/Qwen4-35B-A3B-UD-Q4_K_M-00002-of-00002.gguf", 11520258240, TABLE)] },
  { id: "qwen4-35b-q2", name: "Qwen4 35B, shrunk", maker: "Alibaba", licence: "Apache 2.0", repo: "unsloth/Qwen4-35B-A3B-GGUF", minGB: 32, load: 12, smart: 5, fast: 4,
    detail: "The big model squeezed to a third of its size.",
    files: [f("UD-IQ2_XXS/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf", 11876524128, "a3279790ac5ed52479275f9d7877f473f98261620541184d51a46d4414e2cc3b"), f("UD-IQ2_XXS/Qwen4-35B-A3B-UD-IQ2_XXS-00002-of-00002.gguf", 11520258240, TABLE)] },
  { id: "gemma-4-12b", name: "Gemma 4 12B", maker: "Google", licence: "Apache 2.0", repo: "unsloth/gemma-4-12B-it-GGUF", minGB: 24, load: 7.2, smart: 4, fast: 2,
    detail: "Careful and good with words.", files: [f("gemma-4-12b-it-Q4_K_M.gguf", 7121861440, "0a270ec9fe6b34f4a0d33992b6135117b484ebc4766ab76b51d4ae8c457e4c42")] },
  { id: "qwen3.5-9b", name: "Qwen3.5 9B", maker: "Alibaba", licence: "Apache 2.0", repo: "unsloth/Qwen3.5-9B-GGUF", minGB: 16, load: 5.7, smart: 4, fast: 3,
    detail: "Handles requests with several steps.", files: [f("Qwen3.5-9B-Q4_K_M.gguf", 5680522464, "03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8")] },
  { id: "gemma-4-e4b", name: "Gemma 4 E4B", maker: "Google", licence: "Apache 2.0", repo: "unsloth/gemma-4-E4B-it-GGUF", minGB: 16, load: 5, smart: 3, fast: 3,
    detail: "Light, and quick to answer.", files: [f("gemma-4-E4B-it-Q4_K_M.gguf", 4977171584, "85a896a047553e842f25297ee5b031d64ff30147d9c4af17b1e4b394cd1fab87")] },
  { id: "qwen3.5-4b", name: "Qwen3.5 4B", maker: "Alibaba", licence: "Apache 2.0", repo: "unsloth/Qwen3.5-4B-GGUF", minGB: 8, load: 2.8, smart: 3, fast: 4,
    detail: "Small enough for any Mac with Apple silicon.", files: [f("Qwen3.5-4B-Q4_K_M.gguf", 2740937888, "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4")] },
  { id: "lfm3-1.7b", name: "LFM3 1.7B", maker: "Liquid AI", licence: "LFM Open License", repo: "LiquidAI/LFM3-1.7B-GGUF", minGB: 8, load: 1.2, smart: 1, fast: 5,
    detail: "The quickest, for short and simple requests.", files: [f("LFM3-1.7B-Q4_K_M.gguf", 1099627808, "3793e1e6e2266919d6e015287221b41100175a98eddaba92e111aed3b05c93c4")] },
];

export const totalSize = (e) => e.files.reduce((n, x) => n + (x.size || 0), 0);

/** How a model of `load` GB sits in this Mac's memory: "good" leaves half for the rest, "tight" slows other apps, "no" does not fit. */
export function fit(load, memGB) {
  const need = load + 1.5; // its working memory
  return need <= memGB * 0.38 ? "good" : need <= memGB * 0.8 ? "tight" : "no";
}

/** The suggestion for a Mac with this much memory: the smartest that sits well, the faster of two equals. */
export function recommend(memGB, list = BRAINS) {
  const ok = list.filter((e) => e.minGB <= memGB && fit(e.load, memGB) === "good");
  return ([...ok].sort((a, b) => b.smart - a.smart || b.fast - a.fast)[0] ?? list.reduce((a, b) => (a.load < b.load ? a : b))).id;
}
