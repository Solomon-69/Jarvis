// What Claude may write in one look_up step, and what the pages say to it, written before the code that reads them. Pages are pretended, in the manner of
// a list of results, an article with a table of facts, or a page in another language.
// { facts, name, page, find: what has to be in the text that comes back for each fact, null = "not there" has to be said }
const G = (...lines) => ["Skip to main content", "Accessibility help", "All", "Images", "Maps", "News", "Tools", ...lines, "People also ask", "More results", "Related searches"].join("\n");
const TABLE = (title, intro, rows) => [title, "From Wikipedia, the free encyclopedia", intro, ...rows.flat(), "Contents", "History", "References"].join("\n");
export const LOOKS = [
  { name: "Gotthard Base Tunnel", facts: ["length", "year opened"], page: G("The Gotthard Base Tunnel is a railway tunnel through the Alps in Switzerland. It opened on 1 June 2016.", "With a route length of 57.09 km (35.5 mi), it is the world's longest railway tunnel."), find: [/57\.09 km/, /1 June 2016/] },
  { name: "Seikan Tunnel", facts: ["how long it is", "when it opened"], page: G("The Seikan Tunnel is a 53.85-kilometre-long dual gauge railway tunnel in Japan.", "Construction started in 1971, and trains have used it since its opening on 13 March 1988."), find: [/53\.85-kilometre/, /13 March 1988/] },
  { name: "Millau Viaduct", facts: ["total length in metres", "opening date"], page: TABLE("Millau Viaduct", "The Millau Viaduct is a multispan cable-stayed bridge across the gorge valley of the Tarn.", [["Total length", "2,460 m (8,070 ft)"], ["Width", "32.05 m"], ["Opened", "16 December 2004"]]), find: [/2,460 m/, /16 December 2004/] },
  { name: "Eiffel Tower", facts: ["height"], page: G("At 330 metres tall, the Eiffel Tower is about as high as an 81-storey building."), find: [/330 metres/] },
  { name: "Denali", facts: ["elevation"], page: TABLE("Denali", "Denali is the highest mountain peak in North America.", [["Elevation", "6,190 m"], ["Prominence", "6,144 m"]]), find: [/6,190 m/] },
  { name: "Angel Falls", facts: ["height", "country"], page: TABLE("Angel Falls", "Angel Falls is a waterfall in Venezuela.", [["Location", "Canaima National Park, Venezuela"], ["Total height", "979 m (3,212 ft)"]]), find: [/979 m/, /Venezuela/] },
  { name: "Lake Baikal", facts: ["depth"], page: G("Lake Baikal is the world's deepest lake, with a maximum depth of 1,642 metres."), find: [/1,642/] },
  { name: "Lisbon", facts: ["population"], page: G("Lisbon has an estimated 567,131 inhabitants within its administrative limits."), find: [/567,131/] },
  { name: "Iceland", facts: ["how many people live there", "area"], page: G("Iceland has a population of about 390,000.", "It covers an area of 103,000 km2, which makes it the most sparsely populated country in Europe."), find: [/390,000/, /103,000 km2/] },
  { name: "Scott Monument", facts: ["number of steps"], page: G("The Scott Monument is a Victorian Gothic monument.", "The tower is 61.11 metres high and has a series of viewing platforms reached by 287 steps."), find: [/287 steps/] },
  { name: "Camp Nou", facts: ["capacity"], page: TABLE("Camp Nou", "Camp Nou is a football stadium in Barcelona.", [["Capacity", "99,354"], ["Surface", "Hybrid grass"]]), find: [/99,354/] },
  { name: "Sydney Opera House", facts: ["architect", "cost"], page: G("Designed by Danish architect Jørn Utzon, the building was formally opened on 20 October 1973.", "It ultimately cost A$102 million and took 14 years to build."), find: [/Utzon/, /A\$102 million/] },
  { name: "Guggenheim Museum Bilbao", facts: ["who designed it"], page: G("The museum was designed by Canadian-American architect Frank Gehry."), find: [/Gehry/] },
  { name: "Hungary", facts: ["currency"], page: TABLE("Hungary", "Hungary is a landlocked country in Central Europe.", [["Currency", "Forint (HUF)"]]), find: [/Forint/] },
  { name: "Blue whale", facts: ["weight", "length"], page: G("Reaching a maximum confirmed length of 29.9 m and weighing up to 199 t, it is the largest animal known ever to have existed."), find: [/199 t/, /29\.9 m/] },
  { name: "Peregrine falcon", facts: ["top speed"], page: G("The peregrine is renowned for its speed. It can reach over 320 km/h (200 mph) during its hunting stoop."), find: [/320 km\/h/] },
  { name: "Ada Lovelace", facts: ["date of birth", "when she died"], page: G("Augusta Ada King, Countess of Lovelace (born 10 December 1815, London; died 27 November 1852), was an English mathematician."), find: [/10 December 1815/, /27 November 1852/] },
  { name: "Zipper", facts: ["inventor", "year it was invented"], page: G("Whitcomb L. Judson invented a clasp locker in 1893, and Gideon Sundback improved it."), find: [/Judson/, /1893/] },
  { name: "Faroe Islands", facts: ["how many islands"], page: G("The Faroe Islands are an archipelago of 18 islands between Iceland and Norway."), find: [/18 islands/] },
  { name: "Prado Museum", facts: ["opening hours", "ticket price"], page: G("Monday to Saturday from 10:00 to 20:00, Sundays and holidays from 10:00 to 19:00.", "General admission: €15. Reduced: €7.50."), find: [/10:00 to 20:00/, /€15/] },
  { name: "Neptune", facts: ["distance from the Sun"], page: G("Neptune orbits the Sun once every 164.8 years at an average distance of 4.5 billion km (30.1 AU)."), find: [/4\.5 billion km/] },
  { name: "University of Bologna", facts: ["when it was founded"], page: G("The University of Bologna, established in 1088, is the oldest university in continuous operation in the world."), find: [/1088/] },
  { name: "Suez Canal", facts: ["length", "opening year"], page: G("Le canal de Suez est une voie navigable d'Égypte longue de 193,3 km.", "Il a été inauguré le 17 novembre 1869."), find: [/193,3 km/, /17 novembre 1869/] },
  { name: "Mont Ventoux", facts: ["height"], page: G("Le mont Ventoux culmine à 1 910 mètres d'altitude."), find: [/1 910 mètres/] },
  { name: "Øresund Bridge", facts: ["length", "toll"], page: G("The Øresund Bridge runs nearly 8 km from the Swedish coast to the artificial island Peberholm."), find: [/8 km/, null] },
  { name: "Kiel Canal", facts: ["width", "year opened"], page: G("The Kiel Canal links the North Sea to the Baltic Sea.", "Related: Panama Canal, 82 km, opened in 1914.", "The Kiel Canal was finished in 1895 and widened later."), find: [null, /1895/] },
  { name: "Tower Bridge", facts: ["length"], page: ["Before you continue to Google", "We use cookies and data to", "Reject all", "Accept all"].join("\n"), find: [null] },
  { name: "Quokka", facts: ["life span"], page: G("Quokkas live for an average of 10 years.", "They are nocturnal."), find: [/10 years/] },
  { name: "Brot & Butter Bakery", facts: ["phone number", "address"], page: G("Brot & Butter Bakery, 14 Mill Lane, Leeds.", "Phone: 0113 496 0000", "Address: 14 Mill Lane, Leeds LS1 4AB"), find: [/0113 496 0000/, /LS1 4AB/] },
  { name: "K2", facts: ["first ascent", "height"], page: TABLE("K2", "K2, at 8,611 metres above sea level, is the second-highest mountain on Earth.", [["First ascent", "31 July 1954"], ["Easiest route", "Abruzzi Spur"]]), find: [/31 July 1954/, /8,611 metres/] },
  { name: "Pluto", facts: ["number of moons", "diameter"], page: G("Pluto has five known moons: Charon, Styx, Nix, Kerberos, and Hydra.", "Its diameter is 2,376.6 kilometres."), find: [/five known moons/, /2,376\.6/] },
  { name: "Bamboo", facts: ["how fast it grows"], page: G("Some bamboo species can grow 91 cm within a 24-hour period, a rate of almost 4 cm an hour."), find: [/91 cm/] },
];
/** Not a look_up: said so before any tab is opened. */
export const REFUSED = [
  { names: [], facts: ["height"] }, { names: ["K2"], facts: [] }, { names: "K2", facts: null }, { names: Array.from({ length: 13 }, (_, i) => `Hill ${i}`), facts: ["height"] },
  { names: ["https://example.com/a"], facts: ["price"] }, { names: ["K2"], facts: ["password"] },
];

