// "X is now the front app" is said only after a look (31 Dec 2026): TextEdit had been hidden while another app was cleared away, the raise said yes,
// and the user looked at the Finder.
import { frontApp } from "../executor/pen.js";
import { resolveApp } from "../executor/app-id.js";

const LOOKS = 4, GAP_MS = 120;
const low = (s) => String(s ?? "").toLowerCase();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Is `app` really in front? Brought up once more with `open` when it is not. { ok, front }; ok is null when nobody could tell. */
export async function surelyInFront(app, open, { front = frontApp, resolve = resolveApp, sleep = wait } = {}) {
  const id = low(await resolve(String(app)).catch(() => app));
  let seen = null;
  const look = async () => {
    for (let i = 0; i < LOOKS; i++) {
      seen = await front().catch(() => null);
      if (!seen) return null;
      if ([low(seen.bundle), low(seen.name)].some((n) => n && (n === id || n === low(app)))) return true;
      if (i < LOOKS - 1) await sleep(GAP_MS);
    }
    return false;
  };
  const first = await look();
  if (first !== false) return { ok: first, front: seen?.name ?? null };
  await open();
  return { ok: await look(), front: seen?.name ?? null };
}
