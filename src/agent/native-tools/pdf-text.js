// The words of a PDF: its own text, or, for scanned pages that carry none, the words read off the picture of the page (Apple's Vision, on this Mac).
import { exec, jxa } from "./sh.js";

const PAGES_MOST = 30, SCANS_MOST = 8;

export async function pdfText(file, { run = exec, pages = PAGES_MOST } = {}) {
  const out = JSON.parse(await jxa(`ObjC.import("PDFKit"); ObjC.import("Vision"); ObjC.import("AppKit");
    const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(${JSON.stringify(file)}));
    const n = doc.isNil() ? 0 : Number(doc.pageCount), out = []; let scans = 0;
    for (let i = 0; i < Math.min(n, ${pages}); i++) {
      const page = doc.pageAtIndex(i); let text = String(ObjC.unwrap(page.string) || "").trim();
      if (!text && scans++ < ${SCANS_MOST}) {
        const b = page.boundsForBox(0), up = Math.min(3, 2400 / Math.max(b.size.width, b.size.height, 1));
        const data = page.thumbnailOfSizeForBox($.NSMakeSize(b.size.width * up, b.size.height * up), 0).TIFFRepresentation;
        const h = $.VNImageRequestHandler.alloc.initWithDataOptions(data, $.NSDictionary.dictionary), r = $.VNRecognizeTextRequest.alloc.init;
        r.recognitionLevel = 0; r.recognitionLanguages = $(["en-US", "fr-FR", "es-ES"]); h.performRequestsError($([r]), null);
        text = (ObjC.unwrap(r.results) || []).map((o) => ObjC.unwrap(o.topCandidates(1).objectAtIndex(0).string)).join("\\n");
      }
      out.push(text);
    }
    JSON.stringify({ n, out })`, 60_000, run));
  if (!out.n) throw new Error("the PDF could not be opened");
  return { pages: out.n, pageTexts: out.out, text: out.out.map((t, i) => (out.n > 1 ? `[page ${i + 1}] ${t}` : t)).join("\n").trim(), empty: out.out.every((t) => !t) };
}
