// press_here: "click Save", "press the Share button": something in the app in front by its name, without an agent. The names on the screen are
// read while the words are still being spoken (warmNames) and the one that sounds like what was said is pressed (name-match.js). Nothing
// that fits, or two that fit alike, is an error, and the request goes to the agent. The guard judges the press like any other (src/rules/).
import { frontApp } from "../../executor/pen.js";
import { bestName } from "../name-match.js";
import { controls } from "./press-named.js";

const FRESH_MS = 1500, KEPT_MS = 3500, OWN = "com.solomon.macpilot", TWICE = 2;
const SURE = 0.85; // how alike a name must be when the word for pressing was itself heard wrongly
const WHOLE = 0.98; // while the name may still go on ("click start" … "click styles") only this one, as it is written, is pressed
export const HALF_SAID = "the name may not have been said to its end";
/** Words that say something on the screen is to be pressed. */
export const PRESSING = /\b(?:click|press|tap|hit|push|select|choose|tick|check|clique|appuie|sélectionne|choisis)\b/i;
const last = { app: "", at: 0, ax: null, since: 0 };
const FILLS_MS = 2500, LOOK_MS = 250; // a window that has just come fills up: its names are looked for again

const read = async (x, app, now = Date.now) => {
  if (last.app === app && now() - last.at < (last.kept ? KEPT_MS : FRESH_MS) && last.ax) return last.ax;
  if (last.app !== app) last.since = now();
  Object.assign(last, { app, at: now(), ax: x.ax(app).catch(() => "") });
  return last.ax;
};
const inFront = async (front) => { const f = await front().catch(() => null), app = f?.bundle || f?.name; return app && app !== OWN ? app : null; };

/** Reads what can be pressed in the app in front, ahead of the press; the names go to the recogniser as well. */
export async function warmNames(rt, { front = frontApp } = {}) {
  const x = rt?.engine?.x, app = typeof x?.ax === "function" ? await inFront(front) : null;
  if (!app) return { app: null, names: [] };
  const names = controls(await read(x, app)).filter((c) => !c.disabled).map((c) => c.names[0]).filter((n) => n && n.length > 1 && n.length < 41);
  return { app, names: [...new Set(names)] };
}

/** A sound may press something at any moment: the names are read again and again, and count a little longer (sound-rules.js). */
export async function keepNames(rt) { last.kept = true; const f = await inFront(frontApp); if (f && typeof rt?.engine?.x?.ax === "function") { last.at = 0; await read(rt.engine.x, f); } }
export const letNames = () => { last.kept = false; };

/** While "click …" is still being said: the names on the screen are read, and the recogniser listens for them. */
export function hearNames(rt, text, { now = Date.now, front } = {}) {
  if (!PRESSING.test(text) || now() - (rt.namesAt ?? 0) < FRESH_MS) return null;
  rt.namesAt = now();
  return warmNames(rt, front && { front }).then(({ names }) => { if (names.length) rt.voice?.names(names); return names; }, () => []);
}

/** No such button: the app may have a menu command of that name. */
async function menuNamed(engine, app, said, kind, { signal, agent }) {
  if (kind || typeof engine.x.menus !== "function") return null;
  const items = (await engine.x.menus(app).catch(() => [])).filter((m) => Array.isArray(m.path) && !m.off && !m.holds), best = bestName(said, items.map((m) => m.path.at(-1)));
  const hits = best?.name ? items.filter((m) => m.path.at(-1) === best.name) : [];
  if (hits.length !== 1) return null;
  const r = await engine.plan({ app, steps: [{ menu: hits[0].path }] }, { signal, onStep: (s) => agent?.onStep?.(s) });
  return r?.ok === false ? null : { app, text: `ok: Chose “${best.name}” in the ${hits[0].path[0]} menu.` };
}

export async function runPressHere({ name, kind, loose, looks, early, now: urgent } = {}, { rt, agent, signal, front = frontApp } = {}) {
  const engine = rt?.engine, x = engine?.x, word = String(name ?? "").trim();
  let said = word;
  if (!said || typeof x?.ax !== "function") return { text: "error: name is required" };
  try {
    const app = await inFront(front);
    if (!app) return { text: "error: no app is in front" };
    const pick = async () => {
      const all = controls(await read(x, app)).filter((c) => !c.disabled);
      said = urgent && all.some((c) => c.names.some((n) => String(n).trim().toLowerCase() === `${word} now`.toLowerCase())) ? `${word} now` : word; // "click Update now": "Update Now" when there is one
      const of = kind ? all.filter((c) => c.role.includes(kind)) : [];
      for (const list of [of, all]) { const names = list.flatMap((c) => c.names), best = list.length ? bestName(said, names) : null; if (best) return { ...best, goesOn: names.some((n) => n && n !== best.name && n.toLowerCase().startsWith(String(best.name).toLowerCase())), hits: best.name ? list.filter((c) => c.names.includes(best.name)) : [] }; }
      return null;
    };
    let best = await pick();
    if (early && !(best?.score >= WHOLE && !best.goesOn)) return { text: `error: ${HALF_SAID}` };
    if (looks && !(best?.score >= WHOLE && best.hits.length === 1)) return { text: `error: “${said}” says where it is or what it looks like, and nothing here has that name` };
    if (!best) { last.at = 0; best = await pick(); } // the screen has changed since it was read
    while (!best && !signal?.aborted && Date.now() - last.since < FILLS_MS) { await new Promise((r) => setTimeout(r, LOOK_MS)); last.at = 0; best = await pick(); }
    if (loose && !(best?.score >= SURE)) return { text: `error: nothing here is called “${said}”` };
    if (!best) return (await menuNamed(engine, app, said, kind, { signal, agent })) ?? { text: `error: nothing here is called “${said}”` };
    if (best.unclear) return { text: `error: “${said}” could be ${best.unclear.map((n) => `“${n}”`).join(" or ")}` };
    if (best.hits.length > TWICE) return { text: `error: ${best.hits.length} things here are called “${best.name}”` };
    const press = () => engine.plan({ app, steps: [{ click: best.hits[0].index }] }, { signal, onStep: (s) => agent?.onStep?.(s) });
    let r = await press();
    if (r?.ok === false && last.kept) { last.at = 0; const now = await pick(); if (now?.hits?.length === 1) { best = now; r = await press(); } } // read a moment ago, and gone since
    last.at = 0;
    return r?.ok === false ? { text: `error: ${r.failed?.error ?? "the press did not go through"}` } : { app, text: `ok: Pressed “${best.name}”.` };
  } catch (e) { last.at = 0; return { text: `error: ${e.message}` }; }
}

