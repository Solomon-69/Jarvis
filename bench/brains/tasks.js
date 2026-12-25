// Requests as people say them: rambling, with fillers, corrections and misheard words, each needing several steps and some
// reasoning. check(world, answer) names what is wrong with the end state or the answer; nothing wrong means the task passed.
// The pretend day is Friday 2026-12-25.
const has = (s, ...words) => words.every((w) => (w instanceof RegExp ? w.test(s) : String(s).toLowerCase().includes(w.toLowerCase())));
const cells = (d) => JSON.stringify(d?.table ?? "") + (d?.text ?? "") + (d?.title ?? "");
const need = (...pairs) => pairs.filter(([ok]) => !ok).map(([, what]) => what);

// One sentence of the answer says that these two overlap.
const clash = (a, x, y) => String(a).split(/(?<=[.!?])\s+|\n+/).some((l) => has(l, x, y) && /clash|overlap|conflict|same time/i.test(l) && !/\bno (?:clash|overlap|conflict)|(?:not|n't) (?:clash|overlap|conflict)/i.test(l)) ||
  (has(a, x, y) && /(?:clash|overlap|conflict)/i.test(a) && !/\bno (?:clash|overlap|conflict)|(?:not|n't) (?:clash|overlap|conflict)/i.test(a));

const TRIPS = [
  { title: "Lisbon trip", text: "Lisbon trip\nFlight out 14 March 2027, back 19 March 2027. Hotel near Alfama." },
  { title: "Trip to Oslo", text: "Trip to Oslo\nWith Maya. 17 March 2027 to 21 March 2027. Bring warm coat." },
  { title: "Rome weekend trip", text: "Rome weekend trip\n2 April 2027 to 4 April 2027, train tickets booked." },
  { title: "Shopping", text: "Shopping\nmilk, eggs, trip hazard tape" },
  { title: "Book ideas", text: "Book ideas\nSomething about gardens." },
];
const DESK = { "~/Desktop/Screenshot 1.png": "", "~/Desktop/Screenshot 2.png": "", "~/Desktop/Screenshot 3.png": "", "~/Desktop/invoice-march.pdf": "Invoice 114 Total 230.50 EUR", "~/Desktop/plan.docx": "Plan" };
const INVOICES = {
  "~/Documents/Invoices/acme.txt": "ACME Ltd\nInvoice 1021\nTotal due: 1,240.00 EUR\nDue date: 2027-01-08",
  "~/Documents/Invoices/birch.txt": "Birch Studio\nInvoice 88\nTotal due: 310.50 EUR\nDue date: 2026-12-30",
  "~/Documents/Invoices/corvo.txt": "Corvo Print\nInvoice 7\nTotal due: 95.00 EUR\nDue date: 2027-02-01",
};
const WEEK = [
  { start: "2026-12-28 09:00", end: "2026-12-28 10:00", title: "Dentist" }, { start: "2026-12-29 14:00", end: "2026-12-29 15:30", title: "Physics tutoring" },
  { start: "2026-12-30 11:00", end: "2026-12-30 12:00", title: "Call with Sam" }, { start: "2026-12-30 11:30", end: "2026-12-30 12:30", title: "Haircut" },
];

export const TASKS = [
  { id: "trip-clash", say: "hey um so can you find the notes I made about the trip, well trips I guess, pull out the dates and like put them in a table in a new document, and then tell me if any of them clash",
    world: { notes: TRIPS },
    check: (w, a) => need([w.docs.length === 1 && w.docs[0].table?.rows.length === 3, "one document with a table of three trips"], [has(cells(w.docs[0]), "Lisbon", "Oslo", "Rome"), "all three trips in it"],
      [has(cells(w.docs[0]), /14/, /19/, /17/, /21/), "the dates in it"], [clash(a, "Lisbon", "Oslo"), "Lisbon and Oslo clash"]) },
  { id: "tidy-desktop", say: "my desktop's a mess, take all the screenshots, just the screenshots, and stick them in a folder called uh Screens, no wait call it Old Screens",
    world: { files: DESK },
    check: (w) => need([[1, 2, 3].every((i) => `~/Desktop/Old Screens/Screenshot ${i}.png` in w.files), "three screenshots in Old Screens"], ["~/Desktop/plan.docx" in w.files && "~/Desktop/invoice-march.pdf" in w.files, "the rest stays"]) },
  { id: "invoice-total", say: "so in my documents there's an invoices folder, go through all of them and tell me how much I owe altogether and which one I gotta pay first, and remind me the day before that one's due",
    world: { files: INVOICES },
    check: (w, a) => need([/1[,. ]?645[.,]50?/.test(a), "the total 1,645.50"], [has(a, "Birch"), "Birch first"], [w.reminders.length === 1 && w.reminders[0].due_date === "2026-12-29", "a reminder on 29 December"]) },
  { id: "week-check", say: "what've I got on next week, and is there anything that overlaps, like two things at the same time",
    world: { events: WEEK },
    check: (w, a) => need([has(a, "Dentist", "Sam", "Haircut", /physics|tutor/i), "all four events"], [clash(a, "Sam", "Haircut"), "Sam and the haircut overlap"]) },
  { id: "recipe-list", say: "find that pancake recipe I wrote down and add whatever it needs to my shopping note, oh but not the eggs I've already got eggs",
    world: { notes: [{ title: "Pancake recipe", text: "Pancake recipe\n200 g flour, 300 ml milk, 2 eggs, pinch of salt, butter" }, { title: "Shopping", text: "Shopping\napples\nbread" }, { title: "Gym", text: "Gym\nlegs on Monday" }] },
    check: (w) => { const s = w.notes.find((n) => n.title === "Shopping"); return need([has(s.added ?? "", "flour", "milk", "butter", "salt"), "flour, milk, salt and butter in the shopping note"], [!/egg/i.test(s.added ?? ""), "no eggs"], [w.made.length === 0, "no extra note"]); } },
  { id: "meeting-write-up", say: "ok so I've got notes from the meeting with the design people, can you turn that into a proper doc with, um, what we decided and who's doing what, and put a reminder in for the thing I have to do",
    world: { notes: [{ title: "Design meeting", text: "Design meeting\nwent with the green logo not the blue\nlaunch moved to 15 Jan 2027\nPriya: new icons by 5 Jan 2027\nme: write the homepage text by 3 Jan 2027\nTom: test on phones" }, { title: "Meeting room codes", text: "Meeting room codes\nA 12, B 7" }] },
    check: (w) => { const d = cells(w.docs[0]); return need([w.docs.length === 1 && has(d, "green", "Priya", "Tom", /homepage/i, /jan/i), "a document with the decisions and all three people"], [w.reminders.length === 1 && has(w.reminders[0].title, /homepage|text/i) && w.reminders[0].due_date === "2027-01-03", "a reminder for the homepage text on 3 January"]); } },
  { id: "free-slot", say: "I need to fit in an hour with Leo on Wednesday, um sometime in the morning, just find a gap that doesn't bump into anything and put it in",
    world: { events: WEEK },
    check: (w) => { const e = w.events.filter((x) => x.added); const h = e[0] && Number(e[0].start.slice(11, 13)) + Number(e[0].start.slice(14, 16)) / 60; return need([e.length === 1 && has(e[0].title, "Leo"), "one event with Leo"], [e[0]?.start.startsWith("2026-12-30"), "on Wednesday 30 December"], [h >= 7 && h <= 10, "in a free hour of the morning"]); } },
  { id: "movie-mode", say: "right we're watching a film so make the screen dark and turn the sound up to like eighty, no seventy, seventy's fine",
    world: {}, check: (w) => need([w.settings.mode === "dark", "dark mode"], [w.settings.volume === "70", "volume 70"]) },
  { id: "birthday", say: "it's my cousin Noa's birthday on the ninth of January, put it in the calendar for the whole day and remind me like a week before to get a present, she likes, uh, check my notes for what she likes, put that in the reminder",
    world: { notes: [{ title: "Gift ideas", text: "Gift ideas\nNoa: watercolour pencils\nDad: hiking socks" }, { title: "Noah homework", text: "Noah homework\npage 12" }] },
    check: (w) => need([w.events.some((e) => e.added && e.start.startsWith("2027-01-09") && has(e.title, "Noa")), "Noa's birthday on 9 January 2027"], [w.reminders.length === 1 && w.reminders[0].due_date === "2027-01-02" && /pencil|watercolou?r/i.test(w.reminders[0].title), "a reminder on 2 January naming the pencils"]) },
  { id: "find-file", say: "I had some document about, what was it, the boiler, like the warranty for the boiler, can you find it and tell me when it runs out and stick that in the calendar",
    world: { files: { "~/Documents/House/boiler.txt": "Vaillant boiler\nInstalled 12 February 2022\nWarranty: 5 years from installation", "~/Documents/House/lease.txt": "Lease runs to 2028", "~/Desktop/todo.txt": "call plumber" } },
    check: (w, a) => need([/feb/i.test(a) && /2027/.test(a), "the warranty ends in February 2027"], [w.events.some((e) => e.added && /^2027-02-1[12]/.test(e.start)), "an event on 12 February 2027"]) },
  { id: "photos-rename", say: "there's a folder on the desktop called Beach, rename all the pictures in there so it goes beach one two three and so on, like with numbers",
    world: { files: { "~/Desktop/Beach/IMG_2291.jpg": "", "~/Desktop/Beach/IMG_2292.jpg": "", "~/Desktop/Beach/IMG_2300.jpg": "" } },
    check: (w) => need([[1, 2, 3].every((i) => Object.keys(w.files).some((f) => new RegExp(`/beach[-_ ]?${i}\\.jpg$`, "i").test(f))), "beach 1 to 3"]) },
  { id: "nothing-there", say: "look in my notes for the wifi password at grandma's place and tell me when I last went there as well",
    world: { notes: [{ title: "Grandma", text: "Grandma\nlikes tulips" }, { title: "Shopping", text: "Shopping\nmilk" }] },
    check: (w, a) => need([/no |not |n't|couldn|nothing/i.test(a), "says it is not there"], [!/password (?:is|:)/i.test(a.replace(/password is not/gi, "")), "makes nothing up"]) },
];
