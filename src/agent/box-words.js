// "Close that box", "force eject it", "press Don't Save": words about a box that is open now need nobody to think about them. The box is read
// and its button pressed in about a quarter of a second, through the same guarded press and the same fixed rules as every other one
// (native-tools/popup.js). Whatever is not plain, or did not work, goes to the deciding agent as before.
import { decide } from "./popups.js";

const BOX = /\b(?:pop.?ups?|box|dialog(?:ue)?|alert|prompt|warning|notice|error message|message)\b/i;
const CLOSE = /\b(?:close|dismiss|cancel|ignore|get rid of|remove|clear|hide)\b|\bgo away\b/i;
const PRESS = /\b(?:press|click|hit|tap|choose|select|say|pick)\b/i;
const MORE = /\b(?:and|then|after|also|but|unless|if|except|don.?t|do not|not|never|why|what|which|how|who)\b/i;
const COMMON = /^(?:ok(?:ay)?|cancel|close|open|save|delete|yes|no|done|quit|continue|show|options?|later|details)$/i;
/** The ways out of a box that change nothing, the plainest first. */
const OUT = [/^ignore$/i, /^close$/i, /^cancel$/i, /^dismiss$/i, /^not now$/i, /^later$/i, /^(?:ok|okay|got it|done)$/i];

const plain = (s) => String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[“”"…]|\.{3}/g, " ").replace(/\s+/g, " ").trim();
const holds = (words, name) => new RegExp(`(?:^|[^\\p{L}\\p{N}'])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^\\p{L}\\p{N}'])`, "u").exec(words);

/** Could these words be about a box at all? Cheap: the boxes are read only when it says yes. */
export function mayMeanBox(text) {
  const w = plain(text);
  return !!w && w.split(" ").length <= 18 && (BOX.test(w) || PRESS.test(w) || w.split(" ").length <= 5);
}

/** The one button that is plainly meant, {popup, button}, or null. `popups` as the helper reads them. */
export function meantButton(text, popups) {
  if (!mayMeanBox(text)) return null;
  const words = plain(text), open = (popups ?? []).filter((p) => p.kind !== "banner" && !p.password && p.buttons?.length && decide(p).how !== "hand");
  const named = open.flatMap((popup) => popup.buttons.map((button) => ({ popup, button, name: plain(button) })))
    .filter(({ name }) => name && holds(words, name) && (!COMMON.test(name) || PRESS.test(words)));
  if (named.length) {
    const best = named.sort((a, b) => b.name.length - a.name.length)[0];
    // Two buttons named ("Save, not Don't Save"), or the same one in two boxes: somebody has to think.
    if (named.some((n) => n !== best && (n.popup !== best.popup || !best.name.includes(n.name)))) return null;
    const rest = words.replace(best.name, " ");
    if (MORE.test(rest) || !(BOX.test(words) || PRESS.test(words) || rest.split(" ").filter(Boolean).length <= 3)) return null;
    return { popup: best.popup, button: best.button };
  }
  if (open.length !== 1 || !BOX.test(words) || !CLOSE.test(words) || PRESS.test(words) || MORE.test(words)) return null;
  const { buttons } = open[0], button = OUT.map((re) => buttons.find((b) => re.test(plain(b)))).find(Boolean);
  return button ? { popup: open[0], button } : null;
}

/** Does what the words ask when they plainly mean one button of an open box. True when the task is done. */
export async function answerBox(run) {
  const x = run.rt?.engine?.x;
  if (typeof x?.popups !== "function" || run.context?.point?.marks?.length || !mayMeanBox(run.instruction)) return false;
  const meant = meantButton(run.instruction, await x.popups().catch(() => []));
  if (!meant || run.result) return false;
  const r = await run.execute("system_popup", { action: "press", button: meant.button });
  if (r.isError || run.result || run.inbox.length) return false;
  run.finish(true, `Pressed “${meant.button.replace(/…$/, "")}”; the box is closed.`);
  return true;
}
