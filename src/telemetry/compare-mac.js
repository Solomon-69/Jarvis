// "Check this Mac" beside the M3 it is measured by: how much longer each line took, and which part is to blame: the AI, this Mac, or the app or web page.
// The yardstick is a saved page of Solomon's M3 (yardstick-m3.txt, 29 Dec 2026), read as any other page, so that a newer one only has to be copied there.
import { readFileSync } from "node:fs";

const YARDSTICK = new URL("./yardstick-m3.txt", import.meta.url);
/** Less than this is no difference: a tenth, and so many ms for one part or for a whole request. */
const SHARE = 1.1, PART_MS = 30, REQUEST_MS = 150;
const PARTS = [["waiting", "the AI"], ["here", "this Mac"], ["app", "the app or web page"]];
const ms = (s) => (s === undefined || s === null ? null : Math.round(Number(s) * 1000));
const secs = (n) => `${(n / 1000).toFixed(n < 9950 ? 2 : 1)} s`;

/** The numbers of a page: { ai, effort, hearing, text, picture, click, fps, internet: {name: ms}, requests: {words: {all, waiting, here, app}} }. */
export function readPage(page) {
  const all = String(page), line = (k) => new RegExp(`^${k}\\s{2,}(.*)$`, "m").exec(all)?.[1].trim() ?? "", first = (k) => ms(/^([\d.]+) s\b/.exec(line(k))?.[1]);
  const out = { mac: /^\S+, \d+ cores/.exec(line("Mac"))?.[0] ?? line("Mac"), ai: line("AI chosen"), effort: line("Effort"), hearing: ms(/then ([\d.]+) s/.exec(line("Hearing"))?.[1]), text: first("Reading the screen as text"), picture: first("Picture of the screen"), click: first("One click"),
    fps: Number(/^(\d+) pictures/.exec(line("Drawing"))?.[1] ?? NaN), internet: {}, requests: {} };
  for (const [, k, v] of all.matchAll(/^Internet, (\w+)\s+([\d.]+) s/gm)) out.internet[k] = ms(v);
  for (const [, words, whole, ai, mac, app, rest] of all.matchAll(/^ {2}(\S.*?)\s+([\d.]+) s {2}AI ([\d.]+) s, Mac ([\d.]+) s, app ([\d.]+) s(.*)$/gm)) out.requests[words] = { all: ms(whole), waiting: ms(ai), here: ms(mac), app: ms(app), ok: !/NOT DONE|STOPPED/.test(rest) };
  return out;
}

/** "2.1 times as long, 0.40 s more", "as fast", or "" when one of them is missing. */
export function beside(now, then, least = PART_MS) {
  if (!Number.isFinite(now) || !Number.isFinite(then)) return "";
  if (now - then < least || now < then * SHARE) return then - now >= least && then > now * SHARE ? "faster" : "as fast";
  const times = now / Math.max(then, 10);
  return `${times < 10 ? times.toFixed(1) : Math.round(times)} times as long, ${secs(now - then)} more`;
}

/** Which part took the most of what a request took longer. */
export function blame(now, then) {
  const [part, more] = PARTS.map(([k, name]) => [name, (now[k] ?? 0) - (then[k] ?? 0)]).sort((a, b) => b[1] - a[1])[0];
  return more > 0 ? part : null;
}

const saved = () => { try { return readPage(readFileSync(YARDSTICK, "utf8")); } catch { return null; } };

/** Everything the page says beside its own numbers: { of(line, ms), request(row), words: the sentences at the top }. Empty without a yardstick. */
export function comparison(r, than = saved()) {
  if (!than) return { of: () => "", request: () => "", words: [] };
  const pairs = (r.requests ?? []).map((q) => [q, than.requests[q.words]]).filter(([q, t]) => t?.ok && q.ok && Number.isFinite(q.all));
  const sum = (k) => pairs.reduce((s, [q, t]) => s + (q[k] ?? 0) - (t[k] ?? 0), 0), whole = pairs.reduce((s, [, t]) => s + t.all, 0), more = sum("all");
  const parts = PARTS.map(([k, name]) => [name, sum(k)]).sort((a, b) => b[1] - a[1]), failed = (r.requests ?? []).filter((q) => !q.ok).length, n = pairs.length;
  const words = [];
  if (!n) words.push("Compared with the M3: no request could be compared.");
  else if (more < REQUEST_MS || more < whole * (SHARE - 1)) words.push(`Compared with the M3 (${than.mac}): as fast. The same ${n} requests took ${secs(whole + more)} here and ${secs(whole)} there.`);
  else {
    words.push(`Compared with the M3 (${than.mac}): slower. The same ${n} requests took ${secs(whole + more)} here and ${secs(whole)} there, ${((whole + more) / whole).toFixed(1)} times as long.`);
    words.push(`Most of it comes from ${parts[0][0]}: ${parts.filter(([, v]) => v >= PART_MS).map(([name, v]) => `${name} ${secs(v)} more`).join(", ")}.`);
  }
  if (r.ai !== than.ai || r.effort !== than.effort) words.push(`Another AI: ${r.ai}, effort ${r.effort}, here; ${than.ai}, effort ${than.effort}, there. So the time for the AI does not compare the two Macs.`);
  if (failed) words.push(`${failed} of the requests did not work here and ${failed === 1 ? "is" : "are"} not in the comparison.`);
  const of = (k, now) => beside(now, k in than.internet ? than.internet[k] : than[k]);
  const request = (q) => { const t = than.requests[q.words]; if (!t?.ok || !q.ok) return ""; const s = beside(q.all, t.all, REQUEST_MS), who = / more$/.test(s) && blame(q, t); return who ? `${s}, because of ${who}` : s; };
  return { of, request, words };
}

/** What Jarvis does by itself so that a small or busy Mac is not overloaded, with what holds on this one. `most`: apps left open. */
export function lightWays({ memory, most }) {
  const small = memory < SMALL;
  return [`Apps left open: at most ${most}${small ? ", fewer because of the memory" : ""}; fewer still when the memory is short, the Mac is hot or the battery low (by itself)`,
    `The second session that talks while a task runs: ends after ${talkerIdle(memory) / 60_000} min without one${small ? ", sooner because of the memory" : ""} (by itself)`,
    "Animations: calm only with macOS's own setting Reduce Motion (not by itself)"];
}
const SMALL = 12 * 1024 ** 3;
/** So long the talking session stays ready: 0.14 GB that an 8 GB Mac needs for other things. A task never waits for it. */
export const talkerIdle = (memory) => (memory < SMALL ? 1 : 5) * 60_000;
