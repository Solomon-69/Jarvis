// The looks a presentation can have: two fonts, a handful of quiet colours with one that stands out, and a frame that is the same on every slide.
// The method comes from a presentation the user likes; no look copies it. Every font is one Google Slides has. In PowerPoint and Keynote, where
// they are usually missing, the Mac's own fonts of the same kind stand in, so nothing is replaced behind anybody's back.
const look = (title, text, kind, ink, soft, accent, paper, block, frame, about) => ({ title, text, kind, ink, soft, accent, paper, block, frame, about });
export const LOOKS = {
  gallery: look("Playfair Display", "Catamaran", "serif", "262626", "6B6B6B", "111111", "FFFFFF", "EFEFEF", "lines", "art, photography, film, a person"),
  history: look("EB Garamond", "Source Sans 3", "serif", "2B2118", "6B5B4B", "8A3B1E", "FBF7EF", "F0E6D6", "lines", "history, literature, religion, law"),
  nature: look("Lora", "Karla", "serif", "1F2A22", "56645A", "2F6B45", "FBFBF7", "E8EFE6", "rule", "animals, plants, landscapes, climate"),
  ocean: look("DM Serif Display", "DM Sans", "serif", "10263A", "50647A", "0E6A8C", "FFFFFF", "E4EFF4", "side", "sea, travel, places, weather"),
  science: look("Space Grotesk", "Inter", "sans", "14161A", "5A6270", "2B4FD8", "FFFFFF", "EEF1F8", "rule", "science, technology, numbers"),
  night: look("Sora", "Inter", "sans", "F2F4F7", "AEB6C2", "F2B84B", "0E1116", "1B212B", "rule", "space, music, games, evening talks"),
  play: look("Baloo 2", "Nunito", "round", "26324A", "5B6780", "C2410C", "FFFFFF", "FFF1DC", "side", "children, school for the little ones, parties"),
  food: look("Fraunces", "Work Sans", "serif", "33231B", "72604F", "A8431F", "FFFDF9", "F7E9DC", "rule", "food, home, crafts"),
  work: look("Manrope", "Manrope", "sans", "15202B", "566573", "0B6F6A", "FFFFFF", "E6F2F1", "side", "companies, plans, results, meetings"),
};
const OWN = { serif: ["Georgia", "Avenir Next"], sans: ["Avenir Next", "Avenir Next"], round: ["Arial Rounded MT Bold", "Avenir Next"] };

/** The look by name, or by what the talk is about. `own`: with the Mac's own fonts. */
export function lookFor(name, { own = false } = {}) {
  const key = Object.hasOwn(LOOKS, String(name ?? "").toLowerCase()) ? String(name).toLowerCase() : "gallery", l = LOOKS[key];
  return own ? { ...l, name: key, title: OWN[l.kind][0], text: OWN[l.kind][1] } : { ...l, name: key };
}

const part = (hex, i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const light = (hex) => 0.2126 * part(hex, 0) + 0.7152 * part(hex, 2) + 0.0722 * part(hex, 4);
/** How well one colour can be read on another: 4.5 and more is good for text. */
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** Black or white, whichever reads better on this colour. */
export const onTop = (hex) => (contrast("FFFFFF", hex) >= contrast("111111", hex) ? "FFFFFF" : "111111");
