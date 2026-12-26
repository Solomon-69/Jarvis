// How fast do the hands answer what they see, with no AI in between? A page of our own in Safari: a target that jumps 30 times, a pattern of
// lights that grows from 3 to 12, a colour that changes five times, forty words for two piles. Needs the installed helper and a free Mac.
//   node bench/reflex/run.mjs [jump] [pattern] [signal] [sort]
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { NativeExecutor } from "../../src/executor/native.js";
import { fastStep } from "../../src/fast/steps.js";
const PORT = 8790, APP = "com.apple.Safari", nap = (ms) => new Promise((r) => setTimeout(r, ms)), html = readFileSync(new URL("page.html", import.meta.url));
let state = null;
const server = createServer((q, r) => { if (q.method === "POST") { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => { state = JSON.parse(b); r.end(); }); } else r.end(html); }).listen(PORT, "127.0.0.1");
const x = new NativeExecutor({}, process.env.REFLEX_LOG ? console.log : () => {}), engine = { x }, opts = { target: async (t) => t, on: async () => {} };
const games = process.argv.slice(2).length ? process.argv.slice(2) : ["jump", "pattern", "signal", "sort"];
for (const game of games) {
  state = null; await x.go(APP, `http://127.0.0.1:${PORT}/?${Date.now()}#${game}`, { newTab: game === games[0] }); await nap(1100);
  await x.frame(APP); const at = await field(), t = Date.now(); let said; // pixels of the picture, which has two for each point on this screen
  const p = (px, py) => [Math.round(at.x + (px - 450) * at.k), Math.round(at.top + py * at.k)], box = (px, py, w, h) => [...p(px, py), Math.round(w * at.k), Math.round(h * at.k)];
  try {
    if (game === "jump") said = await fastStep(engine, APP, { follow: p(450, 240), times: 31 }, opts);
    if (game === "pattern") said = await fastStep(engine, APP, { watch: box(0, 0, 900, 480), press: true, times: 10 }, opts);
    if (game === "sort") said = await fastStep(engine, APP, { each: box(300, 100, 300, 90), press: { "red|orange|yellow|pink": p(320, 340), else: p(580, 340) }, times: 40 }, opts);
    if (game === "signal") await x.click(APP, p(450, 240));
    if (game === "signal") for (let i = 0; i < 5; i++) said = await fastStep(engine, APP, { when: p(450, 240) }, opts);
  } catch (e) { said = `failed: ${e.message}`; }
  await nap(400); console.log(game, JSON.stringify(state), `${((Date.now() - t) / 1000).toFixed(1)} s`, said);
}
/** Where the field of the page is in the picture: 500 points above the word "ready", which stands in the middle under it. */
async function field() { const w = await x.op("window", { app: APP }, 3000), k = x.lastSize(APP).width / w.width, s = await x.screenText(APP), r = s.text.find((l) => /^ready$/i.test(l.text.trim())); if (!r) throw new Error("the page is not there"); return { k, x: r.x + r.width / 2, top: r.y - 502 * k }; }
await x.key(APP, "cmd+w"); server.close(); process.exit();
