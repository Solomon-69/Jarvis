// The files of Parakeet Ultra for the Neural Engine of Apple's chips (Core ML), each pinned by size and checksum at one revision. It is a folder
// of files on Hugging Face and not an archive. Licence CC-BY-4.0: moondream/parakeet-ultra, after NVIDIA's parakeet-tdt-0.6b-v3 (NOTICE.md).
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "https://huggingface.co/FluidInference/parakeet-ultra-coreml/resolve/95eaa59a39d4394f047a4dc5cce480388a60d1b6";
export const CHIP_FILES = [
  ["Decoder.mlmodelc/analytics/coremldata.bin", 243, "fe92b6cfaa012abd5248c0bc877832f19807015abffc60d87b8ccc8ccb48b3b5"],
  ["Decoder.mlmodelc/coremldata.bin", 560, "3b06e66768f0df7e21795f50e2b29300e33eeb1a2579dc42c695279c2d308497"],
  ["Decoder.mlmodelc/model.mil", 13110, "956f600207f88396017ca5c96cfa3acd5bfee60835a5b44b762e033a8fb28955"],
  ["Decoder.mlmodelc/weights/weight.bin", 23604992, "02a0d219f281b9665bc10c8768649403b2eebbbf4b44c627041d948e0de11bb4"],
  ["Encoder.mlmodelc/analytics/coremldata.bin", 243, "d87101d824d6723cf95304da33755c3c60e762663b9ef2b0c4bd0aa166a09a0d"],
  ["Encoder.mlmodelc/coremldata.bin", 514, "397a84a4062f563cbc5f56077c674f09a61d85be5090f61d2f1932afb92ac0fe"],
  ["Encoder.mlmodelc/model.mil", 1002653, "f5d601568a4171d99a314c0fe3f6bc67715da2623732a3fb566e050ea83e5848"],
  ["Encoder.mlmodelc/weights/weight.bin", 594211328, "315ba01f33cadbf601d43ac7f5c86208b7aa75fdaa34705c9869d5abe3521c9b"],
  ["JointDecisionv3.mlmodelc/analytics/coremldata.bin", 243, "68d38ca646aebafa7a9329e2efda50f5767c49e89fdb5f77f212072bb66f97c4"],
  ["JointDecisionv3.mlmodelc/coremldata.bin", 592, "5e3af5a4ce686f6c237cadbd9284e10d333bc0e1546633cd0e430e6194044bc4"],
  ["JointDecisionv3.mlmodelc/model.mil", 11777, "791b3c3cf3eb2079c84623fc880f6bba008d1366e5f8b03e9a8ed8bd4d7194a0"],
  ["JointDecisionv3.mlmodelc/weights/weight.bin", 12642764, "3f310b85b82341c53ec383025ab094a4e462ee1c592e1ad7c6bfe39cff66ca25"],
  ["Preprocessor.mlmodelc/analytics/coremldata.bin", 243, "c9beeb989c8d66f8be11df59bc6df277ec76cee404f6865b46243835ef562f6d"],
  ["Preprocessor.mlmodelc/coremldata.bin", 486, "dbde3f2300842c1fd51ef3ff948a0bcffe65ffd2dca10707f2509f32c1d65b1d"],
  ["Preprocessor.mlmodelc/metadata.json", 2841, "2a98699e22d279dd37fa1d238aeb1c6db1df0d6fad687775324157689d8f3acf"],
  ["Preprocessor.mlmodelc/model.mil", 28181, "4b8518a956450fec57f06c2a21bdffc26973f7f1fa6842fb38fe917f896b6b93"],
  ["Preprocessor.mlmodelc/weights/weight.bin", 491072, "129b76e3aeafa8afa3ea76d995b964b145fe83700d579f6ff42c4c38fa0968ea"],
  ["config.json", 414, "965c69bf500c7be18958df6438dc1ba897721690ae412937ca7c91e28cec1870"],
  ["parakeet_vocab.json", 151122, "7ec60e05f1b24480736ec0eed40900f4626bce1fa9a60fd700ec7e2a59198735"],
].map(([path, size, sha256]) => ({ path, size, sha256, url: `${BASE}/${path}` }));
export const CHIP_SIZE = 632163378;

