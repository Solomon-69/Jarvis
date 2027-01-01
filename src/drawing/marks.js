// No picture with a watermark is ever drawn after (Solomon, 1 January 2027: a drawing carried "iStock, Credit: …"). Three walls: what comes from a picture agency
// is never taken, the one who chooses is told to refuse marked pictures (pick.js), and the Mac reads the letters in the chosen picture before the first stroke.
const AGENCY = "i\\s?stock(?!ing)|getty\\s?images|shutter\\s?stock|alamy|dreamstime|deposit\\s?photos|123\\s?rf|adobe\\s?stock|stock\\.adobe|ftcdn|fotolia|big\\s?stock|can\\s?stock|stock\\s?photo|vector\\s?stock|free\\s?pik|vecteezy|png\\s?tree|age\\s?fotostock|super\\s?stock|master\\s?file|picfair|pond5|envato|photocase|stocksy|eyeem|pixta|zoonar|wire\\s?stock|colourbox|panther\\s?media|imago[\\s-]?images|picture[\\s-]?alliance|media\\s?storehouse|fine\\s?art\\s?america|bridgeman\\s?images|rex\\s?features|profimedia|pngwing|lovepik|magnific|raw\\s?pixel|stock\\s?cake|redbubble";
// In an address the words of a name are joined by a sign: "Cactus_Adobe_Stock_by….jpg" was drawn after on 1 January 2027.
const FROM = new RegExp(AGENCY.replaceAll("\\s?", "(?:[\\s_+.-]|%20)?"), "i"), SHORT = /\b(?:AFP|EPA|REUTERS|AP\s?PHOTO|IMAGO)\b/;
const OWNER = /©|\(c\)\s|\bcopyright\b|\ball rights reserved\b|\bcredit\s?:|\b(?:photo|image|picture)s?\s?(?:by|credit|courtesy)\b|\bwatermark|\bphotography\b|\bwww\.|[a-z0-9-]{3,}\.(?:com|net|org|co\.[a-z]{2}|photo|pics)\b/i;
const plain = (s) => String(s ?? "");

/** It comes from a picture agency, by its address, its page or its title. */
export const fromAgency = (p) => [p?.url, p?.small, p?.from, p?.title].some((s) => FROM.test(plain(s)));

/** The mark that was read in a picture, or null. Ordinary letters, such as a stop sign or the name of a ship, are none; the same words again and again are. */
export function markIn(lines) {
  const seen = new Map();
  for (const l of lines ?? []) {
    const t = plain(l).trim(), key = t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
    if (FROM.test(t) || SHORT.test(t) || OWNER.test(t)) return t;
    if (key.length < 4) continue;
    seen.set(key, (seen.get(key) ?? 0) + 1);
    if (seen.get(key) >= 3) return t;
  }
  return null;
}

/** A poster, a collage or a page with a headline: much lettering that nobody asked for (1 January 2027: "a red tractor" became a poster with four tractors). */
const WRITTEN = /\b(?:posters?|signs?|signposts?|billboards?|covers?|books?|newspapers?|magazines?|maps?|menus?|logos?|labels?|letters?|stamps?|tickets?|banners?|calendars?|diagrams?|charts?|shops?|stores?|memes?|comics?)\b/i;
export const isLettered = (lines, subject) => !WRITTEN.test(plain(subject)) && (lines ?? []).flatMap((l) => plain(l).match(/[\p{L}\p{N}]{3,}/gu) ?? []).length >= 4;

/** True when the picture is clean. One that could not be read in time is only taken from the free stores, never from the open web. */
export async function isClean(board, picture, bytes, { wait, log, heard = {} } = {}) {
  const answer = board.next("letters");
  board.tell({ letters: bytes.toString("base64") });
  let timer;
  const { words } = await Promise.race([answer, new Promise((ok) => { timer = setTimeout(ok, wait, {}); })]);
  clearTimeout(timer);
  if (!Array.isArray(words)) { if (picture.web) log?.("drawing: its letters could not be read, so this picture from the web is left"); return !picture.web; }
  heard.words = words;
  const mark = markIn(words);
  if (mark) log?.(`drawing: left a picture with a watermark: “${mark.slice(0, 60)}”`);
  return !mark;
}
