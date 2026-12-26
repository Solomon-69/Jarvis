// Lists (pop-ups) of a long form in Safari, most of them outside the part of the page on screen: are they opened and chosen from, and how
// long does each take? The form of 26 Dec 2026 lost five of five that way. Needs the installed helper and a free Mac.
//   node bench/lists/run.mjs
import { createServer } from "node:http";
import { NativeExecutor } from "../../src/executor/native.js";
import { readLine } from "../../src/fast/slim.js";
const PORT = 8791, APP = "com.apple.Safari", N = 14, nap = (ms) => new Promise((r) => setTimeout(r, ms)), OPTIONS = ["Choose", "Bus", "Train", "Car", "On foot"];
const html = `<!doctype html><meta charset=utf8><title>Lists</title><style>body{font:16px system-ui;max-width:640px;margin:30px auto}p{margin:26px 0}</style><h1>Lists</h1>${Array.from({ length: N }, (_, i) => `<p><label>List ${i + 1}<br><select id=s${i}>${OPTIONS.map((o) => `<option>${o}`).join("")}</select></label><p><label>Note ${i + 1}<br><input></label>`).join("")}<script>addEventListener("change",()=>fetch("/",{method:"POST",body:JSON.stringify([...document.querySelectorAll("select")].map(s=>s.value))}))</script>`;
let state = [];
const server = createServer((q, r) => { if (q.method === "POST") { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => { state = JSON.parse(b); r.end(); }); } else r.end(html); }).listen(PORT, "127.0.0.1");
const x = new NativeExecutor({}, () => {});
await x.go(APP, `http://127.0.0.1:${PORT}/?${Date.now()}`, { newTab: true }); await nap(900);
const lists = (await x.ax(APP)).split("\n").map(readLine).filter((e) => e && /pop.?up/i.test(e.role)), want = [], times = [];
console.log(`${lists.length} lists found`);
for (const [i, e] of lists.entries()) { const option = OPTIONS[1 + (i % 4)], t = Date.now(); want[i] = option; try { await x.click(APP, e.n, { option }); times.push(Date.now() - t); } catch (err) { console.log(`list ${i + 1}: ${err.message.slice(0, 120)}`); } }
await nap(500);
const right = want.filter((o, i) => state[i] === o).length;
console.log(`${right} of ${N} chosen rightly, ${Math.round(times.reduce((a, b) => a + b, 0) / Math.max(1, times.length))} ms each, longest ${Math.max(0, ...times)}`);
await x.key(APP, "cmd+w"); server.close(); process.exit(right === N ? 0 : 1);
