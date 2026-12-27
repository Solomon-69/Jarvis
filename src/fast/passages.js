// Where a long page says something: the sentences around the words, shortest way to them first. For pages whose tree is cut (native PageText.swift).
const AROUND = 170, NEAR = 60;

const tidy = (s) => s.replace(/\u00a0/g, " ").replace(/[\ufffc\u200b]/g, "").replace(/[ \t]+/g, " ").trim();
/** From the start of a sentence to the end of one, at most AROUND characters each way. */
function piece(line, at, length) {
  const left = Math.max(0, at - AROUND), right = Math.min(line.length, at + length + AROUND);
  const from = left === 0 ? 0 : left + Math.max(0, line.slice(left, at).search(/(?<=[.!?]["”)\]\d]*\s)\S/)), stop = line.slice(at + length, right).search(/[.!?](?:["”)\]]|\[\d+\])*(?:\s|$)/);
  return [from, stop < 0 ? right : at + length + stop + 1];
}

/** The places of `text` with one of `words`, at most `max` characters; those with several of the words come first. "" when there is none. */
export function passages(text, words, max = 1500) {
  const want = [...new Set(words.map((w) => w.toLowerCase().trim()).filter(Boolean))], found = [];
  const lines = String(text).split(/[\n\r\u2028\u2029]+/).map(tidy).filter(Boolean);
  lines.forEach((line, n) => {
    const low = line.toLowerCase();
    for (const w of want) for (let i = low.indexOf(w), k = 0; i >= 0 && k < 6; i = low.indexOf(w, i + w.length), k++) {
      const [from, to] = piece(line, i, w.length), last = found.at(-1);
      if (last?.n === n && from <= last.to + NEAR && to >= last.from - NEAR) { last.from = Math.min(last.from, from); last.to = Math.max(last.to, to); } else found.push({ n, from, to });
    }
  });
  const whole = found.map((f) => {
    const s = lines[f.n].slice(f.from, f.to).trim(), low = s.toLowerCase();
    // A short line is the name of something, and what it says of it stands in the next: "Elevation", then "6,190 m".
    const said = lines[f.n].length < 40 && lines[f.n + 1]?.length < 80 ? `${s}: ${lines[f.n + 1]}` : s;
    return { n: f.n, from: f.from, said, hits: want.filter((w) => low.includes(w)).length, figure: /\d/.test(said) ? 1 : 0 };
  });
  const best = [...whole].sort((a, b) => b.hits - a.hits || b.figure - a.figure || a.n - b.n || a.from - b.from), kept = [];
  let room = max;
  for (const f of best) if (f.said.length + 1 <= room && !kept.some((k) => k.said === f.said)) { kept.push(f); room -= f.said.length + 1; }
  return kept.sort((a, b) => a.n - b.n || a.from - b.from).map((f) => f.said).join("\n");
}
