// Lists to tick off in Notes. A script can write only text: a "☐" that cannot be tapped (ticks, 27 Dec 2026), and a script that adds a line to a note
// with real circles turns them into dots and forgets what was ticked. So both are done by hand, with Notes' own Checklist.
const BOX = /^\s*(?:[-*•]\s+)?(?:(☐|⬜️?|□|\[ ?\])|(☑️?|✅|✔️?|\[[xX]\]))\s*/u;

export const hasBoxes = (text) => String(text ?? "").split(/\r?\n/).some((l) => BOX.test(l));
/** The words of a line without its box. */
export const unboxed = (line) => String(line).replace(BOX, "");
/** What a script would spoil in a note: lists (they may have circles), tables, pictures. */
export const spoiltByScript = (body, attachments = 0) => attachments > 0 || /<(?:ul|ol|table|img|object)\b/i.test(String(body));

const LIST = "cmd+shift+l", TICK = "cmd+shift+u";
/** The keys and words that write these lines with real circles. `inList`: the cursor already stands in a list. */
export function boxSteps(text, inList = false) {
  const out = [], put = (t) => { const l = out.at(-1); if (l?.type !== undefined) l.type += t; else out.push({ type: t }); };
  let on = inList;
  String(text).split(/\r?\n/).filter((l) => !inList || l.trim()).forEach((line, i) => {
    const m = BOX.exec(line), box = Boolean(m) || (inList && on && line.trim() !== "");
    if (i) put("\n");
    if (box !== on) out.push({ key: LIST });
    on = box; put(unboxed(line));
    if (m?.[2]) out.push({ key: TICK });
  });
  return out.filter((s) => s.type !== "");
}
