// A finished file becomes a presentation of its own in Google Slides, in the browser in front, by the page's own menus and buttons, as a person does it:
// a new presentation, File > Import slides > Upload, all slides, Import, the empty first slide away, the name. Every press waits for what must be there,
// and the end is checked, so that the brain has nothing to look for (it once took 130 steps for this, 27 Dec 2026).
import { choose } from "../fast/steps.js";
import { rememberedNote } from "../agent/native-tools/remember.js";
import { plan } from "./plan.js";

const HOME = (u) => `https://docs.google.com/presentation/u/${u}/`, EDITOR = /^https:\/\/docs\.google\.com\/presentation\/(?:u\/\d+\/)?d\/([\w-]+)\/edit/;
const EVERY_MS = 150, FILMSTRIP = "cmd+alt+shift+f"; // Google's own key: to the row of slides
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const number = (line) => Number(/^\s*(\d+)/.exec(line ?? "")?.[1] ?? NaN);
const PANEL = /ID: (?:open-panel|OKButton)\b/;
/** The words of the page in the languages Google is likely to be in here; the first is English. */
const W = {
  file: /^\s*\d+ menu item (?:\([a-z]+\) )?(?:File|Fichier|Archivo|Datei)$/m, imports: /^\s*\d+ menu item (?:Import slides|Importer des diapositives|Importar diapositivas|Folien importieren)/m,
  upload: /^\s*\d+ tab (?:\(selected\) )?(?:Upload|Importer|Importation|Subir|Hochladen)/m, browse: /^\s*\d+ button (?:Browse|Parcourir|Explorar|Durchsuchen|Examinar)/m,
  none: /^\s*\d+ button 0 \D+ (\d+) \D+$/m, taken: /text Value: (\d+) \D+ (\d+) \D*(?:select|sélect|selecc|ausgew)/i, go: /^\s*\d+ button (?:Import slides|Importer les diapositives|Importer des diapositives|Importar diapositivas|Folien importieren)$/m,
  close: /^\s*\d+ button (?:Close|Fermer|Cerrar|Schließen)$/m, dialog: /web dialog (?:Import|Folien)/, slide: /^\s*\d+ menu item (?:\([a-z]+\) )?(?:Slide|Diapositive|Diapositiva|Folie)$/m, drop: /^\s*\d+ menu item (?:Delete slide|Supprimer la diapositive|Eliminar diapositiva|Folie löschen)/m,
  name: /^\s*\d+ text field (?:Rename|Renommer|Cambiar nombre|Umbenennen)/m,
};

/** Presses and looks, each waiting for what must be there. */
function hands(engine, app, { signal, sleep }) {
  const { x } = engine;
  const page = async () => (await x.page(app).catch(() => null)) ?? {};
  const until = async (what, look, ms = 12_000) => {
    for (const end = Date.now() + ms; ; await sleep(EVERY_MS)) {
      if (signal?.aborted) throw new Error("stopped: the user spoke or stopped the task");
      const hit = await look();
      if (hit) return hit;
      if (Date.now() > end) throw new Error(`Google Slides did not show ${what}`);
    }
  };
  const seen = async (re) => { const m = re.exec(String(await x.ax(app))); return m ? { n: number(m[0].trim()), m } : null; };
  const press = async (what, re, ms) => x.click(app, (await until(what, () => seen(re), ms)).n);
  /** The slide in front, as the address names it. */
  const current = async () => /[?#&]slide=id\.([\w-]+)/.exec((await page()).url ?? "")?.[1] ?? "";
  return { x, app, engine, page, until, seen, press, current, sleep, signal };
}

const ACCOUNT = /(?:Google Account|Compte Google|Cuenta de Google|Google-Konto): ([^(\n]*?) \(([^)\s]+@[^)\s]+)\)/;
let place = 0; // where the right account was last time
/** Does the user's own wish ("always use the account named Sam Hill (the samhill one)") mean this account? Its address counts more than its name. */
export function meant(name, mail, note) {
  const said = note.toLowerCase(), front = mail.split("@")[0].toLowerCase();
  return said.includes(mail.toLowerCase()) || (front.length > 4 && said.includes(front)) ? 2 : name.length > 3 && said.includes(name.toLowerCase()) ? 1 : 0;
}

/** Several Google accounts can be signed in at once, each with a number in the address. Gives the number of the one the user wants, 0 when they said nothing. */
async function accountOf({ x, app, page, until }, note) {
  if (!note) return 0;
  const seen = new Map();
  for (const u of [place, 0, 1, 2, 3].filter((v, i, a) => a.indexOf(v) === i)) {
    await x.go(app, HOME(u), { newTab: seen.size === 0 });
    const got = await until("the account", async () => {
      if (/^https:\/\/accounts\.google\./.test((await page()).url ?? "")) return { none: true };
      const m = ACCOUNT.exec(await x.ax(app));
      return m && !seen.has(m[2]) ? { name: m[1], mail: m[2] } : null;
    }, 8000).catch((e) => { if (/^stopped/.test(e.message)) throw e; return { none: true }; });
    if (got.none) break; // no account with this number
    const fit = meant(got.name, got.mail, note);
    if (fit === 2) return (place = u);
    seen.set(got.mail, { u, fit });
  }
  return [...seen.values()].find((a) => a.fit)?.u ?? 0;
}

