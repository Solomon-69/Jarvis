// A price list that a place keeps only as a PDF: Prague Castle says on its ticket page "Price list … click here (PDF, 1 MB)" and nothing else, so the
// child's price was missing in the table (29 Dec 2026). The file is read out of sight, from the place's own site only, and is gone again at once.
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pdfText } from "../native-tools/pdf-text.js";

const MOST = 6_000_000, LOAD_MS = 4000, PAGES = 3, SAID = 900;
const MONEY = /\b(?:price|prices|cost|costs|fee|fees|fare|ticket|tickets|admission)\b/i;
const LIST = /price[ -]?list|\bprices?\b|\bpricing\b|\badmission|\btickets?\b|\bentr(?:y|ance) fees?\b|\btariffs?\b|\btarifs?\b|preisliste|\bpreise\b|eintritt|\bprecios\b|\btarifas\b|\btariffe\b|\bprezzi\b|\bprijzen\b|\btarieven\b|\bpriser\b|cen[ií]k|vstupn/i;
const AWAY = /group|school|class|venue|rental|wedding|conference|press|annual|report|conditions|terms|privacy|regulation|job|donat|member|skupin|škol|gruppe|schul|scolaire/i;
const text = (s) => String(s ?? "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&\w+;|&#\d+;/g, " ").replace(/\s+/g, " ").trim();
const site = (h) => h.replace(/^www\./, "").split(".").slice(-2).join(".");

/** The address of the price list on this page when a price is missing, the English one before others; null when there is none. */
export function priceList(html, base, missing, seen = new Set()) {
  if (!missing.some((f) => MONEY.test(f))) return null;
  let from, best = null; try { from = new URL(base); } catch { return null; }
  for (const [, , raw, inside] of String(html ?? "").slice(0, 900_000).matchAll(/<a\b[^>]*?\bhref=(["'])(.*?)\1[^>]*>([\s\S]{0,600}?)<\/a>/gi)) {
    let u; try { u = new URL(raw.replace(/&amp;/g, "&"), from); } catch { continue; }
    if (u.protocol !== "https:" || site(u.hostname) !== site(from.hostname) || !/\.pdf$/i.test(u.pathname) || seen.has(u.href) || u.href.length > 300) continue;
    let path = u.pathname; try { path = decodeURIComponent(path); } catch { /* as it stands */ }
    const label = text(inside), name = path.split("/").pop().replace(/[-_.]+/g, " ");
    if (AWAY.test(label) || AWAY.test(name)) continue;
    const n = (LIST.test(label) ? 3 : 0) + (LIST.test(name) ? 2 : 0) + (/\benglish\b/i.test(label) || /\ben\b/i.test(name.replace(/ pdf$/i, "")) ? 1 : 0);
    if (n >= 2 && n > (best?.n ?? 0)) best = { url: u.href, n };
  }
  return best?.url ?? null;
}

/** The words of the PDF at `url`, or "". Never more than MOST bytes, never from another site than the one it was asked of. */
export async function paperText(url, { get = fetch, read = pdfText, signal } = {}) {
  const limit = AbortSignal.timeout(LOAD_MS), dir = mkdtempSync(join(tmpdir(), "jarvis-paper-")), file = join(dir, `${randomUUID()}.pdf`);
  try {
    const r = await get(url, { signal: signal ? AbortSignal.any([signal, limit]) : limit, credentials: "omit", redirect: "follow" });
    if (!r.ok || site(new URL(r.url || url).hostname) !== site(new URL(url).hostname) || Number(r.headers.get("content-length") ?? 0) > MOST) { await r.body?.cancel?.(); return ""; }
    const parts = []; let size = 0;
    for await (const c of r.body) { size += c.length; if (size > MOST) return ""; parts.push(c); }
    const data = Buffer.concat(parts);
    if (data.subarray(0, 5).toString("latin1") !== "%PDF-") return "";
    writeFileSync(file, data, { mode: 0o600 });
    return (await read(file, { pages: PAGES })).text;
  } catch { return ""; } finally { rmSync(dir, { recursive: true, force: true }); }
}
/** The list as one text: its headings and amounts only make sense in their order, so nothing is picked out. */
export const asSaid = (words) => { const s = String(words).split(/\n+/).map((l) => l.trim()).filter((l) => /[\p{L}\p{N}]/u.test(l)).join("; ").replace(/\s\|\s/g, "; "); return s.length > SAID ? `${s.slice(0, SAID)}…` : s; };
