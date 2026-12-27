// {type: "70%", into: "Dock Size"}: a slider is set, not typed into. A press on it would throw its knob to the middle.
const LINE = (n) => new RegExp(`^\\s*${n} (?:slider|value indicator)\\b.*$`, "m");

/** What was asked for: { percent } or { value } in the slider's own unit; null when it is no number. */
export function howFar(text) {
  const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*(%|percent)?\s*$/i.exec(String(text ?? ""));
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  return m[2] ? { percent: n } : { value: n };
}

/** Whether element `at` of the window read last is a slider. */
export const isSlider = (at, dump) => Number.isInteger(at) && LINE(at).test(dump ?? "");

/** Moves it and says where it stands now. */
export async function setSlider(x, app, at, text) {
  const far = howFar(text);
  if (!far) throw new Error(`a slider takes a number, best a percentage: {type: "70%", into: ${at}}`);
  const r = await x.op("slider", { app, element: at, ...far }, 8000);
  if (!r.there) throw new Error(`the slider went from ${r.was}% to ${r.now}% and no further (wanted ${r.goal}%)`);
  return `the slider went from ${r.was}% to ${r.now}%`;
}
