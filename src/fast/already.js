// "Show Path Bar" is not in the menu while the bar is there: "Hide Path Bar" is. That is no failure but the wish fulfilled, and worth
// knowing: on 26 Dec 2026 Jarvis took it for one of its own changes and "put it back" to off.
const PAIRS = [["show", "hide"], ["turn on", "turn off"], ["enable", "disable"], ["enter", "exit"], ["mute", "unmute"], ["lock", "unlock"], ["pin", "unpin"], ["expand", "collapse"], ["start", "stop"], ["add", "remove"]];
const plain = (t) => String(t ?? "").toLowerCase().replace(/[….]+$/, "").replace(/\s+/g, " ").trim();

/** The command that undoes this one: "Show Path Bar" → "hide path bar"; null when it has no counterpart. */
export function counterpart(name) {
  const n = plain(name);
  for (const [a, b] of PAIRS) for (const [x, y] of [[a, b], [b, a]]) if (n.startsWith(`${x} `)) return `${y}${n.slice(x.length)}`;
  return null;
}

/** What to say instead of the error when the menu holds the counterpart of the command that is missing; null when it does not. */
export function already(path, error) {
  const other = counterpart(path.at(-1)), there = /it holds: (.*)$/s.exec(String(error))?.[1]?.split("|").map((s) => s.trim()) ?? [];
  const found = other && /no single menu item/.test(error) ? there.find((i) => plain(i) === other) : null;
  return found ? `nothing to do: the menu offers "${found}", so "${path.at(-1)}" was already so before this task. You did not change it: if things are put back later, leave it as it is` : null;
}
