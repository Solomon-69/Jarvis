// PolyTrack's own physics, run in Node for practice: the files the page serves to every visitor (study.js), 1000 steps for each second of the game,
// the same result every time for the same key times. It never talks to the page or to the game's server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { unpack } from "./study.js";

const INIT = 0, CREATE = 3, BYTES = 227, CAR = 1, HEAD = 4, PAGE = 4096, ROOM = 8 << 20; // the car's number stands before its state

/** One step's outcome, from the bytes the physics leaves behind. */
export function readState(h, p) {
  const v = new DataView(h.buffer, h.byteOffset + p, BYTES - HEAD), flags = h[p + 7], done = !!(flags & 2);
  let i = 8;
  const finish = done ? h[p + 8] | (h[p + 9] << 8) | (h[p + 10] << 16) : null;
  if (done) i += 3;
  const f = (k) => v.getFloat32(i + k, true), at = i + 2;
  const checkpoint = v.getUint16(i, true);
  i = at;
  const pos = [f(0), f(4), f(8)], quat = [f(12), f(16), f(20), f(24)], hits = h[p + i + 28];
  let hit = 0;
  for (let k = 0; k < hits; k++) hit = Math.max(hit, f(29 + 4 * k));
  const wheels = ((flags >> 3) & 1) + ((flags >> 4) & 1) + ((flags >> 5) & 1) + ((flags >> 6) & 1);
  return { ms: h[p] | (h[p + 1] << 8) | (h[p + 2] << 16), kmh: v.getFloat32(3, true), finish, checkpoint, pos, quat, hit, wheels, keys: h[p + i + 29 + 4 * hits + 24 * wheels + 68] };
}

/** The car on `track` (study.js load), at the start. */
export async function openTrack(dir, track) {
  const file = (n) => readFileSync(join(dir, n)), said = [], wasmBinary = file("physics.wasm");
  let core = null, ready;
  const up = new Promise((ok) => { ready = ok; });
  const ctx = vm.createContext({ onmessage: null, addEventListener() {}, location: { href: "" }, console, performance, WebAssembly, TextDecoder, TextEncoder, atob, btoa, URL, setTimeout, clearTimeout, postMessage: (m) => said.push(m), setInterval: () => ready() });
  ctx.self = vm.runInContext("globalThis", ctx);
  ctx.importScripts = () => {
    vm.runInContext(file("physics.js").toString(), ctx);
    const make = vm.runInContext("PolyTrackPhysics", ctx);
    ctx.PolyTrackPhysics = async () => (core = await make({ wasmBinary }));
  };
  vm.runInContext(file("worker.js").toString(), ctx);
  const init = unpack(readFileSync(join(dir, "init.json"), "utf8"));
  ctx.onmessage({ data: { ...init, messageType: INIT, isRealtime: false } });
  ctx.onmessage({ data: { messageType: CREATE, carId: CAR, trackData: track.trackData, mountainVertices: track.mountainVertices, mountainOffset: track.mountainOffset, carRecording: null } });
  await up;
  await new Promise((ok) => setTimeout(ok, 0)); // what came before the physics was ready is worked off now
  core.ccall("free", "void", ["number"], [core.ccall("malloc", "number", ["number"], [ROOM])]); // room now: memory that grows in the middle of a drive is in no copy
  const at = core.ccall("malloc", "number", ["number"], [BYTES]), types = ["number", "boolean", "boolean", "boolean", "boolean", "boolean", "number"];
  core.HEAPU8.fill(0, at, at + BYTES);
  const args = [CAR, false, false, false, false, false, at];
  const hot = new Set();
  const base = core.HEAPU8.slice(), still = Buffer.from(base.buffer);
  let pages = [];
  const car = {
    /** One millisecond with these keys ({up, right, down, left}). */
    step(k) { args[1] = !!k.up; args[2] = !!k.right; args[3] = !!k.down; args[4] = !!k.left; args[5] = !!k.reset; core.ccall("updateCarModel", "void", types, args); },
    state: () => readState(core.HEAPU8, at + HEAD),
    finished: () => (core.HEAPU8[at + HEAD + 7] & 2) !== 0,
    save: () => core.HEAPU8.slice(),
    load(memory) {
      if (!memory.pages) return void core.HEAPU8.set(memory);
      const has = new Set(memory.pages);
      for (const p of memory.pages) if (!hot.has(p)) { hot.add(p); pages = [...pages, p]; } // a copy from another thread
      for (let i = 0; i < memory.pages.length; i++) core.HEAPU8.set(memory.data.subarray(i * PAGE, (i + 1) * PAGE), memory.pages[i] * PAGE);
      for (const p of pages) if (!has.has(p)) core.HEAPU8.set(base.subarray(p * PAGE, (p + 1) * PAGE), p * PAGE);
    },
    /** Looks for parts of the memory that differ from the start and were not known to (270 KB of 24 MB do). True when there are new ones: small copies
     * made or loaded since the last look may be wrong then, and that piece of work has to be done again (a car without a road, 29 Dec 2026). */
    grown() {
      if (core.HEAPU8.length !== base.length) throw new Error("the physics took more memory than was set aside");
      const had = pages.length, sorted = [...pages].sort((a, b) => a - b), now = Buffer.from(core.HEAPU8.buffer), last = base.length / PAGE;
      let from = 0;
      for (const p of [...sorted, last]) { // the stretches between the known parts, each at once
        if (p > from && now.compare(still, from * PAGE, p * PAGE, from * PAGE, p * PAGE) !== 0)
          for (let q = from; q < p; q++) if (now.compare(still, q * PAGE, (q + 1) * PAGE, q * PAGE, (q + 1) * PAGE) !== 0) { hot.add(q); pages = [...pages, q]; }
        from = p + 1;
      }
      return pages.length > had;
    },
    known: () => pages,
    know(more) { for (const p of more) if (!hot.has(p)) { hot.add(p); pages = [...pages, p]; } },
    saveSmall() {
      const data = new Uint8Array(new SharedArrayBuffer(pages.length * PAGE)); // read by the other threads of a search
      for (let i = 0; i < pages.length; i++) data.set(core.HEAPU8.subarray(pages[i] * PAGE, (pages[i] + 1) * PAGE), i * PAGE);
      return { data, pages };
    },
  };
  return car;
}
