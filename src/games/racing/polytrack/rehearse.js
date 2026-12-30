// The dress rehearsal: the real page in a browser without a window, driven in real time by key presses with their times, as the helper does it on the
// screen. It also notes when each key arrived in the game, which no picture shows. Nothing goes up to the lists of best times (study.js refuse).
import { openPage } from "../browser.js";
import { changes } from "../schedule.js";
import { refuse } from "./study.js";
import { readState } from "./physics.js";

const HOST = "https://app-polytrack.kodub.com", REST_MS = 1500, HEAD = 4, BYTES = 227, CONTROLS = ["up", "right", "down", "left", "reset"];
export const CODES = { up: "KeyW", left: "KeyA", down: "KeyS", right: "KeyD", reset: "KeyR", restart: "KeyT" };
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const NOTE = `(() => { const W = window.Worker; window.__cars = []; window.__states = [];
  window.Worker = class extends W {
    constructor(...a) { super(...a); if (!String(a[0]).includes("simulation")) return; this.addEventListener("message", (e) => { for (const b of e.data?.carStateBuffers ?? []) window.__states.push(new Uint8Array(b.slice(0))); }); }
    postMessage(m, ...r) { if (m?.messageType === 3) window.__cars.push(m.carId); return super.postMessage(m, ...r); } }; })()`;

/** Waits until `at` (performance.now) to well under a millisecond. */
export async function sharp(at) {
  for (let left = at - performance.now(); left > 2.5; left = at - performance.now()) await pause(left - 2);
  while (performance.now() < at);
}

export async function openRehearsal(version, name) {
  const page = await openPage(`${HOST}/${version}/`, { before: NOTE, refuse });
  const press = (text) => page.until(`(() => { const b = [...document.querySelectorAll("button")].filter((b) => b.offsetParent && !b.disabled).find((b) => b.innerText.replace(/\\s+/g, " ").trim().startsWith(${JSON.stringify(text)})); b?.click(); return !!b; })()`);
  try {
    await page.until("window.__cars.length > 0");
    await pause(REST_MS);
    if (name !== "Summer 1") {
      await press("Exit");
      await press(`${name} `);
      await page.run("window.__cars.length = 0");
      await press("Play");
      await page.until("window.__cars.length > 0");
      await pause(REST_MS);
    }
  } catch (e) { await page.close(); throw e; }
  const held = new Set(), codeOf = (k) => (k.length === 1 ? `Key${k.toUpperCase()}` : `Arrow${k}`);
  let round = 0;
  return {
    page,
    /** One run from the start: how it ended, and the plan as it arrived in the game. */
    async play(plan, { limit, stopWhen } = {}) {
      await page.key(CODES.restart, true); await page.key(CODES.restart, false);
      await pause(400);
      await page.run("window.__states.length = 0");
      const list = changes(plan), first = list[0]?.at ?? 0, start = performance.now() + 20, sent = [];
      const down = new Set();
      for (const c of list) {
        await sharp(start + c.at - first);
        const on = !down.has(c.key);
        if (on) down.add(c.key); else down.delete(c.key);
        sent.push(performance.now() - start);
        page.key(CODES[c.key], on).catch(() => {});
      }
      const end = start + limit;
      while (performance.now() < end) { await pause(250); if (await page.run(`(() => { const s = window.__states.at(-1); return !!s && !!(s[${HEAD + 7}] & 2); })()`)) break; }
      for (const k of down) await page.key(CODES[k], false);
      const all = Buffer.from(await page.run(`(async () => { const r = new FileReader(); const p = new Promise((ok) => { r.onload = ok; }); r.readAsDataURL(new Blob(window.__states)); await p; return r.result.split(",")[1] ?? ""; })()`), "base64");
      const states = [];
      for (let i = 0; i + BYTES <= all.length; i += BYTES) states.push(readState(all, i + HEAD));
      const arrived = {}, was = {};
      for (const s of states) for (const [bit, k] of CONTROLS.entries()) { const on = !!(s.keys & (1 << bit)); if (on !== !!was[k]) { (arrived[k] ??= []).push(s.ms - 1); was[k] = on; } }
      return { end: states.at(-1) ?? null, states, arrived, sent, planned: list };
    },
    close: page.close,
    /** The same two things player.js asks of the Mac's helper, so that a rehearsal runs the very code of the real drive. */
    x: {
      op: async (op, { presses }) => {
        const turn = ++round, letGo = async () => { for (const k of held) await page.key(codeOf(k), false).catch(() => {}); held.clear(); };
        if (op === "keyup") return letGo();
        const beats = presses.flatMap((p) => [{ at: p.at, key: p.key, down: true }, { at: p.at + p.ms, key: p.key, down: false }]).sort((a, b) => a.at - b.at || a.down - b.down), start = performance.now() + 5;
        let late = 0;
        for (const b of beats) {
          while (start + b.at - performance.now() > 40 && turn === round) await pause(20);
          if (turn !== round) return { cut: true };
          await sharp(start + b.at);
          late = Math.max(late, performance.now() - start - b.at); if (b.down) held.add(b.key); else held.delete(b.key); page.key(codeOf(b.key), b.down).catch(() => {});
        }
        return { late_us: Math.round(late * 1000) };
      },
      screenText: async () => ({ text: JSON.parse(await page.run(`JSON.stringify([...document.querySelectorAll("#ui *")].filter((e) => e.offsetParent && /\\d/.test(e.innerText ?? "") && e.innerText.length < 24).map((e) => ({ text: e.innerText.replace(/\\n/g, ""), height: parseFloat(getComputedStyle(e).fontSize) })))`)) }),
    },
  };
}
