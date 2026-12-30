// What PolyTrack itself shows every visitor, read once per track and kept: the shape of the track, the game's own physics and the key times of the
// fastest runs (the game's "Watch" button). One list and one replay request for each track, as a visitor makes them; nothing is ever sent up.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { openPage } from "../browser.js";

export const PAGE = "https://www.kodub.com/apps/polytrack";
const HOST = "https://app-polytrack.kodub.com", SCORES = /(?:^|\.)(?:vps\.kodub\.com|api\.pt-backend\.com)$/;
const CREATE = 3, INIT = 0, GHOSTS = 3, REST_MS = 1500;
export const home = () => process.env.JARVIS_RACING_DIR ?? join(homedir(), "Library/Caches/Jarvis/racing/polytrack");
export const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Typed arrays do not travel as JSON.
const PACK = `(m) => JSON.stringify(m, (k, v) => ArrayBuffer.isView(v) ? { f32: Array.from(v) } : v)`;
export const unpack = (text) => JSON.parse(text, (k, v) => (v && Array.isArray(v.f32) ? Float32Array.from(v.f32) : v));
const BEFORE = `(() => { const W = window.Worker; window.__sent = []; window.Worker = class extends W { postMessage(m, ...r) { if (typeof m?.messageType === "number" && [0, 3].includes(m.messageType)) window.__sent.push(m); return super.postMessage(m, ...r); } }; })()`;

/** Nothing may go up to the lists of best times from here. */
export const refuse = (r) => SCORES.test(new URL(r.url).hostname) && r.method !== "GET";

export async function version() {
  const html = await (await fetch(PAGE)).text(), m = /app-polytrack\.kodub\.com\/([\w.-]+)\//.exec(html);
  if (!m) throw new Error("the page of PolyTrack looks different; its version is not to be found");
  return m[1];
}

export const load = (dir, name) => { const f = join(dir, "tracks", `${slug(name)}.json`); return existsSync(f) ? unpack(readFileSync(f, "utf8")) : null; };

/** The physics files and the tracks `names` on the disk, in the folder that is returned. */
export async function study(names, { say = () => {} } = {}) {
  const v = await version(), dir = join(home(), v), base = `${HOST}/${v}/`;
  mkdirSync(join(dir, "tracks"), { recursive: true });
  for (const [file, path] of [["worker.js", "simulation_worker.bundle.js"], ["physics.js", "lib/polytrack_physics.js"], ["physics.wasm", "polytrack_physics.wasm"]]) {
    if (existsSync(join(dir, file))) continue;
    const r = await fetch(base + path);
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    writeFileSync(join(dir, file), Buffer.from(await r.arrayBuffer()));
  }
  const missing = names.filter((n) => !load(dir, n));
  if (!missing.length && existsSync(join(dir, "init.json"))) return dir;
  const page = await openPage(base, { before: BEFORE, refuse });
  const press = (text, where = "button") => page.until(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(where)})].filter((b) => b.offsetParent && !b.disabled).find((b) => b.innerText.replace(/\\s+/g, " ").trim().startsWith(${JSON.stringify(text)})); b?.click(); return !!b; })()`);
  try {
    await page.until(`window.__sent.some((m) => m.messageType === ${CREATE})`);
    writeFileSync(join(dir, "init.json"), await page.run(`(${PACK})(window.__sent.find((m) => m.messageType === ${INIT}))`));
    await pause(REST_MS); // the first picture fades in
    await press("Exit");
    for (const name of missing) {
      say(name);
      await press(`${name} `);
      await page.until(`document.querySelectorAll("button.main").length >= ${GHOSTS}`);
      await page.run(`window.__sent.length = 0`);
      const times = await page.run(`(() => { const rows = [...document.querySelectorAll("button.main")].slice(0, ${GHOSTS}); rows.forEach((b) => b.click()); return rows.map((b) => /(\\d+):(\\d+)\\.(\\d+)/.exec(b.innerText).slice(1).reduce((s, n, i) => (i === 0 ? n * 60 : i === 1 ? (s + +n) * 1000 : s + +n), 0)); })()`);
      await pause(300);
      await press("Watch");
      await page.until(`window.__sent.filter((m) => m.messageType === ${CREATE} && m.carRecording).length >= ${GHOSTS}`);
      const cars = unpack(await page.run(`(${PACK})(window.__sent.filter((m) => m.messageType === ${CREATE}))`));
      const { trackData, mountainVertices, mountainOffset } = cars[0];
      const recordings = [...new Set(cars.map((c) => c.carRecording).filter(Boolean))];
      const track = { name, id: createHash("sha256").update(trackData).digest("hex").slice(0, 16), trackData, mountainVertices: { f32: [...mountainVertices] }, mountainOffset, best: times, recordings };
      writeFileSync(join(dir, "tracks", `${slug(name)}.json`), JSON.stringify(track));
      if (name === missing.at(-1)) break; // the way back is only needed for a next track
      await pause(REST_MS);
      await press("Back"); // to the list of times
      await page.until(`[...document.querySelectorAll("button.main, button.play")].some((b) => b.offsetParent) || /Official tracks/.test(document.body.innerText)`);
      await pause(REST_MS); // no hurry, one visitor
      if (!(await page.run(`/Official tracks/.test(document.body.innerText)`))) { await press("Back"); await page.until(`/Official tracks/.test(document.body.innerText)`); await pause(REST_MS); }
    }
  } finally { await page.close(); }
  return dir;
}
