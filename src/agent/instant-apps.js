// "Delete Memo, download it from GitHub, install it and turn it on": read here in one go, clicked on the screen by native-tools/app-web.js.
// Whatever does not look as expected there stops it, and the usual brain goes on.
const OWNER = /^[\w-]{1,39}$/, NAME = "([\\w][\\w.+-]*)";
const call = (name, args) => ({ name, args });
const NOT_THESE = /^(?:jarvis|claude|finder|safari|it|that|this|app|the)$/i;
const DOWNLOAD = new RegExp(`\\b(?:download|install|reinstall|get)\\s+(?:the\\s+)?(?:(?:newest|latest)\\s+)?(?:version of\\s+)?${NAME}(?:\\s+app)?(?:\\s+again)?(?:\\s+for (?:the |my )?mac)?\\s+(?:from|on|off)\\s+(?:my\\s+)?git ?hub`, "i");
const DELETE = new RegExp(`\\b(?:delete|remove|uninstall|bin)\\s+(?:the\\s+)?${NAME}(?:\\s+app)?\\b`, "i");
/** All the words that may be left once the parts above are read: anything else is more than this plan does. */
const REST = /\b(?:quit|close|open|launch|start|install|download|get|turn|switch|put|then|and|it|that|the|app|again|back|on|in|from|to|my|menu bar|applications?|folder|newest|latest|version|go|git ?hub|please|now|mac|for|of)\b|[\s,.!]/gi;

/** The app a sentence about GitHub is about, even when it is not finished yet; null when that is not clear. */
export function appHeard(t, find) {
  const got = DOWNLOAD.exec(t), it = (n) => /^(?:it|that|this)$/i.test(n);
  if (!got) return null;
  const said = it(got[1]) ? DELETE.exec(t)?.[1] : got[1];
  return !said || it(said) || NOT_THESE.test(said) ? null : find(said) ?? said;
}

/** The clicks for deleting, installing and turning on, or null. `owner`: whose GitHub page (config agent.github). */
export function appsPlan(t, find, owner) {
  if (!owner || !OWNER.test(owner)) return null;
  const got = DOWNLOAD.exec(t);
  if (!got) return null;
  const gone = DELETE.exec(t), it = (n) => /^(?:it|that|this)$/i.test(n);
  const said = it(got[1]) ? gone?.[1] : got[1];
  if (!said || NOT_THESE.test(said) || (gone && !it(gone[1]) && gone[1].toLowerCase() !== said.toLowerCase())) return null;
  if (t.replace(new RegExp(`\\b${said.replace(/[.+]/g, "\\$&")}\\b`, "gi"), "").replace(DELETE, "").replace(REST, "").replace(/delete|remove|uninstall|reinstall|bin/gi, "")) return null;
  const have = find(said), name = have ?? said;
  if (have && !gone && !/\breinstall|\bagain\b/i.test(t)) return null; // the copy that is there would be in the way, and nobody said to delete it
  return { calls: [call("app_web", { name, owner, replace: !!(gone || have) })], app: name };
}