/** Written after the reader was built and before it was tried on them. */
export const MORE_LOOKS = [
  { name: "Colosseum", facts: ["when it was built", "how many people it could hold"], page: G("The Colosseum is an elliptical amphitheatre in the centre of Rome.", "Construction began under the emperor Vespasian in 72 and was completed in AD 80 under Titus.", "The Colosseum could hold an estimated 50,000 to 80,000 spectators."), find: [/AD 80/, /50,000 to 80,000/] },
  { name: "Mont Blanc", facts: ["height in metres"], page: G("Mont Blanc (4,806 m) is the highest mountain in the Alps.", "Mont Blanc Tunnel length 11.6 km"), find: [/4,806 m/] },
  { name: "Golden Gate Bridge", facts: ["Year of opening", "Longest span"], page: TABLE("Golden Gate Bridge", "The Golden Gate Bridge is a suspension bridge spanning the Golden Gate.", [["Longest span", "4,200 ft (1,280 m)"], ["Opened", "May 27, 1937"], ["Total length", "8,981 ft"]]), find: [/1937/, /1,280 m/] },
  { name: "Panama Canal", facts: ["length", "opened"], page: G("The Panama Canal is an artificial 82-kilometer (51-mile) waterway in Panama.", "It was opened on August 15, 1914."), find: [/82-kilometer/, /August 15, 1914/] },
  { name: "MacBook Air", facts: ["weight", "battery life", "price"], page: G("MacBook Air 13-inch from €1,199.", "Weighs just 1.24 kg.", "Up to 18 hours battery life."), find: [/1\.24 kg/, /18 hours/, /€1,199/] },
  { name: "Oslo", facts: ["average temperature in January"], page: G("In January, the average temperature in Oslo is about −4 °C."), find: [/−4 °C/] },
  { name: "Mona Lisa", facts: ["painter", "size"], page: G("The Mona Lisa is a half-length portrait painting by Italian artist Leonardo da Vinci.", "Dimensions: 77 cm × 53 cm"), find: [null, /77 cm/] },
  { name: "Titanic", facts: ["number of passengers", "when it sank"], page: G("RMS Titanic sank in the early hours of 15 April 1912.", "There were an estimated 2,224 passengers and crew aboard."), find: [/2,224 passengers/, /15 April 1912/] },
  { name: "Kangaroo Island", facts: ["ferry price", "ferry duration"], page: G("The ferry crossing takes 45 minutes.", "Ferry tickets from $98 return for adults."), find: [/\$98/, /45 minutes/] },
  { name: "Great Wall of China", facts: ["how long is it"], page: G("The Great Wall of China is 21,196 kilometers long."), find: [/21,196 kilometers/] },
  { name: "Burj Khalifa", facts: ["number of floors", "Height"], page: G("The Burj Khalifa has 163 floors above ground.", "With a total height of 829.8 m, it is the tallest building in the world."), find: [/163 floors/, /829\.8 m/] },
  { name: "Vasa", facts: ["salvaged in what year"], page: G("The ship was salvaged with a largely intact hull in 1961."), find: [/1961/] },
  { name: "Everest", facts: ["first ascent"], page: G("Edmund Hillary and Tenzing Norgay made the first official ascent of Everest in 1953."), find: [/1953/] },
  { name: "Gare du Nord", facts: ["passengers per year"], page: G("Gare du Nord is the busiest railway station in Europe, with 292 million passengers per year."), find: [/292 million passengers/] },
];
