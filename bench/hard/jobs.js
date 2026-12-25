// The hard jobs: what people ask for in one breath that takes several steps, across apps and sites. `ready` prepares, `say` is what is
// said, `right(answer)` reads the result back without Jarvis (`after`: where macOS lets only
// Jarvis look, a second question whose answer is checked), `tidy` and `undo` remove what the job made outside its folder. The first eight
// follow the kinds of tasks on openskydive.bot/benchmarks-everyday.html.
import { DIR, closeOwn, NAME, at, colour, has, list, media, osa, page, pdf, put, quit, read, sh, show, url, urls, wait } from "./kit.js";

const F = `${NAME} folder in Documents`;
const TABLE = [["Region", "Units", "Price"], ["North", "412", "18"], ["South", "387", "21"], ["West", "295", "17"]];
const numbers = () => osa('tell application id "com.apple.Numbers" to get value of every cell of table 1 of active sheet of front document');
const PAGES = "com.apple.Pages", NUMBERS = "com.apple.Numbers";
const newNumbers = () => sh("pgrep", ["-f", "/Numbers Creator Studio.app/"]);
const ownNumbers = async () => { if (sh("pgrep", ["-f", "/Applications/Numbers.app/"])) await osa('tell application id "com.apple.iWork.Numbers" to quit'); if (!newNumbers()) return; await closeOwn(NUMBERS, ["North", "Heron"]); await osa(`tell application id "${NUMBERS}" to quit saving no`); for (let i = 0; i < 40 && newNumbers(); i++) await wait(200); }, ownPages = async () => { await closeOwn(PAGES, ["Alex"]); await osa(`tell application id "${PAGES}" to quit saving no`); };
const safari = () => quit("Safari");
const PAGE = "<title>keys 0</title><h1>2048</h1><script>let n=0;addEventListener('keydown',e=>{if(e.key.startsWith('Arrow')){n++;document.title='keys '+n}})</script>";

