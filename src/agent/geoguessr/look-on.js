// While the AI thinks, Jarvis goes on looking as a fast player does, and the next step gets everything it saw at once. Measured 29 Dec 2026 on five games of
// three fast players (Blinky, Gabsol, Havrd) and a film of Jarvis: the turns were as quick as theirs (half a screen in half a second), but after each one
// the picture stood still for 8 to 9 s until the AI had thought, and theirs never does for more than about two.
const REST_MS = 450, MOST_MS = 26_000, MOST_SEEN = 5, HOP = 8, HOPS = 3, VIEWS = 3, SIGNS_EACH = 2;
/** The places of the page's own words (points, map's name, compass, buttons, small map): nothing there is a sign. */
const OWN = [[0, 0, 1, 0.19], [0, 0, 0.09, 1], [0.7, 0.62, 1, 1], [0, 0.7, 1, 1]]; // below 0.7 lies the road, and on it Google's own pale mark: taken for a sign it turned the view to the asphalt (29 Dec 2026)
const PAGE_WORDS = /^(?:.*\bg[o0]{2}g[l1i]e?\b.*|[©@(]? ?(?:19|20)\d{2}\b.*|guess|place your pin.*|report a problem|terms|keyboard shortcuts)$/i;
const key = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** What can be read in the street picture and is worth a closer look, the largest first: { text, at: [x, y] } as parts of the picture. */
export function signsIn({ lines = [], width, height }, known = new Set()) {
  return lines.map((l) => ({ text: l.text, at: [(l.x + l.width / 2) / width, (l.y + l.height / 2) / height], size: l.width * l.height, sure: l.confidence ?? 1 }))
    .filter((s) => key(s.text).length >= 3 && s.sure >= 0.5 && !PAGE_WORDS.test(s.text.trim()) && !known.has(key(s.text)) && !OWN.some(([l, t, r, b]) => s.at[0] >= l && s.at[0] < r && s.at[1] >= t && s.at[1] < b))
    .sort((a, b) => b.size - a.size);
}

const going = new WeakMap();
/** Starts looking on. `acts`: { read() -> { lines, width, height }, closer([x, y]) -> picture, turn(thirds), ahead(moves) -> picture, now(words) }; `rest(ms)`
 *  is cut short once the AI is ready. `over()`: the task has ended. */
export function lookOn(x, acts, { over = () => false, log = () => {}, most = MOST_MS } = {}) {
  if (going.has(x)) return;
  const me = { seen: [], moved: 0, halted: false, wake: null }, from = Date.now(), known = new Set();
  const enough = () => me.halted || over() || me.seen.length >= MOST_SEEN || Date.now() - from > most;
  const rest = (ms) => (me.halted ? Promise.resolve() : new Promise((ok) => { const t = setTimeout(ok, ms); me.wake = () => { clearTimeout(t); ok(); }; }));
  const signs = async () => {
    const all = signsIn(await acts.read(), known).slice(0, SIGNS_EACH);
    for (const s of all) {
      if (enough()) return;
      known.add(key(s.text));
      acts.now("Looking closer");
      const picture = await acts.closer(s.at, rest);
      if (picture) me.seen.push({ what: `“${s.text}”${me.moved ? ` ${me.moved} moves further on` : ""}, closer`, picture });
    }
  };
  const circle = async () => { for (let i = 0; i < VIEWS && !enough(); i++) { await signs(); if (enough()) return; acts.now("Looking around"); await acts.turn(1); await rest(REST_MS); } };
  me.done = (async () => {
    try {
      await rest(REST_MS);
      await circle();
      for (let i = 0; i < HOPS && !enough(); i++) {
        acts.now("Driving along the road");
        const picture = await acts.ahead(HOP);
        me.moved += HOP;
        me.seen.push({ what: `the road ${me.moved} moves further on`, picture });
        if (!enough()) await signs();
      }
    } catch (e) { log(`geo: looking on ended: ${e.message}`); }
    if (!me.halted) acts.now("");
  })();
  going.set(x, me);
}
/** Ends it at the next moment the view stands as it should: { seen, moved }. */
export async function haltLook(x) {
  const me = going.get(x);
  if (!me) return { seen: [], moved: 0 };
  me.halted = true;
  me.wake?.();
  await me.done;
  going.delete(x);
  return { seen: me.seen, moved: me.moved };
}
