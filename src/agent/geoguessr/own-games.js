// The games of GeoGuessr that Jarvis started itself, by their address: the one sure sign that the tab in front may be used for the next map, also after
// a restart. Titles do not tell: two games on the map "World" are called alike, and a tab too many was opened for it (29 Dec 2026).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import * as platform from "../../platform/index.js";

const KEPT = 60, FILE = () => join(process.env.OPENSKYDIVE_LOG_DIR || platform.stateDir(), "geoguessr-own.json");
const idOf = (url) => /geoguessr\.com\/(?:[a-z-]{2,5}\/)?game\/([\w-]{8,})/i.exec(String(url ?? ""))?.[1] ?? null;
let ids = null;
const all = () => (ids ??= (() => { try { return JSON.parse(readFileSync(FILE(), "utf8")).filter((v) => typeof v === "string"); } catch { return []; } })());

export function startedGame(url) {
  const id = idOf(url);
  if (!id || all().includes(id)) return;
  ids = [...all(), id].slice(-KEPT);
  try { mkdirSync(dirname(FILE()), { recursive: true }); writeFileSync(FILE(), JSON.stringify(ids)); } catch { /* only for after a restart */ }
}
export const isOwnGame = (url) => { const id = idOf(url); return !!id && all().includes(id); };
