// The key times of a run as PolyTrack writes them down: five lists (up, right, down, left, reset) of the milliseconds at which that key changes,
// each as a count and the steps between, packed with zlib, in letters that are safe in an address.
import { deflateSync, inflateSync } from "node:zlib";

export const KEYS = ["up", "right", "down", "left", "reset"];

/** {up: [ms, ...], right, ...}: the key goes down at the first number, up at the second, and so on. */
export function readRecording(text) {
  const b = inflateSync(Buffer.from(text, "base64url")), out = {};
  let i = 0;
  for (const key of KEYS) {
    const n = b.readUIntLE(i, 3), list = [];
    i += 3;
    for (let k = 0, at = 0; k < n; k++, i += 3) list.push(at += b.readUIntLE(i, 3));
    out[key] = list;
  }
  return out;
}

export function writeRecording(toggles) {
  const parts = [];
  const put = (n) => { const b = Buffer.alloc(3); b.writeUIntLE(n, 0, 3); parts.push(b); };
  for (const key of KEYS) { const l = toggles[key] ?? []; put(l.length); l.forEach((t, k) => put(k ? t - l[k - 1] : t)); }
  return deflateSync(Buffer.concat(parts), { level: 9 }).toString("base64url");
}
