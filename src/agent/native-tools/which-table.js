// Which of the open Numbers documents is meant. Numbers opens the tables of last time again by itself, in front of the new one: "Claire gives
// thirty now" was written into a table of phones, and Jarvis said that it was done (27 Dec 2026). So a table is taken by its name; without a name
// only when there is nothing to confuse it with. Numbers also names a new table by itself after a while ("Untitled" becomes "Phone and Weight
// Data"), so Jarvis's own table is known by its number, and by every name it had.
import { asq } from "./sh.js";

const LASTS = 2 * 60 * 60 * 1000;
const plain = (name) => String(name ?? "").replace(/\.(?:numbers|csv)$/i, "").trim();
let made = { id: "", names: [], at: 0 };

/** The table Jarvis made or changed last: its name, and its number where Numbers told it. */
export function madeTable(name, id = "", now = Date.now()) {
  const same = made.id && made.id === id;
  made = { id, names: [...new Set([...(same ? made.names : []), plain(name)])].filter(Boolean), at: now };
}
export const lately = (now = Date.now()) => (now - made.at < LASTS ? made : { id: "", names: [] });

/** AppleScript lines, inside Numbers, that set `d` to the document called `name`, or return an error that names the open ones. */
export function chooseTable(name = "", last = lately()) {
  const want = plain(name), own = !want || last.names.some((n) => n.toLowerCase() === want.toLowerCase());
  return `if (count of documents) is 0 then return "error: no open Numbers document"
      set want to ${asq(want)}
      set d to missing value
      set likely to missing value
      set mine to missing value
      set seen to {}
      repeat with i from 1 to count of documents
        set n to name of document i
        set k to id of document i
        set end of seen to n
        if want is not "" and d is missing value and (n is want or n is (want & ".numbers")) then set d to document id k
        if want is not "" and likely is missing value and n starts with want then set likely to document id k
        if ${own ? `(k is ${asq(last.id)} or ${asq(last.id)} is "") and (k is ${asq(last.id)}${last.names.map((x) => ` or n starts with ${asq(x)}`).join("")})` : "false"} and mine is missing value then set mine to document id k
      end repeat
      set AppleScript's text item delimiters to "”, “"
      if d is missing value then set d to mine
      if d is missing value then set d to likely
      if want is "" and (count of seen) > 1 and d is not missing value and id of d is not id of document 1 then return "error: several tables are open, nothing was changed: “" & (seen as text) & "”. Give the one you mean as document; the one of this conversation is “" & (name of d) & "”"
      if d is missing value and want is not "" then return "error: no open Numbers document is called “" & want & "”. Open are “" & (seen as text) & "”"
      if d is missing value then set d to document id (id of document 1)`;
}
