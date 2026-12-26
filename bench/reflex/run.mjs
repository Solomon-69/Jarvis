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
const x = new NativeExecutor({}, () => {}), engine = { x }, opts = { target: async (t) => t, on: async () => {} };
const games = process.argv.slice(2).length ? process.argv.slice(2) : ["jump", "pattern", "signal", "sort"];
for (const game of games) {
  state = null; await x.go(APP, `http://127.0.0.1:${PORT}/?${Date.now()}#${game}`, { newTab: game === games[0] }); await nap(1100);
  await x.frame(APP); const { width } = x.lastSize(APP), mid = Math.round(width / 2), t = Date.now(); let said;
  const top = await field(); // where the field begins in the picture: found in the window's tree
  try {
    if (game === "jump") said = await fastStep(engine, APP, { follow: [mid, top + 240], times: 31 }, opts);
    if (game === "pattern") said = await fastStep(engine, APP, { watch: [mid - 450, top, 900, 480], press: true, times: 10 }, opts);
    if (game === "sort") said = await fastStep(engine, APP, { each: [mid - 150, top + 100, 300, 90], press: { "red|orange|yellow|pink": [mid - 130, top + 340], else: [mid + 130, top + 340] }, times: 40 }, opts);
    if (game === "signal") { said = ""; for (let i = 0; i < 5; i++) said = await fastStep(engine, APP, { when: [mid, top + 240] }, opts); }
  } catch (e) { said = `failed: ${e.message}`; }
  await nap(400); console.log(game, JSON.stringify(state), `${((Date.now() - t) / 1000).toFixed(1)} s`, said);
}
/** The first line of the page: the text under the field, whose place is known. */
async function field() { const s = await x.screenText(APP).catch(() => null), r = s?.text?.find((l) => /^ready$/i.test(l.text.trim())); return r ? Math.round(r.y * (x.lastSize(APP).height / s.height)) - 500 : 110; }
await x.key(APP, "cmd+w"); server.close(); process.exit();