const NOT_A_NAME = /^(?:it|that|this|there|here|one|them|enter|return|escape|esc|space(?: ?bar)?|tab|delete|backspace|command|control|option|shift|play|pause|ok|okay|yes|no|allow|cancel|everything|all|the .* one)$|\b(?:key|keys|shortcut|first|second|third|fourth|fifth|last|next to|above|below|left of|right of|times|twice|then|so that|until|pop.?up|where|which|that says)\b|\b(?:command|control|option|shift|cmd|ctrl|alt)\b/i;
// "The blue button", "the button on the left", "that one at the top": where a thing is or what it looks like, not its name. A thing really
// called so is pressed; else the agent, which sees the screen, gets it at once instead of after FILLS_MS, and nothing that only sounds alike is pressed.
const LOOK = "left|right|top|bottom|middle|cent(?:re|er)|upper|lower|corner|other|big|bigger|biggest|large|small|smaller|tiny|round|red|blue|green|yellow|orange|purple|pink|black|white|gr[ae]y|brown|dark|light";
const THING = "one|thing|button|link|icon|sign|picture|image|photo|box|field|tab|menu|row|card|arrow|text|symbol|logo|square|circle";
const ALL_LOOK = new RegExp(`^(?:(?:that|this|the|${LOOK}|${THING})(?:[ -]|$))+$`, "i"), HAS_LOOK = new RegExp(`\\b(?:${LOOK})\\b`, "i");
const AT_PLACE = /\b(?:on|at|in|to) the (?:far |very |upper |lower |top |bottom )?(?:left|right|top|bottom|middle|cent(?:re|er)|corner)\b/i;
const describes = (name, kind) => AT_PLACE.test(name) || (HAS_LOOK.test(name) && ALL_LOOK.test(name) && (!!kind || /\s/.test(name)));

/** The call for "click Save", or null when it names nothing by its name. */
export function pressHere(t) {
  const m = /^(?:please )?(?:click|press|tap|hit|push|select|choose)(?: on)? (?:the |my )?["“]?(.{2,40}?)["”]?(?: (button|link|tab|check ?box|icon|menu|option|field|switch))?(?: (?:for me|please|(?<!\bnot )now))?$/i.exec(String(t).trim().replace(/[.!?]+$/, ""));
  if (!m || NOT_A_NAME.test(m[1])) return null;
  const kind = { button: "button", link: "link", tab: "tab", checkbox: "check", "check box": "check", switch: "switch" }[m[2]?.toLowerCase()];
  // "Desktop & Dock" is one name; "click save and share" is two things, so with an "and" the whole of it has to be there.
  return { name: "press_here", args: { name: m[1], ...(kind && { kind }), ...(describes(m[1], m[2]) && { looks: true }), ...(/\band\b/i.test(m[1]) && { loose: true }) } };
}

// The short word before the name is what recognisers get wrong most ("Tab follow", "Chris back", "Presse de char button", "Tapstar").
const MISHEARD = /^(?:(?:tab|tat|ta|top|tep|tapped|tack|cap|clic|clique|clicks|clicked|glit|clip|cleek|quick|flick|presse|pres|prez|press's|chris|crest|dress|bless|bress|précis|hits|heat|pushed) (?:(?:on|onto|de|en|un|the|a) ){0,2}|(?:tap|tab|click|clic|press|précis)(?=\p{L}{2,}))(\p{L}.{1,30}?)(?: (?:button|buton|bouton|butt?on|tab|link))?$/iu;
/** The same with its first word misheard: pressed only when something on the screen clearly has that name. Null when it cannot be one. */
export function pressHeard(t) {
  const m = MISHEARD.exec(String(t).trim().replace(/[.!?…]+$/, ""));
  return !m || NOT_A_NAME.test(m[1]) || m[1].split(" ").length > 4 ? null : { name: "press_here", args: { name: m[1], loose: true } };
}
