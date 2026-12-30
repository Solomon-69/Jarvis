// Presses a button of the page in front by its name, through what the page tells assistive apps: for menus of games Jarvis plays by itself.
/** `names`: a pattern for the whole name. True when there was such a button. */
export async function pressed(x, app, names) {
  const at = String(await x.ax(app).catch(() => "")).split("\n").map((l) => new RegExp(`^\\s*(\\d+) button (?:${names})\\s*$`, "i").exec(l)?.[1]).find(Boolean);
  if (at === undefined) return false;
  const e = await x.op("element", { app, index: Number(at) }, 3000);
  await x.clickPoint(app, [e.left + e.width / 2, e.top + e.height / 2]);
  return true;
}
