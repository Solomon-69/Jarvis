// How surely and how fast the app hears its name: recordings made here with this Mac's voices (never played), through the app's own ear.
//   node bench/listening/run.js        about a minute; every kind of recording at the same time
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const app = (f) => fileURLToPath(new URL(`../../app/Sources/OpenSkydive/${f}.swift`, import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "listening-")), exe = join(dir, "ear");
const sh = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const ff = (...a) => sh("/opt/homebrew/bin/ffmpeg", ["-v", "error", "-y", ...a]);
const seconds = (f) => Number(sh("/opt/homebrew/bin/ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]));
const VOICES = ["Samantha", "Daniel", "Karen", "Moira", "Rishi", "Thomas"], CALLS = ["Jarvis.", "Hey Jarvis."];
const TALK = ["I went to the market yesterday and bought some apples.", "Can you believe the weather this week?", "Hey, what are we having for dinner tonight?", "The service in that restaurant was very slow.",
  "Okay, let us start with the first chapter.", "She left the jar on the table, just as she said.", "Open the window please, it is hot in here.", "Play the next song, I like this one better.", "He is moving to Paris in the spring."];

let made = 0;
function say(voice, text, gain = 1) {
  const f = join(dir, `${made++}`);
  sh("/usr/bin/say", ["-v", voice, "-o", `${f}.aiff`, text]);
  ff("-i", `${f}.aiff`, "-af", `silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,volume=${gain}`, "-ar", "16000", "-ac", "1", `${f}.wav`);
  return `${f}.wav`;
}

/** Puts clips one after another with `gap` seconds of a quiet room, or `noise` under everything; returns the file and when each clip ends. */
function tape(name, clips, { gap = 3.2, noise = 0.0006 } = {}) {
  const at = [], args = [], mix = [];
  let t = 3;
  clips.forEach((c, i) => { args.push("-i", c.file); mix.push(`[${i}]adelay=${Math.round(t * 1000)}[a${i}]`); t += seconds(c.file); at.push({ ...c, end: t }); t += c.gap ?? gap; });
  const out = join(dir, `${name}.wav`), n = clips.length;
  ff(...args, "-f", "lavfi", "-i", `anoisesrc=color=pink:amplitude=${noise}:duration=${t}:sample_rate=16000`, "-filter_complex", `${mix.join(";")};${clips.map((_, i) => `[a${i}]`).join("")}[${n}]amix=inputs=${n + 1}:normalize=0`, "-ac", "1", "-ar", "16000", out);
  return { name, out, at };
}

function listen({ name, out, at }) {
  return new Promise((ok) => {
    const p = spawn(exe, [out]); let heard = "", why = "";
    p.stdout.on("data", (d) => heard += d); p.stderr.on("data", (d) => why += d);
    p.on("close", () => {
      const hits = heard.trim().split("\n").filter(Boolean).map(Number), calls = at.filter((c) => c.call);
      const found = calls.map((c) => hits.find((h) => h > c.end - 1.2 && h < c.end + 2.5)), late = calls.map((c, i) => found[i] - c.end).filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
      ok({ name, calls: calls.length, heard: found.filter((v) => v !== undefined).length, wrong: hits.filter((h) => !found.includes(h)).length, mid: late[late.length >> 1], worst: late.at(-1),
        missed: calls.filter((_, i) => found[i] === undefined).map((c) => c.what), why: why.trim().split("\n")[0] });
    });
  });
}

try {
  sh("xcrun", ["swiftc", "-O", "-parse-as-library", "-target", "arm64-apple-macos26.0", app("WakePhrase"), app("WakeEar"), app("AppleASR"), fileURLToPath(new URL("ear.swift", import.meta.url)), "-o", exe]);
  const each = (gain) => VOICES.flatMap((v) => CALLS.map((c) => ({ file: say(v, c, gain), call: true, what: `${v}: ${c}` })));
  const talk = (v) => TALK.map((t) => ({ file: say(v, t), what: t }));
  const plain = each(1), chat = talk("Karen");
  const between = VOICES.slice(0, 5).flatMap((v, i) => [{ ...chat[i], gap: 0.7 }, { ...plain[2 * i + (i % 2)], what: `after talk, ${plain[2 * i + (i % 2)].what}` }]);
  const tapes = [tape("quiet room", plain), tape("far away", each(0.12)), tape("noisy room", plain, { noise: 0.02 }), tape("in the middle of talk", between), tape("talk without the name", [...chat, ...talk("Daniel")], { gap: 1.2 })];
  const rows = await Promise.all(tapes.map(listen));
  for (const r of rows) console.log(`${r.name.padEnd(22)} heard ${r.heard} of ${r.calls}, woke for nothing ${r.wrong}${r.calls ? `, ${r.mid?.toFixed(2)} s after the name (slowest ${r.worst?.toFixed(2)})` : ""}${r.missed.length ? `  missed: ${r.missed.join("; ")}` : ""}${r.why ? `  ${r.why}` : ""}`);
} finally { rmSync(dir, { recursive: true, force: true }); }