/** File > Import slides > Upload: these slides of the file (all when left out, else numbers from 1) come in behind the slide in front. Returns how many. */
async function bring(h, file, pick, only) {
  const { x, app, until, seen, press } = h;
  // A welcome box ("Getting started") can lie over the whole page, menus and all: it is closed as soon as it is there.
  await until("its menus", async () => { if (await seen(W.file)) return true; const box = /web dialog/.test(await x.ax(app)) && await seen(W.close); if (box) { await x.click(app, box.n); await h.sleep(400); } return false; }, 20_000);
  await press("its File menu", W.file);
  await press("Import slides", W.imports);
  await press("the Upload page", W.upload);
  // The button is drawn before it works: a press that brings no panel is made again.
  for (let i = 1; ; i++) {
    await press("the Browse button", W.browse);
    if (await until("the panel to choose a file", () => seen(PANEL), 1500).catch((e) => { if (i === 4 || /^stopped/.test(e.message)) throw e; return null; })) break;
  }
  await pick(h.engine, app, file, h.signal);
  const { m } = await until("the slides of the file", () => seen(W.none), 60_000); // the upload takes as long as the line does
  const count = only ? only.length : Number(m[1]);
  if (only) for (const n of only) await press(`slide ${n} of the file`, new RegExp(`^\\s*\\d+ checkbox (?:Slide|Diapositive|Diapositiva|Folie) ${n}, Value: 0`, "m"));
  else await press("the button for all slides", W.none);
  await until("the slides taken", async () => Number((await seen(W.taken))?.m[1]) === count, 5000);
  await press("its Import button", W.go);
  await until("the imported slides", async () => !W.dialog.test(await x.ax(app)), 60_000);
  return count;
}

/** Puts slide `n` (from 1) in front, and marks `more` slides after it as well. Every press down must bring another slide, or nothing is done to any. */
async function select({ x, app, until, current, sleep }, n, more = 0) {
  await x.key(app, FILMSTRIP);
  await sleep(150);
  await x.key(app, "end"); // the address follows only when another slide is chosen: after a slide was taken away it still names that one
  await x.key(app, "home");
  await sleep(250);
  for (let i = 1; i < n + more; i++) { const was = await current(); await x.key(app, i < n ? "down" : "shift+down"); await until(`slide ${i + 1}`, async () => (await current()) !== was, 3000); }
}

async function drop(h) { await h.press("its Slide menu", W.slide); await h.press("Delete slide", W.drop); await h.sleep(300); }

/** A new presentation from the file. Returns { url, slides, ms }. Throws in words what stands in the way; `login` on the error: Google asks who they are. */
export async function intoGoogle(engine, app, file, title, { signal, sleep = pause, pick = choose, log = () => {}, note = rememberedNote(), empty = null, made = () => {} } = {}) {
  const h = hands(engine, app, { signal, sleep }), { x, page, until, press, current } = h, began = Date.now(), old = EDITOR.exec(empty ?? "")?.[1];
  const again = old && EDITOR.exec((await page()).url ?? "")?.[1] === old && (await current()) === "p"; // the empty one an interrupted try left in front
  if (again) for (let i = 0; i < 3 && W.dialog.test(await x.ax(app)); i++) { await x.key(app, "escape"); await sleep(500); }
  else { const u = await accountOf(h, note); await x.go(app, `${HOME(u)}create`, { newTab: !note }); }
  const url = await until("a new presentation", async () => {
    const p = await page();
    if (/^https:\/\/accounts\.google\./.test(p.url ?? "")) throw Object.assign(new Error("Google asks for a sign-in"), { login: true });
    return EDITOR.test(p.url ?? "") && p.loaded !== false && p.url;
  }, 20_000);
  const id = EDITOR.exec(url)[1];
  made(url);
  const slides = await bring(h, file, pick);
  log(`google slides: ${slides} slides in after ${Date.now() - began} ms`);
  // The empty slide of a new presentation has the id "p". Only that one is taken away.
  if ((await current()) === "p") {
    await drop(h);
    await select(h, 1);
    if (slides > 1) await until("the first of the slides", async () => (await current()) !== "p", 5000);
  }
  await press("its name", W.name);
  await x.key(app, "cmd+a");
  await x.type(app, title);
  await x.key(app, "Return");
  await until("its new name", async () => String((await page()).title ?? "").startsWith(title.slice(0, 40)), 6000);
  if (EDITOR.exec((await page()).url ?? "")?.[1] !== id) throw new Error("another page came in front meanwhile");
  return { url: `https://docs.google.com/presentation/d/${id}/edit`, slides, ms: Date.now() - began };
}

/** The presentation at `url` gets the slides that are new or changed in the file, and loses those that are gone. What the user changed on other slides stays. */
export async function changeGoogle(engine, app, url, file, was, now, { signal, sleep = pause, pick = choose } = {}) {
  const h = hands(engine, app, { signal, sleep }), id = EDITOR.exec(url)?.[1], began = Date.now(), steps = plan(was, now);
  const here = async () => { const p = await h.page(); return EDITOR.exec(p.url ?? "")?.[1] === id && p.loaded !== false; };
  if (!(await here())) await h.x.go(app, url, { newTab: true });
  await h.until("the presentation", here, 20_000);
  for (const s of steps) {
    if (s.take.length) { await select(h, s.after); await bring(h, file, pick, s.take); }
    if (s.drop) { await select(h, s.after - s.drop + 1, s.drop - 1); await drop(h); }
  }
  return { url, steps: steps.length, ms: Date.now() - began };
}
