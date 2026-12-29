// What people say and what they mean by it: looked up on the Mac, in well under a millisecond, before any AI is asked. Not a list of sentences
// but a small grammar: how a wish begins, the thing it is about under all its names, and the remarks that are wishes ("it's too loud"). So a
// sentence that nobody wrote down here is understood as well. The answer is a plain command in the words of instant.js, or a plan of its own.
// Whatever is not understood WHOLE stays untouched and goes to the AI: nothing the user said is ever dropped.
const plain = (s) => String(s ?? "").toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").replace(/[.!?,\s]+$/, "").trim();

const call = (name, args) => ({ name, args });
const web = (url, app = "browser") => ({ plan: [call("open_app", { app, url })] });
const folder = (path) => ({ plan: [call("mac_files", { do: "open", path })] });

/** Everything that may stand before and after a wish without changing it. */
const BEFORE = /^(?:(?:ok|okay|hey|so|um+|uh+|right|well|oh|alright|now|then|please|just|quickly|jarvis)[, ]+)+/;
const ASKS = /^(?:(?:can|could|would|will) you(?: please)?(?: just| quickly)? |(?:i'd|i would) (?:like|love)(?: you)? to |i (?:want|need)(?: you)? to |i wanna |let'?s |let me |go ahead and |would you mind |do me a favou?r and )/;
const AFTER = /(?:,? (?:please|for me|now|right now|quickly|real quick|again please|if you can|thanks|thank you|will you|would you|a (?:little )?bit|a little|a touch|jarvis))+$/;
const OPEN = /^(?:open(?: up)?|opening|show(?: me)?|see|view|look at|take me to|bring me to|go(?: on| over)?(?: to| into)|get(?: me)?(?: to| into| onto)?|bring up|pull up|bring|pull|launch|start(?: up)?|load(?: up)?|visit|head (?:over )?to|jump to|switch (?:over )?to|i (?:want|need)|have a look at|put up|fire up|where (?:is|are)|where's) /;

/** The things, each under the names people use for it. */
const THINGS = [
  [/^downloads?(?: folder)?$|^(?:folder with (?:my|the) )downloads$|^things i(?:'ve| have)? downloaded$/, () => folder("~/Downloads")],
  [/^documents?(?: folder)?$/, () => folder("~/Documents")],
  [/^desktop folder$/, () => folder("~/Desktop")],
  [/^(?:pictures|photos) folder$/, () => folder("~/Pictures")],
  [/^(?:home|user) folder$/, () => folder("~")],
  [/^(?:apps|applications)(?: folder)?$/, () => folder("/Applications")],
  [/^(?:photos?|pics|pictures|camera roll|photo library)$/, () => "open Photos"],
  [/^(?:calendar|diary|schedule|agenda)$/, () => "open Calendar"],
  [/^(?:notes|notes app)$/, () => "open Notes"],
  [/^(?:reminders|to-?do list|to-?dos)$/, () => "open Reminders"],
  [/^(?:messages|texts|imessages?|text messages)$/, () => "open Messages"],
  [/^(?:contacts|address book)$/, () => "open Contacts"],
  [/^(?:calculator)$/, () => "open Calculator"],
  [/^(?:settings|system settings|preferences|system preferences|mac settings|control panel)$/, () => "open System Settings"],
  [/^(?:wi-?fi|bluetooth|sound|display|keyboard|battery|notifications?|privacy|trackpad|mouse|wallpaper|printers?) (?:settings|preferences|options)$/, (m) => `open ${m[0].replace(/ (?:preferences|options)$/, " settings").replace(/^wifi/, "wi-fi")}`],
  [/^(?:settings|preferences) for (?:the |my )?(wi-?fi|bluetooth|sound|display|keyboard|battery|notifications?|privacy|trackpad|mouse|wallpaper|printers?)$/, (m) => `open ${m[1].replace(/^wifi/, "wi-fi")} settings`],
  [/^(?:finder|files|file manager)$/, () => "open Finder"],
  [/^google (docs?|drive|sheets?|slides?|calendar|photos|maps|translate|meet|classroom|keep)$/, (m) => web(GOOGLE[m[1].replace(/^(doc|sheet|slide)$/, "$1s")])],
  [/^(?:a |an )?(?:new|blank|empty|fresh)(?: blank| empty| new)? google (doc|sheet|slide)(?:ument|s|show)?$/, (m) => web(`https://${m[1]}s.new`)],
  [/^gmail$/, () => web("https://mail.google.com")],
];
const GOOGLE = { docs: "https://docs.google.com", drive: "https://drive.google.com", sheets: "https://sheets.google.com", slides: "https://slides.google.com", calendar: "https://calendar.google.com",
  photos: "https://photos.google.com", maps: "https://maps.google.com", translate: "https://translate.google.com", meet: "https://meet.google.com", classroom: "https://classroom.google.com", keep: "https://keep.google.com" };

/** Sites with their address, so that "in Safari" is never taken for a part of the name, and none of them is ever googled. */
const SITES = { youtube: "www.youtube.com", geoguessr: "www.geoguessr.com", "geo guesser": "www.geoguessr.com", geoguesser: "www.geoguessr.com", netflix: "www.netflix.com", amazon: "www.amazon.com", instagram: "www.instagram.com",
  facebook: "www.facebook.com", reddit: "www.reddit.com", wikipedia: "www.wikipedia.org", twitter: "x.com", linkedin: "www.linkedin.com", github: "github.com", ebay: "www.ebay.com", twitch: "www.twitch.tv", pinterest: "www.pinterest.com",
  tiktok: "www.tiktok.com", google: "www.google.com", crazygames: "www.crazygames.com", "crazy games": "www.crazygames.com", chess: "www.chess.com", "chess.com": "www.chess.com", duolingo: "www.duolingo.com", "disney plus": "www.disneyplus.com", "prime video": "www.primevideo.com", vinted: "www.vinted.fr" };
const OWN_PAGES = [
  [/^youtube (?:history|watch history)$/, "https://www.youtube.com/feed/history"], [/^(?:youtube )?watch later(?: list| playlist)?(?: on youtube)?$/, "https://www.youtube.com/playlist?list=WL"],
  [/^youtube (?:subscriptions|subs)$/, "https://www.youtube.com/feed/subscriptions"], [/^(?:liked videos(?: on youtube)?|youtube likes)$/, "https://www.youtube.com/playlist?list=LL"],
  [/^(?:amazon orders|order history on amazon|orders on amazon|amazon order history)$/, "https://www.amazon.com/gp/css/order-history"],
  [/^(?:instagram (?:messages|dms|inbox)|(?:messages|dms) on instagram)$/, "https://www.instagram.com/direct/inbox/"], [/^saved (?:posts|reels) on instagram$|^instagram saves$/, null],
  [/^(?:github notifications|notifications on github)$/, "https://github.com/notifications"],
];
const BROWSERS = { safari: "Safari", chrome: "Google Chrome", "google chrome": "Google Chrome", firefox: "Firefox", edge: "Microsoft Edge", arc: "Arc", brave: "Brave Browser" };

/** Remarks and roundabout ways that are wishes all the same. IT: what makes a sound or shines. */
const SOUND = "(?:it|that|this|the (?:sound|volume|music|video|mac|speakers?)|everything)", LIGHT = "(?:it|that|this|the (?:screen|display|brightness)|my screen)", WORDS = "(?:the (?:text|page|writing|font|letters|words)|this (?:text|page|writing|font)|everything)";
const TOO = "(?:'s| is|'re| are| looks| sounds) (?:way |far |much |a bit |a little |really |just )*too ";
const say = (re, to) => [new RegExp(`^(?:${re})$`), to];
const REMARKS = [
  say(`${SOUND}${TOO}loud|too loud|(?:not so|less) loud|(?:make|turn) ${SOUND} (?:quieter|softer|less loud)|quieter|softer|(?:lower|reduce|decrease) (?:the )?(?:sound|volume)|bring the (?:sound|volume) down`, "turn the volume down"),
  say(`${SOUND}${TOO}(?:quiet|soft|low)|too quiet|louder|i (?:can't|cannot|can hardly|can barely|don't) hear (?:it|anything|a thing|that|this|the (?:music|video))|(?:make|turn) ${SOUND} (?:louder|more loud)|(?:raise|increase|boost) (?:the )?(?:sound|volume)|bring the (?:sound|volume) up`, "turn the volume up"),
  say(`(?:turn|switch|shut) (?:off )?(?:the )?(?:sound|audio|noise)(?: off)?|(?:kill the|cut the) (?:sound|audio)|silence(?: (?:it|the mac|my mac))?|shut (?:it|that) up`, "mute"),
  say(`(?:turn|switch) (?:on )?(?:the )?(?:sound|audio)(?: back)?(?: on)?|sound (?:back )?on|(?:bring|give me) (?:the )?sound back`, "unmute"),
  say(`${LIGHT}${TOO}bright|too bright|(?:make|turn) ${LIGHT} (?:darker|dimmer|less bright)|dim (?:it|the (?:screen|display)|my screen)|(?:my eyes hurt|this hurts my eyes)|(?:lower|reduce|decrease) the brightness`, "turn the brightness down"),
  say(`${LIGHT}${TOO}(?:dark|dim)|too dark|i (?:can't|cannot|can hardly|can barely) see (?:the screen|my screen)|(?:make|turn) ${LIGHT} brighter|brighten (?:it|the (?:screen|display)|my screen)|(?:raise|increase) the brightness`, "turn the brightness up"),
  say(`${WORDS}${TOO}(?:small|tiny|little)|i (?:can't|cannot|can hardly|can barely) read (?:it|this|that)|(?:make) ${WORDS} (?:bigger|larger)|(?:enlarge|increase) (?:it|this|the (?:text|page|font)(?: size)?)|(?:bigger|larger) (?:text|letters|font)`, "zoom in"),
  say(`${WORDS}${TOO}(?:big|large|huge)|make ${WORDS} smaller|smaller (?:text|letters|font)`, "zoom out"),
  say("(?:go|take me|bring me|get me) (?:back )?(?:to )?(?:the )?(?:previous|last|one) (?:page|site|website)(?: back)?|back to (?:the )?(?:previous|last) (?:page|site)|(?:one|a) page back|back a page|go back (?:one|a) page|where i (?:just )?was(?: before)?", "go back"),
  say("(?:go |take me )?(?:to )?(?:the )?next page forward|(?:one|a) page forward|forward a page", "go forward"),
  say("(?:get rid of|kill|shut|dismiss|ditch|lose|drop) (?:this|that|the|the current) (?:tab|page)|i(?:'m| am) (?:done|finished) with this (?:tab|page)|i don't need this (?:tab|page)(?: any ?more)?|close (?:the|the current|that) tab", "close this tab"),
  say("(?:get rid of|kill|shut|dismiss) (?:this|that|the|the current) window|i(?:'m| am) (?:done|finished) with this window|i don't need this window(?: any ?more)?", "close this window"),
  say("(?:bring back|reopen|restore|undo closing|get back|i want back|give me back) (?:the |that |my )?(?:last |closed )?tab(?: i (?:just )?closed)?|i (?:accidentally |didn't mean to |just )+closed? (?:that|a|the|my) tab(?: by (?:accident|mistake))?|oops,? i closed (?:the|that|my) tab", "reopen the last tab"),
  say("(?:refresh|reload) (?:this|it)|(?:refresh|reload) (?:this|the) (?:page|site|website|tab)|(?:refresh|reload) the tab|(?:load|try) (?:this|it|the page) again|(?:this|the) page (?:is stuck|isn't loading|is not loading|won't load|froze)", "reload this tab"),
  say("(?:go |scroll |take me |jump )?(?:all the way |right )?(?:back )?(?:up )?to the (?:very )?(?:top|beginning|start)(?: of (?:the|this) page)?|(?:the )?top of (?:the|this) page", "scroll to the top"),
  say("(?:go |scroll |take me |jump )?(?:all the way |right )?(?:down )?to the (?:very )?(?:bottom|end)(?: of (?:the|this) page)?", "scroll to the bottom"),
  say("(?:play|put on|start|resume|continue) (?:the |my |some )?(?:music|song)(?: again)?|(?:music|song) (?:on|please)", "play music"),
  say("(?:stop|pause|hold|quit) (?:the |this |my )?(?:music|song|video|film|movie|playing)|(?:hang on|wait),? pause (?:it|that|this)|hold it there", "pause it"),
  say("(?:skip|next) (?:this |the |that )?(?:song|track)|skip (?:this|that) one|(?:i don't like|i hate) this (?:song|one|track)|not this (?:song|track)|(?:play |put on )?(?:the next|another|a different) (?:song|track)|change the song", "next song"),
  say("(?:play |put on |go back to )?(?:the )?(?:last|previous) (?:song|track)(?: again)?|(?:song|track) before(?: this(?: one)?)?", "previous song"),
  say("(?:get|put) (?:everything|all (?:of )?(?:this|these|the windows?)) (?:out of (?:the|my) way|away)|(?:clear|clean up|tidy(?: up)?) (?:the|my) screen|(?:too many|all these) windows(?: are)?(?: open)?", "hide everything"),
  say("(?:let me see|show(?: me)?|go to|back to|take me to) (?:the|my) desktop", "show the desktop"),
  say("(?:lock|secure) (?:it|the (?:mac|screen|computer)|my (?:mac|screen|computer))|i(?:'m| am) (?:leaving|stepping away|going away)(?: for a (?:minute|moment|bit))?,? lock (?:it|the mac|my mac)", "lock my Mac"),
  say("(?:don't let (?:anybody|anyone|people) disturb me|i don't want to be disturbed|no (?:more )?notifications|stop (?:the|all|these) notifications|silence (?:the |my |all )?notifications)", "turn on do not disturb"),
  say("(?:let (?:notifications|people) through again|notifications (?:back )?on(?: again)?|i can be disturbed again)", "turn off do not disturb"),
  say("(?:take|grab|make|do|snap) (?:me )?(?:a |another )?(?:screenshot|screen ?shot|picture of (?:the|my) screen|screen ?grab)(?: of (?:this|the screen|my screen))?|(?:screenshot|capture) (?:this|it|the screen|my screen)", "take a screenshot"),
  say("(?:make|have) (?:this|it|the (?:window|video|app)) (?:full ?screen|fill the (?:whole )?screen|as big as (?:possible|it gets))|(?:go|put it|put this) (?:in(?:to)? )?full ?screen", "full screen"),
  say("(?:get|go|come) out of full ?screen|(?:leave|stop|end|no more) full ?screen|not full ?screen", "exit full screen"),
  say("(?:i want to|let me|can i) (?:browse|surf) (?:privately|in private|in secret)|(?:open )?(?:a |an )?(?:incognito|private)(?: (?:window|tab|mode))?|go incognito", "open a private window"),
];

/** The wish alone: without a greeting, "could you", "please", "for me". */
export function wishOf(said) {
  let t = plain(said);
  for (let was = ""; was !== t;) { was = t; t = t.replace(BEFORE, "").replace(ASKS, "").replace(AFTER, "").replace(/[.!?,\s]+$/, "").trim(); }
  return t;
}

/** What is meant: a plain command (a string), { plan: [calls] }, or null. `find(name)`: the installed app of that name, which wins over a site. */
export function meaningOf(said, { find = () => null } = {}) {
  if (typeof said !== "string" || said.length > 120) return null;
  const wish = wishOf(said);
  for (const [re, to] of REMARKS) if (re.test(wish)) return to;
  // "get my downloads up": the little word at the end belongs to the verb.
  const asked = OPEN.exec(wish), rest = asked && wish.slice(asked[0].length).replace(/ (?:up|open)$/, "");
  if (!rest) return null;
  const inside = / (?:in|on|with|using) (?:the )?([a-z ]+?)(?: browser)?$/.exec(rest), app = BROWSERS[inside?.[1]];
  const thing = (app ? rest.slice(0, inside.index) : rest).replace(/^(?:(?:my|the|our|all|of|up)\s+)+/, "").replace(/ (?:website|site|web ?page|page)$/, "");
  const page = OWN_PAGES.find(([re]) => re.test(thing));
  if (page) return page[1] ? web(page[1], app) : null;
  const site = Object.hasOwn(SITES, thing) && SITES[thing];
  if (site && (app || !find(thing))) return web(`https://${site}`, app);
  for (const [re, to] of THINGS) {
    const m = re.exec(thing);
    if (!m) continue;
    const r = to(m);
    if (app && typeof r !== "string" && r.plan[0].name === "open_app") return { plan: [call("open_app", { ...r.plan[0].args, app })] };
    return app ? null : r;
  }
  return null;
}

const PLACE = "(school|uni(?:versity)?|college|campus|student|work|office|business|company|job|second|other)";
const BOX = "(?:g ?mail|google mail|google account|inbox)"; // a box of its own, never one letter: "the email from work about my salary" is a letter
const OTHER_MAIL = new RegExp(`\\b${PLACE}(?:'s)? ${BOX}\\b|\\bmy ${PLACE}(?:'s)? e?-?mail\\b|\\bmy ${PLACE.replace("|second|other", "")}(?:'s)? e?-?mails\\b`
  + `|\\b(?:${BOX}(?: account)?|e?-?mail account) (?:of|for|from|at|with) (?:my |the )?${PLACE}\\b`, "i");
const SCHOOL = /school|uni|college|campus|student/i;

/** "My school Gmail" is an account, not a search: what the AI is told with the task, or "". */
export function accountNote(text) {
  const m = OTHER_MAIL.exec(String(text ?? ""));
  if (!m) return "";
  const which = m.slice(1).find(Boolean), school = SCHOOL.test(which);
  return `[Account: "${m[0]}" means their Gmail with another account of theirs, never words to search for. Open https://accounts.google.com/AccountChooser?continue=https://mail.google.com/mail/ : Google's own list of their accounts, with no mail behind it (a click beside the list in Gmail opened a letter). Only read there the address ${school
    ? "whose address ends in that of a school (.edu, .ac.uk, .net, or a name with school, college, lycee, univ or academy in it), not gmail.com" : `that is for ${which} (an address that does not end in gmail.com, or their own words tell which)`}; press nothing on that page. Then open https://mail.google.com/mail/?authuser=THAT_ADDRESS in the same tab: it shows that inbox. Do there what else they asked, and open no letter that was not asked for. `
    + "Keep to a rule of theirs that names the account. If the list has none, say which accounts are there; sign in to nothing and type no password.]";
}
