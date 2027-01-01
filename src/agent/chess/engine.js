// The chess engine every Mac has inside its Chess app works out the moves: free, without internet and the same on every Mac.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PROGRAM = "/System/Applications/Chess.app/Contents/Resources/sjeng.ChessEngine", EXTRA_MS = 8000, CLOCK = 2300;

/** One engine for one game: start(fen), best(seconds) → "e2e4" (played on its own board too), tell("e7e5"), stop(). */
export function openEngine({ run = spawn, program = PROGRAM } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "jarvis-chess-")); // it writes down what it learned, and breaks off where it may not write
  const p = run(program, [], { cwd, stdio: ["pipe", "pipe", "ignore"] });
  let text = "", wake = null, gone = null;
  p.stdout.setEncoding?.("utf8");
  p.stdout.on("data", (d) => { text += d; wake?.(); });
  p.on("error", (e) => { gone = e.message; wake?.(); });
  p.on("exit", () => { gone ??= "it ended"; wake?.(); rmSync(cwd, { recursive: true, force: true }); });
  p.stdin.on?.("error", () => {});
  const say = (...l) => { if (!gone) p.stdin.write(`${l.join("\n")}\n`); };
  say("xboard", "protover 2");
  return {
    start(fen) { say("new", "force", `setboard ${fen}`); },
    tell(move) { say("force", move); },
    async best(seconds = 1) {
      text = "";
      say("level 0 1 0", `time ${Math.round(seconds * CLOCK)}`, "go"); // "st 1" is not obeyed: it thought 5 s; its clock is (measured: 30 s left, 1.3 s a move)
      const end = Date.now() + seconds * 1000 + EXTRA_MS;
      for (;;) {
        const move = /^move ([a-h][1-8][a-h][1-8][qrbn]?)/m.exec(text)?.[1];
        if (move) return move;
        if (gone || Date.now() > end) throw new Error(gone ? `the chess engine is not there: ${gone}` : "the chess engine found no move");
        await new Promise((ok) => { const t = setTimeout(ok, 200); wake = () => { clearTimeout(t); ok(); }; });
      }
    },
    stop() { say("quit"); const t = setTimeout(() => p.kill?.("SIGKILL"), 500); t.unref?.(); },
  };
}
