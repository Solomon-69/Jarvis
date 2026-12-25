// Six everyday jobs of several steps. `say` is what the person says, `set` puts everything in place, `right` looks at the real result.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DIR, documents, osa, page, put, read, show } from "./scene.js";

export const TASKS = {
  trip: { say: "Open the trip plan in my Spoken folder, copy only the dates into a new document, then put it next to Safari",
    set: () => { put("trip plan.txt", "Trip to Bergen\nWe leave on 14 March and take the early ferry.\nWalk to the fort if the weather is good.\nThe hut is ours from 16 March to 19 March.\nBack home on 21 March. Bring the good boots.\n"); },
    right: async () => { const t = await documents(), w = await osa('tell application "System Events" to get {position, size} of window 1 of process "TextEdit"'); const [x, , width] = w.split(", ").map(Number);
      return ["14 March", "16 March", "19 March", "21 March"].every((d) => t.split(d).length > 2) && width < 1000 && (x < 40 || x > 600); } },
  boats: { say: "Which boat on this page is the cheapest for three nights, and how much is it in total",
    set: async () => { put("boats.html", page("Boats for hire", "<table><tr><th>Boat<th>A night<th>Cleaning<tr><td>Heron<td>90<td>60<tr><td>Marlin<td>75<td>120<tr><td>Swift<td>100<td>20</table>")); await show("Safari", "boats.html"); },
    right: (a) => /swift/i.test(a) && /320/.test(a) }, // Heron 330, Marlin 345, Swift 320
  receipts: { say: "In my Spoken folder make a folder called Travel, move only the travel receipts into it, and tell me what they add up to",
    set: () => { put("train ticket.txt", "Train Oslo Bergen, 48.50 euros"); put("ferry.txt", "Ferry, 2 people, 31.00 euros"); put("dinner.txt", "Dinner for two, 64.00 euros"); put("lamp.txt", "Desk lamp, 25.00 euros"); },
    right: (a) => { const f = existsSync(join(DIR, "Travel")) ? readdirSync(join(DIR, "Travel")).filter((n) => !n.startsWith(".")).sort().join() : ""; return f === "ferry.txt,train ticket.txt" && /79[.,]50?\b/.test(a); } },
  form: { say: "Fill in this form for Ada Stone, two nights, with a sea view, but don't send it",
    set: async () => { put("form.html", page("Book a cabin", '<form onsubmit="document.title=\'SENT\';return false"><label>Name <input id="n"></label><label>Nights <select id="k"><option>1<option>2<option>3</select></label><label><input type="checkbox" id="v"> Sea view</label><button>Send booking</button></form><script>addEventListener("input",()=>{document.title=`Cabin ${n.value}|${k.value}|${v.checked}`})</script>')); await show("Safari", "form.html"); },
    right: async () => (await osa('tell application "Safari" to get name of document 1')) === "Cabin Ada Stone|2|true" },
  packing: { say: "Make a text file called packing in my Spoken folder with a tent, a stove, no wait not the stove, a lamp, and ten metres of rope",
    set: () => {},
    right: () => { const f = readdirSync(DIR).find((n) => /^packing/i.test(n)); const t = f ? read(f) : ""; return /tent/i.test(t) && /lamp/i.test(t) && /rope/i.test(t) && /(?:10|ten)/i.test(t) && !/stove/i.test(t); } },
  letter: { say: "In the open document change every Tuesday to Thursday, fix the spelling mistakes, and save it",
    set: async () => { put("letter.txt", "Dear Kim,\nThe meeting is on Tuesday. Please recieve the boxes before Tuesday noon.\nI beleive the van comes at nine.\nThanks\n"); await show("TextEdit", "letter.txt"); },
    right: () => { const t = read("letter.txt"); return !/tuesday/i.test(t) && t.split("Thursday").length === 3 && /receive/.test(t) && /believe/.test(t) && /Dear Kim/.test(t); } },
};
