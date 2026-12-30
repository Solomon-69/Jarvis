#!/usr/bin/env node
// rehearse.mjs [--minutes 6] [--out <folder>]: Jarvis's own 2048 player on the real page in a browser without a window. Shows where it loses the board (a picture
// of each such moment) and how far it comes; the seconds are not those of Safari.
import { writeFileSync, mkdirSync } from "node:fs";
import { openPage } from "../../src/games/racing/browser.js"; import { playTiles, readBoard } from "../../src/games/tiles/player.js";
const opt = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, out = opt("out", "/tmp/tiles"), end = Date.now() + Number(opt("minutes", 6)) * 60_000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
const g = await openPage("https://play2048.co", { width: 1400, height: 900 }), codes = { left: 37, up: 38, right: 39, down: 40 }; await sleep(6000);
const click = async (x, y) => { for (const type of ["mousePressed", "mouseReleased"]) await g.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); await sleep(900); };
await click(929, 603); await click(860, 24); // "Reject All" in the cookie box, the welcome box away
let cells = null, n = 0, lost = 0, big = 0;
const x = { capture: async () => ({ png: await g.picture() }), key: async (_, w) => { const K = `Arrow${w[0].toUpperCase()}${w.slice(1)}`; for (const type of ["keyDown", "keyUp"]) await g.send("Input.dispatchKeyEvent", { type, key: K, code: K, windowsVirtualKeyCode: codes[w] }); },
  figures: async () => { writeFileSync(`${out}/read-${++lost}.png`, await g.picture()); writeFileSync(`${out}/read-${lost}.json`, JSON.stringify({ n, cells: cells?.map((v) => (v ? 2 ** v : 0)) })); return null; } };
const t0 = Date.now(); let last = t0, slow = 0;
for (let k = 0; k < 40 && Date.now() < end; k++) {
  const r = await playTiles(x, "page", { stop: () => Date.now() > end, say: (_, c) => { n++; cells = c; const now = Date.now(); if (now - last > 600) slow++; last = now; const b = 2 ** Math.max(...c); if (b > big) { big = b; if (b >= 256) console.log(`${b} after ${n} moves, ${((now - t0) / 1000).toFixed(0)} s, ${slow} slow moves`); } } });
  if (r.over || r.stopped) { console.log(r.over ? "over" : "time is up"); break; }
  writeFileSync(`${out}/stop-${k}.png`, await g.picture()); console.log(`stopped: ${JSON.stringify({ ...r, cells: undefined })} at ${n} moves`);
  await g.run(`[...document.querySelectorAll("button")].find((b) => /keep going/i.test(b.textContent))?.click()`); await sleep(1500);
}
console.log(`${n} moves, ${((Date.now() - t0) / n).toFixed(0)} ms each, biggest ${big}, ${slow} slow moves, numbers read ${lost} times`); await g.close(); process.exit(0);
