// maps.mjs [out.json]: the official tracks of PolyTrack, with the requests the page itself makes for a list of times. Reads only, one track at a time, as a visitor.
import { writeFileSync } from "node:fs"; import { join } from "node:path";
import { openPage } from "../../src/games/racing/browser.js"; import { home, refuse, version } from "../../src/games/racing/polytrack/study.js";
const v = await version(), out = process.argv[2] ?? join(home(), v, "maps.json"), pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const page = await openPage(`https://app-polytrack.kodub.com/${v}/`, { before: `(() => { window.__urls = []; const f = window.fetch; window.fetch = (u, o) => { window.__urls.push(String(u?.url ?? u)); return f(u, o); }; const O = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u, ...r) { window.__urls.push(m + " " + u); return O.call(this, m, u, ...r); }; })()`, refuse });
const press = (text) => page.until(`(() => { const b = [...document.querySelectorAll("button")].filter((b) => b.offsetParent && !b.disabled).find((b) => b.innerText.replace(/\\s+/g, " ").trim().startsWith(${JSON.stringify(text)})); if (!b) return false; b.click(); return true; })()`);
try {
  await pause(5000); await press("Exit"); await pause(2000);
  const names = await page.run(`[...document.querySelectorAll("button")].filter((b) => b.offsetParent).map((b) => b.innerText.replace(/\\s+/g, " ").trim()).filter((t) => /No record$|\\d\\d:\\d\\d\\.\\d+$/.test(t)).map((t) => t.replace(/ (?:No record|\\d\\d:\\d\\d\\.\\d+)$/, ""))`);
  console.log(names.length, "tracks:", names.join(", "));
  const tracks = [];
  for (const name of names) {
    await page.run("window.__urls.length = 0"); await press(`${name} `); await page.until(`window.__urls.some((u) => /leaderboard\\?/.test(u))`); await pause(1500);
    const url = (await page.run("window.__urls")).find((u) => /leaderboard\?/.test(u)).replace(/^GET /, "");
    const get = (skip) => page.run(`fetch(${JSON.stringify(url)}.replace(/skip=\\d+/, "skip=${skip}")).then((r) => r.json()).then((d) => JSON.stringify({ total: d.total, times: (d.entries ?? []).map((e) => Math.round(e.frames ?? e.time ?? -1)) }))`).then(JSON.parse);
    const first = await get(0); await pause(1200); const last = await get(80);
    tracks.push({ name, players: first.total, best: first.times[0], tenth: first.times[9], hundredth: last.times[19] ?? null }); console.log(JSON.stringify(tracks.at(-1)));
    writeFileSync(out, JSON.stringify({ version: v, read: new Date().toISOString(), tracks }, null, 1));
    await press("Back"); await page.until(`/Official tracks/.test(document.body.innerText)`); await pause(1500);
  }
} finally { await page.close(); }
process.exit(0);
