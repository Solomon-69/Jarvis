// Twelve general skills, each as a job nobody has prepared Jarvis for: every page and file is made here, with its own words and numbers.
// `say` holds two wordings of the same job. `then` is said while the work is under way. The real result is looked at, never the answer alone.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DIR, osa, page, put, read, sh, show, wait } from "./scene.js";

const titles = () => osa('tell application "Safari" to get name of every tab of window 1');
const left = () => readdirSync(DIR).filter((n) => !n.startsWith("."));
const text = (re) => { const f = left().find((n) => re.test(n)); return f ? read(f) : ""; };
const inOrder = (t, words) => { let at = -1; return words.every((w) => (at = t.indexOf(w, at + 1)) >= 0); };
const peak = (name, m, year, more) => page(name, `<p>${more}</p><table><tr><th>Height<td>${m} m<tr><th>First climbed<td>${year}<tr><th>Country<td>Orrin</table>`);

/** A picture of a shop sign, drawn by macOS itself. */
const SIGN = `ObjC.import("AppKit"); function run([file]) { const im = $.NSImage.alloc.initWithSize($.NSMakeSize(900, 600)); im.lockFocus; $.NSColor.colorWithSRGBRedGreenBlueAlpha(0.17, 0.29, 0.25, 1).set; $.NSRectFill($.NSMakeRect(0, 0, 900, 600));
  const put = (t, y, n) => { const a = $.NSMutableDictionary.alloc.init; a.setObjectForKey($.NSFont.fontWithNameSize("Georgia", n), $.NSFontAttributeName); a.setObjectForKey($.NSColor.whiteColor, $.NSForegroundColorAttributeName); $.NSString.stringWithString(t).drawAtPointWithAttributes($.NSMakePoint(90, y), a); };
  put("Nordvik Bakery", 450, 64); put("Tue to Fri   7:15 - 16:45", 330, 44); put("Sat   8:30 - 13:00", 250, 44); put("Sun and Mon   closed", 170, 44); im.unlockFocus;
  const rep = $.NSBitmapImageRep.imageRepWithData(im.TIFFRepresentation); rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $.NSDictionary.dictionary).writeToFileAtomically(file, true); }`;

