// Keys that stay down: {hold: "w+a", ms: 1500}, {hold: [{key: "Up", at: 0, ms: 3000}, {key: "Left", at: 800, ms: 400}]} (a whole drive in one step),
// {keydown: "w"} until {keyup: "w"} or {keyup: true}. The helper lets go of everything on Stop (native Halt.swift, HeldKeys.swift).
export const HELD_STEPS = ["hold", "keydown", "keyup"];
export const LONGEST_MS = 600_000;
const MODIFIER = /^(?:cmd|command|super|meta|ctrl|control|alt|opt|option|shift|fn)$/i;

const names = (v) => (Array.isArray(v) ? v : [v]).flatMap((k) => String(k ?? "").trim() === "+" ? ["+"] : String(k ?? "").split(/[+\s]+/)).filter(Boolean);

/** The presses of a hold step as [{key, at, ms}], or an error that says what is missing. */
export function presses(step) {
  const v = step.hold, many = Array.isArray(v) && v.some((p) => p && typeof p === "object");
  const each = (key, at, ms) => names(key).map((k) => ({ key: k, at: Math.round(Number(at) || 0), ms: Math.round(Number(ms)) }));
  // In a 3D view that has taken the mouse: {look: [right, down]} turns it, {button: "left"} shoots or digs, beside the keys.
  const mouse = (p) => {
    const t = { at: Math.round(Number(p.at) || 0), ms: Math.round(Number(p.ms ?? step.ms ?? (p.look ? 250 : 80))) };
    if (!p.look) return [{ button: p.button === "right" ? "right" : "left", ...t }];
    const by = [].concat(p.look).map(Number);
    if (by.length !== 2 || !by.every(Number.isFinite)) throw new Error("look needs two numbers, [right, down]: {look: [300, 0], ms: 250}; to the left and up they are below zero");
    return [{ look: by.map(Math.round), ...t }];
  };
  const all = many ? v.flatMap((p) => (p.look || p.button ? mouse(p) : each(p.key ?? p.keys, p.at, p.ms ?? step.ms))) : each(v, 0, step.ms);
  if (!all.length) throw new Error('hold needs a key, for example {hold: "w+a", ms: 1500}');
  if (all.some((p) => !(p.ms > 0))) throw new Error('hold needs ms, how long the key stays down; for a key without an end use {keydown: "w"} and later {keyup: "w"}');
  if (all.some((p) => p.at < 0 || p.at + p.ms > LONGEST_MS)) throw new Error("one hold lasts ten minutes at most; for longer use keydown and keyup");
  return all;
}

/** Every key as it would work together with the modifiers held in the same step ("cmd" and "q" is cmd+q), for the fixed rules. */
export function chords(keys) {
  const mods = keys.filter((k) => MODIFIER.test(k)), plain = keys.filter((k) => !MODIFIER.test(k));
  return plain.map((k) => [...mods, k].join("+"));
}

export async function heldStep(x, app, step, { signal, on }) {
  if (typeof x.holdKeys !== "function") throw new Error("holding keys is not available here");
  if ("keyup" in step) { const all = step.keyup === true || step.keyup === "all"; return `let go; ${await x.keysUp(app, all ? null : names(step.keyup))} still down`; }
  if ("keydown" in step) {
    const keys = names(step.keydown);
    if (!keys.length) throw new Error('keydown needs a key, for example {keydown: "w"}');
    await on("key", null, null, step.keydown);
    await x.keysDown(app, keys);
    return `${keys.join(" and ")} stay down until keyup`;
  }
  const list = presses(step);
  const named = [...new Set(list.map((p) => p.key ?? (p.look ? "look" : "mouse")))];
  await on("key", null, null, named.join("+"));
  if (signal?.aborted) throw signal.reason ?? new Error("aborted");
  const ms = await x.holdKeys(app, list);
  return `held ${named.join(", ")} for ${(ms / 1000).toFixed(1)} s`;
}