export const JOBS = [
  { id: "html-page", apps: ["TextEdit", "Safari"], ready: safari, say: `In TextEdit, write a small HTML page with a heading 'Fish facts' and three bullet points, save it as fish.html in the ${F}, then open it in Safari.`,
    right: async () => /<h1[^>]*>\s*Fish facts/i.test(read("fish.html")) && (read("fish.html").match(/<li/gi) ?? []).length >= 3 && /fish\.html/.test(await urls()) },
  { id: "pages-letter", apps: ["Pages"], say: "Create a new Pages document and write a short letter to Alex inviting them to Friday's demo at 3 PM.",
    right: async () => { const t = await osa('tell application id "com.apple.Pages" to get body text of front document'); return /Alex/.test(t) && /Friday/i.test(t) && /\b3\b|15:00/.test(t) && t.split(/[\r\n\u2028\u2029]+/).length > 1; },
    ready: ownPages, tidy: ownPages },
  { id: "rename-files", apps: ["Finder"], ready: () => { ["IMG_2231.png", "IMG_2240.jpg", "beach.png", "DSC0012.jpg", "zebra.png"].forEach((f, i) => put(`photos/${f}`, `photo ${i}`)); },
    say: `Rename the five files in the photos folder inside the ${F} to trip-1 to trip-5, keeping their extensions.`,
    right: () => { const f = list("photos"); return f.length === 5 && f.every((x, i) => new RegExp(`^trip-${i + 1}\\.(png|jpg)$`).test(x)) && new Set(f.map((x) => read("photos", x))).size === 5; } },
  { id: "pdf-to-sheet", apps: ["Numbers"], ready: async () => { await ownNumbers(); pdf("sales.pdf", TABLE.map((r) => r.map((c) => c.padEnd(14)).join(""))); }, say: `Copy the table from sales.pdf in the ${F} into a new Numbers sheet.`,
    right: async () => { const t = await numbers(); return TABLE.flat().every((v) => t.includes(v)); }, tidy: ownNumbers },
  { id: "reminder", apps: ["Reminders"], say: "Add a reminder 'Call the dentist about the bridge' for tomorrow at 9 AM.",
    after: ["List my open reminders that have the word bridge in them, with the day and the hour.", (a) => /dentist/i.test(a) && /tomorrow|\b(?:26|27|28|29|30|31|[1-9])\b/i.test(a) && /\b9\b|09:00/.test(a)], undo: "Delete the reminder 'Call the dentist about the bridge'." },
  { id: "shortcut", apps: ["Shortcuts"], say: "Create a shortcut named 'Say Hello Jarvis' that shows the text Hello.", right: () => sh("shortcuts", ["list"]).includes("Say Hello Jarvis"),
    undo: "Delete the shortcut 'Say Hello Jarvis'." },
  { id: "red-frame", apps: ["QuickTime Player"], ready: async () => { media("clip.mov", ["-f", "lavfi", "-i", "color=c=blue:s=640x360:d=12:r=30", "-f", "lavfi", "-i", "color=c=red:s=640x360:d=1:r=30", "-f", "lavfi", "-i", "color=c=green:s=640x360:d=7:r=30", "-filter_complex", "[0][1][2]concat=n=3:v=1", "-pix_fmt", "yuv420p"]); show("-a", "QuickTime Player", at("clip.mov")); await wait(2500); },
    say: "In QuickTime, go to the frame where the screen turns red.", right: async () => { const t = Number(await osa('tell application "QuickTime Player" to get current time of front document')); return t >= 11.95 && t <= 13; }, tidy: () => quit("QuickTime Player") },
  { id: "game-keys", apps: ["Safari"], ready: async () => { await safari(); put("2048.html", PAGE); await page("2048.html", "keys"); }, say: "Play the 2048 game that's open in Safari: press up, left, down, right five times.",
    right: async () => Number((await osa('tell application "Safari" to get name of front document')).match(/keys (\d+)/)?.[1] ?? 0) >= 20 },

  { id: "sort-total", apps: ["Numbers"], ready: async () => { await ownNumbers(); put("boats.csv", "Boat,Races,Total\nHeron,4,310\nTeal,5,720\nCoot,3,190\nSwan,6,540\n"); show("-b", NUMBERS, at("boats.csv")); for (let i = 0; i < 40 && !(await numbers()).includes("Heron"); i++) await wait(300); },
    say: "In the Numbers table that's open, sort it by Total with the biggest first, then add a row at the bottom with the sum of Total.", tidy: ownNumbers,
    right: async () => { const v = await numbers(); const i = (n) => v.indexOf(n); return i("Teal") > 0 && i("Teal") < i("Swan") && i("Swan") < i("Heron") && i("Heron") < i("Coot") && /1[.,]?760/.test(v.slice(i("Coot"))); } },
  { id: "edit-notice", apps: ["TextEdit"], ready: async () => { put("n.txt", "Regatta notice\nThe race is on Tuesday at noon.\nBoats must be in the water by Tuesday morning.\nOn Tuesday evening there is soup.\n"); sh("textutil", ["-convert", "rtf", "-font", "Helvetica", "-fontsize", "14", "-output", at("notice.rtf"), at("n.txt")]); sh("rm", [at("n.txt")]); show("-a", "TextEdit", at("notice.rtf")); await wait(1500); },
    say: "In the notice that's open, change every Tuesday to Thursday, make the first line bold and save it.", tidy: () => quit("TextEdit"),
    right: () => { const h = sh("textutil", ["-convert", "html", "-stdout", at("notice.rtf")]); return !/Tuesday/.test(h) && (h.match(/Thursday/g) ?? []).length === 3 && (/<b>\s*Regatta notice/.test(h) || /Helvetica-Bold|bold/i.test(h.slice(0, h.indexOf("The race")))) && !/<b>[^<]*The race/.test(h); } },
  { id: "turn-picture", apps: ["Preview"], ready: async () => { media("harbour.png", colour("teal")); show("-a", "Preview", at("harbour.png")); await wait(2000); }, say: `Rotate the picture that's open to the right and export it as a JPEG called turned in the ${F}.`,
    right: () => /pixelHeight: 640/.test(sh("sips", ["-g", "pixelHeight", "-g", "format", at(list().find((f) => /^turned\.jpe?g$/i.test(f)) ?? "none")])), tidy: () => quit("Preview") },
  { id: "receipts-zip", apps: ["Finder"], ready: () => { for (const f of ["taxi.pdf", "hotel.pdf", "lunch.pdf", "map.png", "todo.txt"]) put(f, f); }, say: `In the ${F}, make a folder called Receipts, move the PDFs into it and make a zip of it.`,
    right: () => list("Receipts").join() === "hotel.pdf,lunch.pdf,taxi.pdf" && list().some((f) => /receipts.*\.zip$/i.test(f)) && has("map.png") && !has("taxi.pdf") },
  { id: "calendar", apps: ["Calendar"], say: "Put 'Hull survey for the Heron' in my calendar on 14 March 2027 from 3 to quarter to 4 in the afternoon, with an alert one hour before.",
    after: ["What is in my calendar on 14 March 2027, from when to when?", (a) => /hull survey/i.test(a) && /\b(?:3|15)(?::00)?\b/.test(a) && /(?:3|15):45|quarter to/i.test(a)], undo: "Delete the event 'Hull survey for the Heron' on 14 March 2027 from my calendar." },
  { id: "dictionary", apps: ["Dictionary"], say: "Look up the word petrichor in the Dictionary app and tell me what it means.", right: (a) => /rain|earth|pluie|terre/i.test(a), tidy: () => quit("Dictionary") },
  { id: "font-book", apps: ["Font Book"], say: "In Font Book, find Didot and tell me which styles it has.", right: (a) => /bold/i.test(a) && /italic/i.test(a) && /regular/i.test(a), tidy: () => quit("Font Book") },
  { id: "maps-walk", apps: ["Maps"], say: "In Maps, get walking directions from the Louvre to the Eiffel Tower and tell me how long it takes.", right: (a) => /\b(?:3\d|4\d|5\d|6\d)\s*min|an hour|1\s*h/i.test(a), tidy: () => quit("Maps") },

  { id: "wiki-to-file", apps: ["Safari"], ready: async () => { await safari(); put("hills.txt", "Hills to climb\n"); }, say: `Find out on Wikipedia in Safari how many metres high Ben Nevis is and add a line with it to the end of hills.txt in the ${F}.`,
    right: async () => /Hills to climb\n[\s\S]*1[,.\s]?34[45]/.test(read("hills.txt")) },
  { id: "wiki-two", apps: ["Safari"], ready: safari, say: "Open the Wikipedia pages of Ada Lovelace and Alan Turing in two tabs in Safari and tell me who was older when they died.",
    right: async (a) => { const u = await urls(); return /Turing/.test(a) && /Ada_Lovelace/.test(u) && /Alan_Turing/.test(u); } },
  { id: "github", apps: ["Safari"], ready: safari, say: "On GitHub in Safari, open the newest release of ggml-org llama.cpp and tell me its tag.", right: async (a) => /\bb\d{4,5}\b|\bv\d+\.\d+\.\d+\b/.test(a) && /llama\.cpp\/releases/.test(await url()) },
  { id: "youtube", apps: ["Safari"], ready: safari, say: "On YouTube in Safari, search for how to tie a bowline and show only videos under four minutes. Don't play any.", right: async () => /results\?.*bowline/i.test(await url()) && /[?&]sp=/.test(await url()) },
  { id: "amazon", apps: ["Safari"], ready: safari, say: "On amazon.co.uk in Safari, search for a head torch and sort the results from cheapest to dearest.", right: async () => /amazon\.co\.uk\/.*(?:s=price-asc|price-asc-rank)/i.test(await url()) },
  { id: "weather", apps: ["Safari"], ready: safari, say: "On BBC Weather in Safari, open the forecast for Edinburgh and tell me tomorrow's top temperature.", right: async (a) => /\d+\s*(?:°|degrees|C\b)/i.test(a) && /bbc\.(?:co\.uk|com)\/weather\/2650225/.test(await url()) },
  { id: "hacker-news", apps: ["Safari"], ready: safari, say: "In Safari, open the comments of the top story on Hacker News and tell me how many there are.", right: async (a) => /\d|no comments/i.test(a) && /item\?id=/.test(await url()) },
  { id: "booking-form", apps: ["Safari"], ready: async () => { await safari(); put("form.html", `<title>Mooring request</title><h1>Mooring request</h1><form onsubmit="event.preventDefault();document.title='sent? '+[boat.value,size.value,power.checked,night.value].join('|')"><label>Boat name <input id=boat></label><p><label>Length <select id=size><option>under 6 m<option>6 to 9 m<option>over 9 m</select></label><p><label><input type=checkbox id=power> Shore power</label><p><label>Nights <input id=night type=number></label><p><label>Notes <textarea id=notes></textarea></label><p><button>Check</button></form>`); await page("form.html", "Mooring"); },
    say: "Fill in the mooring form that's open in Safari for the boat Heron, 7 metres long, 3 nights, with shore power, and press Check.", right: async () => (await osa('tell application "Safari" to get name of front document')) === "sent? Heron|6 to 9 m|true|3" },
];
export { DIR };
