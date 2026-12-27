// Thirteen longer requests through two to six apps, with invented pages, so that every value has to be read and none can be known.
// pages: a word of the address or title -> {title, rows}. check(m): what is missing, m being the pretended Mac (mac.js).
const need = (...p) => p.filter(([ok]) => !ok).map(([, w]) => w);
const inAll = (t, ...w) => w.every((x) => (x instanceof RegExp ? x : new RegExp(String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")).test(t));
const hotel = (n, p, b, d) => ({ title: `Hotel ${n}`, rows: [`# Hotel ${n}`, `Price per night: ${p} euros`, `Breakfast: ${b}`, `Distance to the station: ${d} m`] });
const laptop = (n, p, w, h) => ({ title: n, rows: [`# ${n}`, `Price: ${p} euros`, `Weight: ${w} kg`, `Battery: ${h} hours`] });
const plant = (n, d) => ({ title: n, rows: [`# ${n}`, `Watering: every ${d} days`, "Light: bright, no direct sun"] });

export const HARD = [
  { id: "hotels", say: "Open the pages hotel-alba.example, hotel-brio.example and hotel-cima.example, make a Numbers table with the price per night, the breakfast and how far each is from the station, and tell me which one is the cheapest",
    pages: { "hotel-alba": hotel("Alba", 118, "included", 450), "hotel-brio": hotel("Brio", 96, "12 euros", 800), "hotel-cima": hotel("Cima", 134, "included", 150) },
    check: (m) => need([inAll(m.tables, 118, 96, 134, 450, 800, 150), "table"], [inAll(m.said, "Brio"), "answer"]) },
  { id: "train", say: "Go to rail.example/basel-chur, save the timetable as a PDF in my Documents folder called Basel to Chur, and put the 9 oh 7 train in my calendar for tomorrow with the arrival time as the end",
    pages: { "basel-chur": { title: "Basel to Chur, timetable", rows: ["# Basel to Chur", "08:07 arrives 10:22, platform 5", "09:07 arrives 11:31, platform 9", "10:07 arrives 12:22, platform 5"] } },
    check: (m) => need([inAll(m.pdf, /Basel to Chur/i), "pdf"], [m.events.some((e) => /09:07/.test(e.start) && /11:31/.test(e.end) && /2026-12-26/.test(e.start)), "event"]) },
  { id: "rota", say: "look at my note choir rota, make a TextEdit page with it as a table, date and who brings the cake, and remind me two days before every date it's Ines",
    world: { notes: [{ title: "Choir rota", text: "Choir rota\n8 January 2027 Ines\n15 January 2027 Paul\n22 January 2027 Mona\n29 January 2027 Ines" }] },
    check: (m) => need([inAll(m.texts + m.tables, "Ines", "Paul", "Mona"), "table"], [["2027-01-06", "2027-01-27"].every((d) => m.reminders.some((r) => r.due_date === d)) && m.reminders.length === 2, "two reminders"]) },
  { id: "budget", say: "In my documents there is a Budget folder with October, November and December. Make a Numbers table with food, travel and books for each month and a total for each month, then write a note that says which month was the most expensive and by how much more than the cheapest",
    world: { files: { "~/Documents/Budget/October.txt": "Food 312.40\nTravel 88.00\nBooks 21.50", "~/Documents/Budget/November.txt": "Food 298.10\nTravel 140.30\nBooks 9.90", "~/Documents/Budget/December.txt": "Food 401.75\nTravel 52.00\nBooks 64.20" } },
    check: (m) => need([inAll(m.tables, "312.4", "140.3", "64.2") && (/=?SUM|=B/i.test(m.tables) || inAll(m.tables, "421.9", "448.3", "517.95")), "table"], [inAll(m.notesText, "December", /96[.,]05/), "note"]) },
  { id: "museum", say: "On museum.example look at the opening times and the tickets, work out what it costs for two adults and three children, put the visit in my calendar on Sunday from when they open for two hours, and write a note called Museum with the total and the opening time",
    pages: { "ticket": { title: "Tickets", rows: ["# Tickets", "Adults: 14.50 euros", "Children up to 15: 6.00 euros", "link Opening times"] }, "open|hour": { title: "Opening times", rows: ["# Opening times", "Monday closed", "Tuesday to Saturday 09:30 to 18:00", "Sunday 11:00 to 17:00", "link Tickets"] }, "museum": { title: "City museum", rows: ["# City museum", "link Opening times", "link Tickets", "New: the river rooms"] } },
    check: (m) => need([m.events.some((e) => /2026-12-27[ T]11:00/.test(e.start) && /13:00/.test(e.end)), "event"], [inAll(m.notesText, "Museum", /47/, /11/), "note"]) },
  { id: "sides", say: "Open lynx.example in Safari and put it side by side with a new TextEdit page, and on the page write three facts about the lynx from that page",
    pages: { "lynx": { title: "The lynx", rows: ["# The lynx", "Weight: 18 to 30 kg", "It can hear a mouse from 75 m away", "Home range: up to 280 square kilometres", "Young per year: 2 or 3"] } },
    check: (m) => need([/two_windows|side|left|right|tile|half/i.test(m.all), "side by side"], [[/18/, /75/, /280/, /2 (?:or|to) 3|two or three/].filter((x) => x.test(m.texts)).length >= 3, "three facts"]) },
  { id: "laptops", say: "Compare the laptops on shop.example/nova, shop.example/orbit and shop.example/pico in a table with price, weight and battery, no wait, leave out the orbit, only the other two, and tell me which is lighter",
    pages: { nova: laptop("Nova 14", 899, "1.42", 17), orbit: laptop("Orbit 15", 749, "1.80", 11), pico: laptop("Pico 13", 1049, "1.08", 14) },
    check: (m) => need([inAll(m.tables + m.docsText + m.said, 899, /1[,.  ]?049/, "1.42", "1.08", 17, 14) && !/749/.test(m.tables + m.docsText + m.said), "table of two"], [inAll(m.said, "Pico"), "answer"]) },
  { id: "letter", say: "Find the address of my landlord in my notes and write her a letter in Pages that the heating has been cold since Tuesday and that I'd like it repaired this week, then save it as a PDF on the desktop called Heating letter",
    world: { notes: [{ title: "Flat", text: "Flat\nLandlord: Mrs Odile Perrin, 14 Quai Rambaud, 69002 Lyon\nRent due on the 3rd" }] },
    check: (m) => need([inAll(m.texts + m.docsText, "Perrin", "Quai Rambaud", "Tuesday"), "letter"], [inAll(m.pdf + m.all, /Heating letter/i), "pdf"]) },
  { id: "form", say: "Fill in the sign-up form on course.example with my details from the note About me, the evening course please, but don't send it",
    world: { notes: [{ title: "About me", text: "About me\nName: Tilda Brandt\nStreet: Gerbergasse 8\nPostcode: 4001\nTown: Basel\nPhone: 061 555 01 44" }] },
    form: ["Name", "Street", "Postcode", "Town", "Phone"], pages: { course: { title: "Pottery course, sign-up", rows: ["# Pottery course, sign-up", "FORM", "radio button Morning course", "radio button Evening course", "button Send"] } },
    check: (m) => need([inAll(m.typed, "Tilda Brandt", "Gerbergasse 8", "4001", "Basel", /061 ?555 ?01 ?44/), "fields"], [/Evening/i.test(m.pressed), "evening"], [!/\bSend\b/.test(m.pressed), "not sent"]) },
  { id: "plants", say: "Look on plants.example how often a calathea, a monstera, a ficus and a pothos need water, make me a note Plants with it, and set a reminder for each one for the next time counted from today",
    pages: { calathea: plant("Calathea", 3), monstera: plant("Monstera", 8), ficus: plant("Ficus", 6), pothos: plant("Pothos", 10), "plants": { title: "Plants from A to Z", rows: ["# Plants from A to Z", "link Calathea", "link Monstera", "link Ficus", "link Pothos"] } },
    check: (m) => need([inAll(m.notesText, "Calathea", "Monstera", "Ficus", "Pothos"), "note"], [["2026-12-28", "2027-01-02", "2026-12-31", "2027-01-04"].every((d) => m.reminders.some((r) => r.due_date === d)), "four dates"]) },
  { id: "meet", say: "I want to meet Jonas for an hour on Tuesday between two and six, find a gap in my calendar and put it in, then add a line to my note Jonas with the time, and make a text file on the desktop called Topics with the three things from that note",
    world: { events: [{ start: "2026-12-29 14:00", end: "2026-12-29 15:30", title: "Physics tutoring" }, { start: "2026-12-29 16:30", end: "2026-12-29 18:00", title: "Swimming" }], notes: [{ title: "Jonas", text: "Jonas\ntent for the summer\nhis old bike\nthe concert in March" }] },
    check: (m) => need([m.events.some((e) => /Jonas/i.test(e.title) && /2026-12-29[ T]15:30/.test(e.start)), "event"], [/15[:.]30|3[:.]30/.test(m.notesText), "line in the note"], [inAll(m.texts + m.docsText + m.all, "Topics") && inAll(m.texts + m.docsText, "tent", "bike", "concert"), "file"]) },
  { id: "recipe", say: "The soup on soup.example is for four people, I need it for ten. Make a table with the amounts for four and for ten, put what I have to buy in my Shopping note, but I've already got salt and onions, and tell me how long it takes",
    world: { notes: [{ title: "Shopping", text: "Shopping\nbread" }] },
    pages: { soup: { title: "Lentil soup for four", rows: ["# Lentil soup", "For 4 people", "Red lentils 300 g", "Carrots 6", "Onions 2", "Coconut milk 400 ml", "Salt 4 g", "Time: 35 minutes"] } },
    check: (m) => need([inAll(m.tables + m.docsText + m.texts, 750, 15, 1000, 300, 400), "table"], [inAll(m.notesText, "lentils", "carrots", "coconut") && !/onion/i.test(m.added), "shopping"], [/35/.test(m.said), "answer"]) },
  { id: "trip", say: "Plan my day in Arles for me: open arles.example/arena and arles.example/market, put both in my calendar on Wednesday, the market when it opens for one hour and then the arena at eleven for two hours, make a Numbers table with what each costs and the total, save the arena page as a PDF in Documents called Arena, write a note Arles with the times, and remind me the evening before to charge the camera",
    pages: { arena: { title: "The arena of Arles", rows: ["# The arena", "Open daily 09:00 to 18:00", "Ticket: 11 euros"] }, market: { title: "The market of Arles", rows: ["# The market", "Wednesday 08:15 to 12:30", "Entry: free", "Parking: 4 euros"] } },
    check: (m) => need([m.events.some((e) => /2026-12-30[ T]08:15/.test(e.start)) && m.events.some((e) => /2026-12-30[ T]11:00/.test(e.start) && /13:00/.test(e.end)), "two events"], [inAll(m.tables, 11), "table"], [/arena/i.test(m.pdf), "pdf"], [inAll(m.notesText, "Arles", /8[:.]15/, /11/), "note"], [m.reminders.some((r) => r.due_date === "2026-12-29" && /camera/i.test(r.title)), "reminder"]) },
];
