// How much room words take, without the fonts themselves: widths of a common sans font, made a little wider for each font, so that a text
// that fits here fits on the slide. A box gets the largest size at which its words fit; under the smallest one they are too long.
const W = {};
for (const [chars, w] of [["ijl'|", 24], ["ftI.,:;!/\\()[] ", 30], ["r\"-*", 37], ["ckszvxyJ", 51], ["abdeghnopqu0123456789LTFZ?+=<>~#$_", 57], ["ABEKPSVXY&", 68], ["CDHNRUw", 73], ["GOQ", 79], ["mM%", 87], ["W@", 97]]) for (const c of chars) W[c] = w / 100;
const WIDER = { "Playfair Display": 1.02, "Space Grotesk": 1.06, Sora: 1.16, Manrope: 1.08, Inter: 1.06, "DM Sans": 1.03, "Work Sans": 1.07, "Arial Rounded MT Bold": 1.1, "Baloo 2": 0.98, Georgia: 1.06, "EB Garamond": 0.94, Nunito: 1.02, Fraunces: 1.04, "Avenir Next": 1.06 };
/** The height of a line, as a share of the size: Google Fonts differ a lot here. */
const TALL = { Catamaran: 1.64, "Baloo 2": 1.6, "Playfair Display": 1.34, "EB Garamond": 1.31, "Source Sans 3": 1.26, Lora: 1.28, Karla: 1.17, "DM Serif Display": 1.37, "DM Sans": 1.3, "Space Grotesk": 1.28, Inter: 1.21, Sora: 1.26, Nunito: 1.36, Fraunces: 1.24, "Work Sans": 1.17, Manrope: 1.37, Georgia: 1.14, "Avenir Next": 1.37, "Arial Rounded MT Bold": 1.16 };
export const lineHeight = (font, size) => size * (TALL[font] ?? 1.35);
export const widthOf = (text, font, size, bold = false) => [...String(text)].reduce((n, c) => n + (W[c] ?? (/[\u3000-\u9fff\uac00-\ud7af]/.test(c) ? 1 : 0.6)), 0) * size * (WIDER[font] ?? 1.03) * (bold ? 1.06 : 1);

export function linesOf(text, width, font, size, bold = false) {
  let lines = 0;
  for (const para of String(text ?? "").split("\n")) {
    let at = 0;
    lines++;
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const w = widthOf(word, font, size, bold), gap = at ? widthOf(" ", font, size, bold) : 0;
      if (at && at + gap + w > width) { lines++; at = w; } else at += gap + w;
      if (w > width) lines += Math.floor(w / width);
    }
  }
  return lines;
}
export const heightOf = (text, width, font, size, bold = false) => linesOf(text, width, font, size, bold) * lineHeight(font, size);

/** The largest size from `most` down to `least` at which all these texts fit their boxes ({text, w, h}); null when even the smallest is too big. */
export function sizeFor(boxes, font, most, least, bold = false) {
  for (let size = most; size >= least; size -= 0.5) if (boxes.every((b) => heightOf(b.text, b.w, font, size, bold) <= b.h + 0.5)) return size;
  return null;
}
