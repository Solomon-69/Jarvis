// `npm test`: every test/*.test.js through node --test. The files are listed here because Windows
// shells do not expand globs and Node 20's --test takes none, and a bare `node --test` would also
// run the live e2e scripts in this folder. Extra arguments go to node --test.
// All test subprocesses share a per-run temporary directory that is removed on exit or signal so
// individual tests calling mkdtempSync(join(tmpdir(), "osd-...")) never leak into the host TMPDIR.
// They get an empty home folder in it too: a test that listed the real Desktop made macOS ask for permission and then hung (28 Dec 2026).
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const extra = process.argv.slice(2);
const hasExplicitFiles = extra.some((a) => !a.startsWith("-") && (a.endsWith(".test.js") || a.endsWith(".test.mjs")));
const files = hasExplicitFiles
  ? []
  : readdirSync(here).filter((f) => f.endsWith(".test.js")).sort().map((f) => join(here, f));

const runTmp = realpathSync(mkdtempSync(join(tmpdir(), "osd-test-run-")));
const home = join(runTmp, "home");
for (const d of ["Desktop", "Documents", "Downloads"]) mkdirSync(join(home, d), { recursive: true });
const cleanup = () => {
  try {
    rmSync(runTmp, { recursive: true, force: true });
  } catch {}
};

const child = spawn(process.execPath, ["--test", ...extra, ...files], {
  stdio: "inherit",
  env: { ...process.env, HOME: home, USERPROFILE: home, OPENSKYDIVE_INSTANT: "0", OPENSKYDIVE_ROUTINES: "0", TMPDIR: runTmp, TMP: runTmp, TEMP: runTmp },
});

const onSignal = (sig) => {
  try {
    child.kill(sig);
  } catch {}
  cleanup();
  process.exit(sig === "SIGINT" ? 130 : sig === "SIGHUP" ? 129 : 143);
};
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, onSignal);

child.on("exit", (code, signal) => {
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.off(sig, onSignal);
  cleanup();
  if (signal) process.exit(signal === "SIGINT" ? 130 : signal === "SIGHUP" ? 129 : 143);
  process.exit(code ?? 1);
});
