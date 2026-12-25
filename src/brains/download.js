// Downloads one model file of several GB: into <file>.part, so an interrupted one never looks finished, and on from where it
// stopped the next time. The sha256 Hugging Face publishes for the file is checked over the whole file before it is used.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";

const STALL_MS = 60_000; // no bytes for this long: the source stalled
const RETRIES = 5;

const sizeOf = (f) => (existsSync(f) ? statSync(f).size : 0);

async function hashOf(file, hash) {
  if (existsSync(file)) for await (const c of createReadStream(file, { highWaterMark: 1 << 22 })) hash.update(c);
  return hash;
}

/** One request, from byte `from` on. Resolves when the server's answer ends. */
async function stretch({ url, part, from, hash, signal, onBytes, fetchImpl, stallMs }) {
  const ctl = new AbortController();
  const cancel = () => ctl.abort();
  signal?.addEventListener("abort", cancel, { once: true });
  let stalled = false;
  const watch = () => setTimeout(() => { stalled = true; ctl.abort(); }, stallMs);
  let timer = watch();
  let out;
  try {
    const res = await fetchImpl(url, { signal: ctl.signal, redirect: "follow", headers: from ? { range: `bytes=${from}-` } : {} });
    if (!res.ok || !res.body) throw Object.assign(new Error(`download failed: HTTP ${res.status}`), { final: res.status >= 400 && res.status < 500 && res.status !== 429 });
    if (from && res.status !== 206) throw Object.assign(new Error("the server cannot continue a download"), { restart: true });
    out = createWriteStream(part, { flags: from ? "a" : "w" });
    const failed = new Promise((_, reject) => out.on("error", (e) => reject(Object.assign(e, { final: true })))); // a full disk
    failed.catch(() => {});
    for await (const chunk of res.body) {
      clearTimeout(timer);
      timer = watch();
      hash.update(chunk);
      if (!out.write(chunk)) await Promise.race([new Promise((r) => out.once("drain", r)), failed]);
      onBytes(chunk.length);
    }
    await Promise.race([new Promise((r) => out.end(r)), failed]);
  } catch (e) {
    if (out && !out.destroyed) await new Promise((r) => out.end(r)).catch(() => {});
    throw stalled ? new Error("the download stalled") : e;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

/** Saves `url` as `dest`; onProgress(received, total). A cancel keeps the part, so the next start goes on from it. */
export async function fetchModel(url, dest, { sha256, size = 0, signal, onProgress = () => {}, fetchImpl = fetch, stallMs = STALL_MS, waitMs = 1500 } = {}) {
  mkdirSync(dirname(dest), { recursive: true });
  const part = `${dest}.part`;
  if (size && sizeOf(part) > size) rmSync(part, { force: true });
  let hash = await hashOf(part, createHash("sha256"));
  let received = sizeOf(part);
  for (let tries = 0; !size || received < size; ) {
    const before = received;
    if (signal?.aborted) throw signal.reason ?? new Error("cancelled");
    try {
      await stretch({ url, part, from: received, hash, signal, fetchImpl, stallMs, onBytes: (n) => { received += n; onProgress(received, size); } });
      if (!size) break;
      if (received < size) throw new Error("the connection closed early");
    } catch (e) {
      if (signal?.aborted || e.final) throw e;
      if (received > before) tries = 0;
      if (++tries >= RETRIES) throw e;
      if (e.restart) rmSync(part, { force: true });
      // What reached the disk decides where to go on, not what was counted.
      received = sizeOf(part);
      hash = await hashOf(part, createHash("sha256"));
      await new Promise((r) => setTimeout(r, waitMs * tries));
    }
  }
  const digest = hash.digest("hex");
  if (sha256 && digest !== sha256.toLowerCase()) {
    rmSync(part, { force: true });
    throw new Error("the downloaded file is damaged; try again");
  }
  renameSync(part, dest);
  return { bytes: received, sha256: digest };
}