// Tells voices apart (whose.js): CAM++, 7 million parameters. Lies in the same folder; a Mac that has the speech model already gets it by itself.
// Licence of the original: github.com/modelscope/FunASR (MODEL_LICENSE: free to use, with its name kept; NOTICE.md).
const PRINT_BASE = "https://huggingface.co/FluidInference/campplus-coreml/resolve/f316edbc70d9023a94aaf8965538aba4330dc28e";
export const PRINT_FILES = [
  ["CamPlusPlus_v2.mlmodelc/analytics/coremldata.bin", 243, "d0c5e0bf34974549ebc42431a49122d5cc05222a750a864ae53b9d9f625e0d5a"],
  ["CamPlusPlus_v2.mlmodelc/coremldata.bin", 411, "6412f16c728165dfbefce470359665ab94e3c0b7784d25febdd58faed035edab"],
  ["CamPlusPlus_v2.mlmodelc/metadata.json", 2325, "5378d1a66538cd6be3ca20400667c2dfdf01911f3c71aa21ef95a34633a1276c"],
  ["CamPlusPlus_v2.mlmodelc/model.mil", 833242, "6f0506e4e7f01a0f8cf68bb9ba5f02f75ed2184b7d79c4264db3b1a734cb0e2a"],
  ["CamPlusPlus_v2.mlmodelc/weights/weight.bin", 27670272, "3e5bafbc3d3faa94aff8c72afd22ffae97ce31d87ce70c000585e055cd776c18"],
  ["CamPlusPreprocessor_v2.mlmodelc/analytics/coremldata.bin", 243, "79a870e41d4cb1681d8a6d971f6df7958c06b7532ff5dfe7a6d554a5c18a775d"],
  ["CamPlusPreprocessor_v2.mlmodelc/coremldata.bin", 384, "a455197a14ef8f53a4ef8bc10a0b255660c124618b0c256b8b158896c3bb0e3d"],
  ["CamPlusPreprocessor_v2.mlmodelc/metadata.json", 1902, "b429e84df33fc4f5e6c621144b6c9a478130c1dafa8b289d8e3b2e519eecaeb9"],
  ["CamPlusPreprocessor_v2.mlmodelc/model.mil", 5101, "5361a74b04fc56879ed8cc46dba654658d5b6e409b789c862e4edd5e223d453a"],
  ["CamPlusPreprocessor_v2.mlmodelc/weights/weight.bin", 904832, "24c77ee75e17819622b3a69eeaccd57c6f6f05b0f5747c807a6540f032d3f1fb"],
].map(([path, size, sha256]) => ({ path, size, sha256, url: `${PRINT_BASE}/${path}` }));
export const PRINT_SIZE = 29418955;
export const hasPrintModel = (dir) => PRINT_FILES.every((f) => existsSync(join(dir, f.path)));

/** Whether the folder holds the model whole. */
export const hasChipModel = (dir) => CHIP_FILES.every((f) => existsSync(join(dir, f.path)));

const HERE = dirname(fileURLToPath(import.meta.url));
/** The program that runs it (ear/): in the app this service is part of, else the build of this repository. Null where there is none. */
export function chipEar({ platform = process.platform, arch = process.arch, env = process.env, exists = existsSync } = {}) {
  if (platform !== "darwin" || arch !== "arm64") return null;
  return [env.JARVIS_EAR, join(HERE, "../../../../Helpers/JarvisEar"), "/Applications/Jarvis.app/Contents/Helpers/JarvisEar", join(HERE, "../../ear/.build/release/JarvisEar")].find((p) => p && exists(p)) ?? null;
}
