// The Mac's own speech synthesizer, as audio: `say` writes a WAV file in a private temporary folder and this module
// returns its samples (PCM16, mono, 24 kHz), so nothing plays here and nothing leaves the computer. The text goes in
// on stdin, never as an argument. voiceconf.js names the voice for each catalog entry and language.
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const RATE = 24000;
const TIMEOUT_MS = 30_000;
const WORDS_PER_MINUTE = { slow: 150, normal: 185, fast: 230 };

/** The samples of a WAV file: the body of its "data" chunk. */
export function wavSamples(buf) {
  if (buf.length < 12 || buf.toString("latin1", 0, 4) !== "RIFF") throw new Error("not a WAV file");
  for (let at = 12; at + 8 <= buf.length;) {
    const size = buf.readUInt32LE(at + 4);
    if (buf.toString("latin1", at, at + 4) === "data") return buf.subarray(at + 8, Math.min(buf.length, at + 8 + size));
    at += 8 + size + (size % 2);
  }
  throw new Error("the WAV file has no samples");
}

const runSay = (args, text) => new Promise((ok, fail) => {
  const p = spawn("/usr/bin/say", args, { stdio: ["pipe", "ignore", "pipe"], timeout: TIMEOUT_MS });
  let err = "";
  p.stderr.on("data", (d) => { err += d; });
  p.on("error", fail);
  p.on("close", (code) => (code === 0 ? ok() : fail(new Error(`say ended with ${code}: ${err.trim().slice(0, 200)}`))));
  p.stdin.on("error", () => { /* say ended early: close reports why */ });
  p.stdin.end(text);
});

/** Speaks `text` in the macOS voice `voice` ("" for the system's own) and resolves its samples. */
export async function synthesize(text, { voice = "", pace = "normal" } = {}, say = runSay) {
  const dir = await mkdtemp(join(tmpdir(), "open-skydive-voice-"));
  const file = join(dir, "line.wav");
  const args = [...(voice ? ["-v", voice] : []), "-r", String(WORDS_PER_MINUTE[pace] ?? WORDS_PER_MINUTE.normal),
    "-o", file, "--file-format=WAVE", `--data-format=LEI16@${RATE}`, "-f", "-"];
  try {
    await say(args, text);
    return wavSamples(await readFile(file));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
