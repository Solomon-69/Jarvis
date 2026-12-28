// Apple's own writing apps do nothing on cmd+End; there the end of the page is cmd+Down. A sentence meant for the end of a page was typed at its very
// top, above the title (28 Dec 2026). Word and browsers know cmd+End, so nothing changes there.
const APPLE_PAGES = /^(?:textedit|notes|mail|stickies|pages)$/i;
export function ownKey(step, app) {
  if (typeof step?.key !== "string" || !APPLE_PAGES.test(String(app ?? ""))) return step;
  const key = step.key.trim().replace(/^((?:(?:cmd|command|meta|ctrl|control|shift)\+)*)(home|end)$/i, (all, mods, end) =>
    (/cmd|command|meta|ctrl|control/i.test(mods) ? `${/shift/i.test(mods) ? "shift+" : ""}cmd+${/end/i.test(end) ? "down" : "up"}` : all));
  return key === step.key.trim() ? step : { ...step, key };
}