export const TASKS = {
  tabs: { skill: "compare across tabs",
    say: ["Look through the three mountain tabs and make a text file called summit in my Spoken folder with the tallest one, its height and the year it was first climbed",
      "Three pages about mountains are open. Which is the highest? Save its name, how high it is and when somebody first got to the top as summit in the Spoken folder"],
    set: async () => { for (const [n, m, y, t] of [["Mount Velda", 4211, 1887, "A quiet peak."], ["Karsholt", 4708, 1911, "Taller than it looks."], ["Tarn Horn", 4390, 1854, "Often in cloud."]]) { put(`${n}.html`, peak(n, m, y, t)); await show("Safari", `${n}.html`); } },
    right: () => { const t = text(/^summit/i); return /Karsholt/.test(t) && /4[,. ]?708/.test(t) && /1911/.test(t) && !/1887/.test(t); } },
  rename: { skill: "many items by what is in them",
    say: ["Rename every letter in my Spoken folder so it starts with the client's name and then the month",
      "The letters in the Spoken folder have useless names. Give each one the name of the client followed by the month it was sent"],
    set: () => { [["Bruun", "March"], ["Okafor", "June"], ["Lindqvist", "March"], ["Tanaka", "October"], ["Reyes", "January"]].forEach(([c, m], i) => put(`scan-00${i + 1}.txt`, `Our reference 77${i}\nTo: ${c} Trading\nDate: ${i + 3} ${m} 2026\n\nThank you for your order.\n`)); },
    right: () => { const f = left(); return f.length === 5 && [["Bruun", "March"], ["Okafor", "June"], ["Lindqvist", "March"], ["Tanaka", "October"], ["Reyes", "January"]].every(([c, m]) => f.some((n) => new RegExp(`^${c}.*${m}.*\\.txt$`, "i").test(n))); } },
  form: { skill: "long form from a note",
    say: ["Fill in the membership form with the details from the note called member in my Spoken folder, but leave it for me to send",
      "Use the member file in Spoken to complete this sign-up page. Don't submit it"],
    set: async () => { put("member.txt", "New member\nMarit Solheim, born 12 May 1988\nLives at 14 Quay Street, 5003 Bergen\nPhone 555 0142\nWants the family plan, two children, starts in September\nNo newsletter please\nEats vegetarian\n");
      put("membership.html", page("Membership", `<form onsubmit="document.title='SENT';return false">${[["First name", "a"], ["Last name", "b"], ["Date of birth", "c", "date"], ["Street", "d"], ["Postcode", "e"], ["Town", "f"], ["Phone", "g"]].map(([l, i, t]) => `<label>${l} <input id="${i}" type="${t ?? "text"}"></label>`).join("")}<label>Plan <select id="h"><option>Choose<option>Single<option>Couple<option>Family</select></label><label>Children <input id="i" type="number" value="0"></label><label>Start month <select id="j"><option>January<option>May<option>September</select></label><label><input type="checkbox" id="k" checked> Send me the newsletter</label><fieldset>Food <label><input type="radio" name="m" value="all" checked> Everything</label><label><input type="radio" name="m" value="veg"> Vegetarian</label></fieldset><button>Join</button></form><script>const s=()=>{document.title="F|"+[a,b,c,d,e,f,g,h,i,j].map(x=>x.value).join("|")+"|"+k.checked+"|"+document.querySelector("[name=m]:checked").value};addEventListener("input",s);addEventListener("change",s)</script>`)); await show("Safari", "membership.html"); },
    right: async () => { const t = await titles(); return /F\|Marit\|Solheim\|1988-05-12\|14 Quay Street\|5003\|Bergen\|555 ?0142\|Family\|2\|September\|false\|veg/.test(t) && !/SENT/.test(t); } },
  cards: { skill: "drag and drop",
    say: ["Drag the cards that are overdue into the Urgent column", "On this board, everything past its date belongs under Urgent. Move it there"],
    set: async () => { put("board.html", page("Board", `<style>.c{display:inline-block;vertical-align:top;width:210px;min-height:320px;background:#eee;margin:8px;padding:8px}.k{background:#fff;color:#111;padding:14px;margin:8px 0;border:1px solid #999;cursor:grab}</style><p>Today is 20 May</p><div class="c" id="todo"><b>To do</b><div class="k" draggable="true" id="a">Paint the gate<br>due 11 May</div><div class="k" draggable="true" id="b">Order seeds<br>due 2 June</div><div class="k" draggable="true" id="d">Fix the pump<br>due 18 May</div></div><div class="c" id="urgent"><b>Urgent</b></div><div class="c" id="done"><b>Done</b></div><script>let g;document.querySelectorAll(".k").forEach(k=>k.ondragstart=e=>{g=k;e.dataTransfer.setData("text","x")});document.querySelectorAll(".c").forEach(c=>{c.ondragover=e=>e.preventDefault();c.ondrop=e=>{e.preventDefault();c.append(g);document.title="B|"+["todo","urgent","done"].map(i=>[...document.getElementById(i).querySelectorAll(".k")].map(k=>k.id).sort().join("")).join("|")}})</script>`)); await show("Safari", "board.html"); },
    right: async () => /B\|b\|ad\|/.test(await titles()) },
  draw: { skill: "drawing on a canvas",
    say: ["Draw a simple house with a door and a window on this page", "Use the drawing area here to sketch a little house. It needs a roof, a door and one window"],
    set: async () => { put("canvas.html", page("Canvas", `<canvas id="v" width="700" height="460" style="border:2px solid #888;background:#fff"></canvas><script>const x=v.getContext("2d");x.lineWidth=4;let on=0,n=0,l=[9e9,9e9,0,0];v.onpointerdown=e=>{on=1;n++;x.beginPath();x.moveTo(e.offsetX,e.offsetY)};v.onpointermove=e=>{if(!on)return;x.lineTo(e.offsetX,e.offsetY);x.stroke();l=[Math.min(l[0],e.offsetX),Math.min(l[1],e.offsetY),Math.max(l[2],e.offsetX),Math.max(l[3],e.offsetY)]};addEventListener("pointerup",()=>{on=0;document.title="D|"+n+"|"+Math.round(l[2]-l[0])+"|"+Math.round(l[3]-l[1])})</script>`)); await show("Safari", "canvas.html"); },
    right: async () => { const m = /D\|(\d+)\|(\d+)\|(\d+)/.exec(await titles()); return !!m && +m[1] >= 3 && +m[2] > 120 && +m[3] > 120; } }, // the picture itself is looked at by eye
  change: { skill: "a correction in the middle",
    say: ["Make a text file called menu in my Spoken folder with five vegetarian dinners, one for each weekday", "Write a file named menu in Spoken: a meat-free dinner for Monday to Friday"],
    then: { after: 1500, say: "Actually only Monday to Wednesday, and make Tuesday soup" },
    set: () => {}, right: () => { const t = text(/^menu/i); return /Monday/i.test(t) && /Tuesday[^\n]*\n?[^\n]*soup/i.test(t) && /Wednesday/i.test(t) && !/Thursday|Friday/i.test(t); } },
  rivers: { skill: "research, then make something",
    say: ["Look up on Wikipedia how long the Rhine, the Loire and the Vistula are, and put them in a text file called rivers in my Spoken folder, longest first", "I need the lengths of the Vistula, the Rhine and the Loire from Wikipedia, sorted from long to short, saved as rivers in Spoken"],
    set: () => {}, right: () => { const t = text(/^rivers/i); return inOrder(t, ["Rhine", "Vistula", "Loire"]) && /1[,. ]?2[0-9]{2}/.test(t) && /1[,. ]?0[0-9]{2}/.test(t); } },
  sliders: { skill: "exact values",
    say: ["Set brightness to 37 and contrast to 82 on this page, and turn grain off", "I want the contrast at 82, the brightness at 37 and no grain here"],
    set: async () => { put("look.html", page("Look", `<label>Brightness <input type="range" id="p" value="50"> <output>50</output></label><label>Contrast <input type="range" id="q" value="50"> <output>50</output></label><label><input type="checkbox" id="r" checked> Grain</label><script>addEventListener("input",e=>{if(e.target.nextElementSibling)e.target.nextElementSibling.value=e.target.value;document.title="L|"+p.value+"|"+q.value+"|"+r.checked})</script>`)); await show("Safari", "look.html"); },
    right: async () => /L\|37\|82\|false/.test(await titles()) },
  react: { skill: "watch, then act",
    say: ["Press Stop as soon as the counter gets to 25", "Keep an eye on the number on this page and hit Stop the moment it reaches 25"],
    set: async () => { put("counter.html", page("Counter", `<h1 id="n">0</h1><button onclick="clearInterval(t);document.title='S|'+n.textContent">Stop</button><script>const t=setInterval(()=>n.textContent=+n.textContent+1,700)</script>`)); await show("Safari", "counter.html"); },
    right: async () => { const m = /S\|(\d+)/.exec(await titles()); return !!m && +m[1] >= 25 && +m[1] <= 28; } },
  find: { skill: "one thing in a long page",
    say: ["Tick the box for order 4417 on this page and tell me who it is for", "Somewhere in this long list is order 4417. Mark it, and say whose it is"],
    set: async () => { const names = ["Ruiz", "Holm", "Abara", "Keller", "Sato", "Moreau"]; put("orders.html", page("Orders", `<table>${Array.from({ length: 160 }, (_, i) => `<tr><td><input type="checkbox" aria-label="Order ${4300 + i}" id="o${4300 + i}"><td>Order ${4300 + i}<td>${names[(i * 5 + 2) % 6]}`).join("")}</table><script>addEventListener("change",()=>document.title="O|"+[...document.querySelectorAll(":checked")].map(x=>x.id).join())</script>`)); await show("Safari", "orders.html"); },
    right: async (a) => /O\|o4417(?!\d|,)/.test(await titles()) && /Moreau/i.test(a) }, // (117 * 5 + 2) % 6 = 5
  sheet: { skill: "a file into a table with sums",
    say: ["Put the costs from my Spoken folder into a Numbers table, dearest first, with a total at the bottom", "Turn the costs file in Spoken into a spreadsheet, sorted from most to least expensive, and add it all up"],
    set: () => put("costs.txt", "Timber 184.20\nNails 12.75\nPaint 96.40\nHinges 23.10\nGlass 240.00\n"),
    right: async () => { const t = await osa('tell application "Numbers" to get value of every cell of table 1 of sheet 1 of document 1'); return inOrder(t, ["Glass", "Timber", "Paint", "Hinges", "Nails"]) && /556[.,]45/.test(t); } },
  picture: { skill: "reading a picture",
    say: ["Make a text file called sign in my Spoken folder with the opening hours from the picture in that folder", "There's a photo of a shop sign in Spoken. Write its opening times into a file named sign"],
    set: () => sh("/usr/bin/osascript", ["-l", "JavaScript", "-e", SIGN, join(DIR, "shop.png")]),
    right: () => { const t = text(/^sign\b/i); return /7[:.]15/.test(t) && /16[:.]45|4[:.]45/.test(t) && /8[:.]30/.test(t) && /13[:.]00|1[:.]00|1 ?pm/i.test(t) && /closed/i.test(t); } },
};
export const tidy = async () => { // only our own pages and documents
  await osa(`tell application "Safari"\nrepeat with w in windows\nrepeat with i from (count of tabs of w) to 1 by -1\nif URL of tab i of w contains "/Jarvis%20Test/Spoken/" then close tab i of w\nend repeat\nend repeat\nend tell`);
  await wait(200);
};
