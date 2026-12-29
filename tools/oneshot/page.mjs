// The free practice game "Oneshot Royale" (MIT, github.com/EricSpencer00/fortnite-oneshot) in a browser without a window, without a picture and without
// sound: from a folder on this Mac, nothing from the network.
import { createServer } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { openPage } from "../../src/games/racing/browser.js";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml" };

export async function openGame(folder) {
  const server = createServer((q, a) => {
    const path = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(/^\/+/, "") || "index.html", file = join(folder, path);
    try { if (path.startsWith("..") || !statSync(file).isFile()) throw new Error("no"); a.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }); a.end(readFileSync(file)); } catch { a.writeHead(404); a.end(); }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const home = `http://127.0.0.1:${server.address().port}/`, page = await openPage(home, { refuse: (r) => !r.url.startsWith(home) && !/^(data|blob):/.test(r.url), width: 640, height: 360 }).catch((e) => { server.close(); throw e; });
  const close = async () => { await page.close(); server.close(); };
  try { await page.until("window.__osr?.G?.player && window.__osr.G.phase === 'menu'", 60_000); await page.run("__osr.setDrawing(false); __osr.setLocked(true)"); } catch (e) { await close(); throw e; }
  return { ...page, close };
}
