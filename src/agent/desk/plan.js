// Puts "save this as a PDF …" and "put the two letters side by side" to work without a model: the words become one call of the tool that does and
// checks it (native-tools/save-pdf.js, two-windows.js). Off with agent.desk: false or OPENSKYDIVE_DESK=0; then Claude does it, as before.
import { isOff } from "../switches.js";
import { pdfWords } from "./pdf-words.js";
import { sideWords } from "./side-words.js";

export const deskOn = (runs) => runs?.rt?.cfg?.agent?.desk !== false && !isOff("OPENSKYDIVE_DESK");
export function deskPlan(said) {
  const pdf = pdfWords(said), sides = pdf ? null : sideWords(said);
  if (!pdf && !sides) return null;
  return { rounds: [[pdf ? { name: "save_pdf", args: pdf } : { name: "two_windows", args: sides }]], check: (texts) => ({ ok: true, text: String(texts.at(-1) ?? "").replace(/^ok:\s*/, "") || "Done." }) };
}
