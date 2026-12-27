// "Put the letter to Ivo next to the budget", "put the two letters side by side": the windows are found by their names or because only two can be
// meant (desk/find.js), each is placed by its number, and where they stand is read back. Two whole apps go through mac's arrange, as before.
// Anything unclear is an error before a window has moved.
import { bringForward, called, onScreen, short, twoOf, Unclear, windowOf } from "../desk/find.js";
import { isBrowser } from "../weblink.js";
import { tidyOf } from "../tidy.js";

const PLACE_MS = 4000, NEAR = 30;

/** [left, right, the app in front] for what the words said. */
async function pairOf(x, want) {
  const seen = await onScreen(x);
  if (want.both === undefined) return [await windowOf(x, want.left, seen), await windowOf(x, want.right, seen), seen.front];
  const two = twoOf(seen, want), side = want.left ? "left" : want.right ? "right" : null;
  if (!side) return [...[...two].sort((a, b) => a.left - b.left), seen.front]; // who stands further left stays there
  const one = called(want[side].name, two);
  if (!one) throw new Unclear(`neither of the two is called “${want[side].name}”`);
  const other = two.find((w) => w !== one);
  return side === "left" ? [one, other, seen.front] : [other, one, seen.front];
}

/** How a window is called aloud: a page or a document by its name; a web page, the notes and the calendar by their app (baking, 27 Dec 2026: a search's whole title was read out). */
const told = (w, apart) => (apart && (isBrowser(w.app) || /^com\.apple\.(?:notes|ical|mail|finder)$/i.test(w.bundle)) ? w.app : `“${short(w.title)}”`);

/** In the user's own words where they named it: "the page", "the letter to Ivo", "Safari". A file's name ("Untitled 12") says nothing aloud. */
const inTheirWords = (ref, w, apart) => (ref?.name && !/^(?:this|that|it)$/i.test(ref.name) ? (/^\p{Lu}/u.test(ref.name) ? ref.name : `the ${ref.name}`) : told(w, apart));

export async function runTwoWindows(want = {}, { rt, signal } = {}, { front = bringForward } = {}) {
  const x = rt?.executor;
  if (typeof x?.op !== "function") return { text: "error: Jarvis's helper is not running" };
  try {
    const [a, b, was] = await pairOf(x, want), two = a.bundle !== b.bundle, place = (w, where) => x.op("place", { app: w.bundle, window: w.id, place: where }, PLACE_MS);
    if (a.id === b.id) throw new Unclear("that is one and the same window");
    signal?.throwIfAborted?.();
    await place(a, "front"); // a helper that cannot do this for one window says so here, before anything has moved
    if (two || a.bundle !== was) await front(a.app); // else a third app may cover them
    const l = await place(a, "left");
    if (two) await front(b.app);
    const r = await place(b, "right");
    if (l.window !== a.id || r.window !== b.id || l.x >= r.x - NEAR) throw new Error("the windows do not stand side by side");
    const box = (f) => [f.x, f.y, f.width, f.height];
    tidyOf(rt).stand?.({ [a.app]: box(l), ...(two && { [b.app]: box(r) }) });
    return { app: b.app, text: `ok: ${want.both && !want.left && !want.right ? `The two ${want.both} are side by side` : `${inTheirWords(want.left, a, two).replace(/^the /, "The ")} is on the left and ${inTheirWords(want.right, b, two)} on the right`}${l.x + l.width > r.x + NEAR ? "; they overlap a little, because they do not get narrower" : ""}.` };
  } catch (e) { return { text: `error: ${e.message}` }; }
}
