// The same search with several threads, each with its own copy of the game's physics. At low priority: the Mac stays free for the person at it.
import { availableParallelism, setPriority } from "node:os";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { evaluate, keep } from "./crew.js";
import { drive } from "./drive.js";
import { readRecording } from "./polytrack/recording.js";
import { load } from "./polytrack/study.js";
import { openTrack } from "./polytrack/physics.js";

/** {evaluate, keep, close} for search.js. `members`: threads; three leave most of an eight-core Mac free. */
export async function openTeam({ dir, track, line, members = Math.max(1, Math.min(3, availableParallelism() - 4)) }) {
  setPriority(10);
  const threads = await Promise.all(Array.from({ length: members }, () => new Promise((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { dir, track, line } });
    w.once("message", () => ok(w)); w.once("error", no);
  })));
  const ask = (w, m) => new Promise((ok, no) => { const bad = (e) => no(e); w.once("error", bad); w.once("message", (r) => { w.off("error", bad); ok(r); }); w.postMessage(m); });
  const share = async (what, list, job) => { // every member takes each n-th; back in the old order
    const parts = await Promise.all(threads.map((w, k) => { const some = list.filter((_, i) => i % members === k); return some.length ? ask(w, { what, some, job }) : []; }));
    return parts;
  };
  return {
    evaluate: async (beam, job) => (await share("evaluate", beam.map((n, i) => [i, n]), job)).flat(),
    keep: async (chosen, job) => { const parts = await share("keep", chosen, job); return chosen.map((_, i) => parts[i % members][Math.floor(i / members)]); },
    close: () => Promise.all(threads.map((w) => w.terminate())),
  };
}

if (!isMainThread && workerData?.track) {
  const { dir, track, line } = workerData, about = load(dir, track), known = new Set();
  const fresh = async () => {
    const car = await openTrack(dir, about), start = car.save();
    car.know(known);
    for (const r of known.size ? [] : about.recordings) { drive(car, readRecording(r), { from: start, limit: line.at(-1).ms * 2 }); car.grown(); } // which parts of the memory a drive uses
    return car;
  };
  let car = await fresh();
  parentPort.postMessage("ready");
  parentPort.on("message", async ({ what, some, job }) => {
    for (let again = 0; ; again++) {
      try { return parentPort.postMessage((what === "keep" ? keep : evaluate)(car, line, some, job)); } catch (e) {
        if (again >= 8 || !/memory|unreachable|table/.test(String(e?.message))) throw e;
        car.known().forEach((p) => known.add(p)); // a copy lacked a part and the physics fell over: a new one that knows it
        try { car.grown(); car.known().forEach((p) => known.add(p)); } catch { /* it fell over for good */ }
        car = await fresh();
      }
    }
  });
}
