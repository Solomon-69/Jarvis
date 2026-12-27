// A PDF by the menus of an app takes four calls and 17 s, by save_pdf one call and 4.6 s (medians of 25 to 27 Dec 2026). So the first try by the menu is sent
// there; the second one goes through, for a page that save_pdf could not do or an export with settings of its own.
const PDF = /\b(?:export|print|save)\b.*\bpdf\b/i, HERE = /textedit|numbers|pages|keynote|notes|safari/i, SOON_MS = 120_000;
let told = -Infinity;
export function pdfHint(step, app, now = Date.now()) {
  const way = Array.isArray(step.menu) ? step.menu.join(" > ") : step.menu;
  if (typeof way !== "string" || !PDF.test(way) || !HERE.test(String(app ?? ""))) return null;
  if (now - told < SOON_MS) return null;
  told = now;
  return "nothing was done yet: the step {save_pdf: {doc, name, folder}} does the whole export at once, use that; the menu only for an export with settings of its own, or when save_pdf cannot";
}
