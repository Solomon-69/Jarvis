// "Draw a tiger": what is to be drawn, and where on the screen. Charts, plans and shapes in a document are other work: the AI does those.
import { asked, drawsElsewhere, sansFreeform, withoutFreeform } from "./asked.js";
import { mannerIn } from "./style.js";
const ASKS = /^\W*(?:(?:hey |ok(?:ay)? )?jarvis\W+)?(?:(?:no|nah|actually|wait|hold on|never ?mind|forget (?:it|that)|stop|ok(?:ay)?|so|well|and|but|al ?right|right|great|good|yes|yeah|yep|hey|hi|hello|oh|jarvis|please|now|then|just|try again|again|(?:once|one) more(?: time)?|go on|come on|listen)\b[\s,.!-]*)*(?:(?:please|now|then|just|can you|could you|will you|would you|can you please|could you please|go and|i want you to|i(?:'d| would) like you to|let's|let us)\s+)*(?:draw|paint|sketch)\b\s*(.*)$/i;
const FORM = /^(?:me |us )?(?:(?:a|an|the|some) )?(?:(?:very |really |nice |beautiful |realistic |detailed |quick |big |good |new |digital |another )*)(?:picture|image|photo(?:graph)?|drawing|painting|sketch|portrait|illustration) of\s+/i;
const TAIL = /[\s,]+(?:please|thanks|thank you|instead|rather|for me|for us|now|right now|again|jarvis|(?:as )?(?:realistic(?:ally)?|detailed|well|good|nicely|quickly|fast|beautiful(?:ly)?)(?: as (?:you can|possible))?|in (?:great |high |full |much )?detail|(?:in|on|with|using) (?:the |an? )?(?:excalidraw|white ?board|drawing board|browser|screen|whole screen|full screen|main screen|google chrome|chrome|firefox|brave|microsoft edge)(?: app| page| website| tab| window)?|(?:in|with|using) safari)[\s.!?]*$/i;
/** "In the open tab", "in the same window", "there": on the board that is open already, not in a new window (Solomon, 31 Dec 2026). */
const THERE = /[\s,]+(?:(?:in|on|into|onto|inside|using|with) (?:the |that |this |my )?(?:(?:same|open|opened|existing|current|old|last|previous) (?:excalidraw |drawing )?(?:tab|window|board|white ?board|page|canvas|one)|(?:excalidraw |drawing )?(?:tab|window|board|white ?board|page|canvas) (?:that is |that's |which is |i have |i've got )?(?:already |still )?open(?:ed)?|(?:the |that |this |my )(?:excalidraw |drawing )(?:tab|window|board|white ?board|page|canvas)|(?:this |my )(?:own )?(?:browser )?tab)|(?:right |over )?there)[\s.!?]*$/i;
const PLACE = /[\s,]+(?:on|in|at|to) (?:the |my )?(left|right)(?:[- ]hand)?(?: (?:half|side|part))?(?: of (?:the |my )?(?:screen|display|desktop))?[\s.!?]*$/i;
/** "In portrait", "in landscape format", "as a wide picture": the shape of the picture, said at the end. "A portrait of …" and "a landscape" are things to draw. */
const SHAPE = /[\s,]+(?:(?:in|as|on)(?: an?| the)? |and (?:make|keep|do) it )(portrait|landscape|vertical|horizontal|upright|tall|wide|widescreen)(?:[- ](?:format|mode|orientation|shape|layout|view|picture|image|one))?[\s.!?]*$|[\s,]+(portrait|landscape|vertical|horizontal|upright)[- ](?:format|mode|orientation|shape|layout)[\s.!?]*$/i;
/** Not pictures of something: words with "draw" in them, plans and charts, shapes for a document, what only the user can show. */
const OTHER = /^(?:up|on|in|out|over|from|near|back|attention|breath|blood|money|cash|near|the (?:line|curtains?|blinds?|conclusion)|(?:an?|the|some|any) (?:conclusions?|comparisons?|names?|winners?|lessons?|blank|bath|distinction|parallels?|cards?|lots?|salary|crowd|breath|line|lines|arrows?|box|boxes|circles?|rectangles?|squares?|triangles?|ovals?|ellipses?|shapes?|dots?|cross|underline)|conclusions?|lots?|cards?|straws?)\b/i;
/** No thing to draw: a word that points at what is already there, or the start of another sentence. */
const NO_THING = /^(?:me |us )?(?:it|this|that|these|those|them|him|her|here|there|one|what|how|where|when|why|again|more|better|faster|slower|bigger|smaller|now|please|for|to|so|if|then|well|nothing|something else)\b/i;
const PLAN = /\b(?:diagrams?|flow ?charts?|charts?|graphs?|mind ?maps?|tables?|time ?lines?|floor ?plans?|blue ?prints?|wire ?frames?|mock ?ups?|schem(?:a|e|atic)s?|plots?|histograms?|logos?|icons?|org ?charts?|sequence|architecture of|structure of|process|equations?|formulas?|circuit)\b/i;
const THEIRS = /^(?:me|us|him|her|them|it|this|that|these|those|what|whatever i|how|here|there)\b(?! (?:an?|the|some|something|anything)\b)|\b(?:my|our|this|that|these|those|i (?:have|took|made|sent|drew)|same|like (?:it|this|that))\b/i;
const ELSEWHERE = /\b(?:in|on|into|with|using|inside) (?:(?:the|an?|my) )?(?:app )?(?:freeform|notes?|keynote|pages|word|power ?point|google (?:docs|slides|drawings)|figma|canva|preview|paint(?:brush)?|ms paint|photoshop|illustrator|procreate|numbers|excel|minecraft|slides?|document|pdf|photo|picture|screenshot)\b/i;
const MORE = /\b(?:and then|then (?:open|send|write|save|close|play|tell)|and (?:open|send|write|save|close|play|email|put|post|print|share|tell|show|then)|after that|every|when|until|while|if)\b|[?;]\s*\S|\.\s+\S|,\s*(?:no|sorry|wait|i mean|actually|rather)\b/i;
/** Nothing is searched for with these words. */
export const UNFIT = /\b(?:nud(?:e|es|ity|ist)|naked|topless|bottomless|undress(?:ed|ing)?|unclothed|erotic\w*|porn\w*|sex(?:y|ual\w*)?|nsfw|hentai|genital\w*|penis\w*|vagina\w*|vulva\w*|breasts?|nipples?|buttocks|lingerie|fetish\w*|bdsm|masturbat\w*|orgasm\w*|gore|corpses?|beheading|mutilat\w*)\b/i;
const SURPRISE = ["a tiger", "a lighthouse on a cliff", "a red fox", "a sailing ship", "a mountain lake", "a parrot", "a bowl of fruit", "a hot air balloon", "an owl", "a sunflower field"];

/** { subject, place, style?, instead? } when the words ask for a picture of something, else null. */
export function wantsDrawing(words, { pick = Math.random } = {}) {
  if (/free[- ]?form/i.test(words)) words = sansFreeform(words);
  const outside = withoutFreeform(words);
  if (outside !== null) { const w = wantsDrawing(outside, { pick }); return w && { ...w, instead: "Freeform" }; }
  let t = asked(words), place = "full", shape, there;
  t = ASKS.exec(t)?.[1]?.trim();
  if (!t || t.length > 120 || MORE.test(t) || ELSEWHERE.test(t)) return null;
  for (let was = ""; was !== t;) {
    was = t;
    const o = THERE.exec(t);
    if (o) { there = true; t = t.slice(0, o.index); }
    t = t.replace(TAIL, "");
    const p = PLACE.exec(t);
    if (p) { place = p[1].toLowerCase(); t = t.slice(0, p.index); }
    const f = SHAPE.exec(t);
    if (f) { shape = /portrait|vertical|upright|tall/i.test(f[1] ?? f[2]) ? "tall" : "wide"; t = t.slice(0, f.index); }
  }
  t = t.replace(/[\s.!?,]+$/, "");
  const m = mannerIn(t.replace(/^(?:me|us) (?=\S)/i, "")), style = m && { style: m.style };
  if (m) t = m.rest || "something";
  if (/^(?:me |us )?(?:(?:something|anything|a picture|a drawing|some art|whatever)(?: (?:nice|beautiful|cool|you like|you want|impressive|fun|good|realistic|pretty|amazing|else))?)?$/i.test(t)) return { subject: SURPRISE[Math.floor(pick() * SURPRISE.length)], place, ...(shape && { shape }), ...(there && { there }), ...style };
  t = t.replace(FORM, "").replace(/^(?:me|us) (?=\S)/i, "").trim();
  if (!t || OTHER.test(t) || PLAN.test(t) || THEIRS.test(t) || UNFIT.test(t) || t.split(" ").length > 14 || !/\p{L}{2}/u.test(t)) return null;
  return { subject: t, place, ...(shape && { shape }), ...(there && { there }), ...style };
}

/** "A tiger in the woods" found the golfer (31 Dec 2026). */
const IN_WOODS = /\b(in|into|through|across|near|by|at|of|from|between|inside) (?:the |some |deep )*(?:\w+ )?woods\b/g;
/** What is looked for: "a big red fox in the snow" -> "red fox snow". */
export function searchWords(subject) {
  const t = String(subject ?? "").toLowerCase().replace(/[^\p{L}\p{N}' -]+/gu, " ").replace(IN_WOODS, "$1 forest").replace(/\b(an?|the|some) (?:real|actual|proper|living)\b/g, "$1").replace(/\b(?:an?|the|some|one|of|in|on|at|with|and|or|to|by|from|its|his|her|their|is|are|very|really|big|large|small|little|cute|nice|beautiful|pretty|realistic|detailed|cool|amazing|standing|sitting|looking|picture|image|photo|photograph|drawing|painting)\b/g, " ").replace(/\s+/g, " ").trim();
  return t || String(subject ?? "").trim();
}

/** The thing itself, without what it does or where it is: "a tiger walking in the woods" -> "tiger", "a red fox in the snow" -> "red fox". */
export function mainThing(subject) {
  const words = String(subject ?? "").toLowerCase().replace(/[^\p{L}\p{N}' -]+/gu, " ").trim().split(/\s+/);
  const end = words.findIndex((w, i) => i > 0 && (/^(?:in|on|at|with|under|over|near|by|beside|behind|between|through|across|against|during|and|or|who|which|that|while|from|to|is|are)$/.test(w) || (/^\w{2,}ing$/.test(w) && i > 1)));
  return searchWords((end > 0 ? words.slice(0, end) : words).join(" "));
}

/** The newest of these words that speaks of a picture asks for one Jarvis draws on its own board: no other app, diagram or plain shape. */
export function boardPicture(texts) {
  const said = [...texts].reverse().find((t) => typeof t === "string" && /^(?:draw|paint|sketch)\b|\b(?:draw|paint|sketch)\b/i.test(asked(t)));
  if (!said || (drawsElsewhere(said) && !wantsDrawing(said))) return false;
  const what = /\b(?:draw|paint|sketch)\b\s*(.*)$/i.exec(asked(said))[1].trim();
  if (OTHER.test(what.replace(/^(?:me|us) /i, "")) || PLAN.test(what)) return false;
  // "Draw Starry Night", "draw Shrek": a name has no article. Without this the request left the board and ended as a search on the screen (Solomon, 31 Dec 2026).
  return /^(?:me |us )?(?:an?|the|some|two|three|four|five|\d+)\s/i.test(what) || (!NO_THING.test(what) && !!wantsDrawing(said)?.subject);
}

/** What no camera has seen: a painting, a film model or a statue of it is as good as it gets. */
export const IMAGINED = /\b(?:dragons?|unicorns?|fair(?:y|ies)|mermaids?|monsters?|aliens?|goblins?|trolls?|wizards?|witch(?:es)?|ghosts?|el(?:f|ves)|dwar(?:f|ves)|phoenix|griffins?|centaurs?|minotaurs?|cyclops|giants?|angels?|demons?|devils?|vampires?|werewol(?:f|ves)|zombies?|superhero(?:es)?|spaceships?|ufos?|knights?|dinosaurs?|t[- ]?rex|magic(?:al)?|enchanted|imaginary|flying (?:cat|dog|pig|horse|elephant|car|carpet)s?)\b/i;

/** Two things that have to do with each other ("a cat riding a skateboard", "a fox and a hedgehog"): a photo of just that is rare. */
export const isScene = (subject) => /\b\w{3,}ing (?:on )?(?:an?|the|his|her|its|their|two|three|some)\s|\b(?:and|with|versus|vs|wearing|made of)\s/i.test(String(subject ?? "")) && !/\bwith (?:his|her|its) (?:mouth|eyes?|wings?|tongue|ears?)\b/i.test(subject);

/** A light, a weather or a place that makes the picture ("in a storm at night"): a kept photo of the thing alone does not show it. */
export const hasSetting = (subject) => /\b(?:at|by) (?:night|sunset|sunrise|dusk|dawn)\b|\b(?:storm\w*|snow\w*|rain(?:y|ing)?|fog\w*|moonlight|lightning|underwater|on fire|in space)\b/i.test(String(subject ?? ""));

/** A name of somebody or something ("Tiger Woods golfing", "Big Ben"), not a kind of thing ("a tiger in the woods"). */
export const isName = (subject) => /^\p{Lu}[\p{L}'’.-]*\s+(?:(?:van|von|de|da|di|der|la|le|bin|al)\s+)*\p{Lu}/u.test(String(subject ?? "").trim());
/** The name itself: "Tiger Woods" of "Tiger Woods golfing"; null without one. */
/** One name alone, with what they do or where they are: "Messi celebrating a goal" found nothing, because all of it was searched for (31 Dec 2026). */
const ONE_NAME = /^(?!(?:An?|The|One|Two|Three|Four|Five|Some|Many|My|Our|Something|Someone|Anything)\b)\p{Lu}[\p{L}'’-]+(?=\s+(?:\p{Ll}{2,}ing|in|on|at|with|by|as|from|holding)\b)/u;
export const nameIn = (subject) => { const t = String(subject ?? "").trim(); return (t.match(/^\p{Lu}[\p{L}'’.-]*(?:\s+(?:van|von|de|da|di|der|la|le|bin|al|\p{Lu}[\p{L}'’.-]*))+/u) ?? t.match(ONE_NAME))?.[0] ?? null; };
/** One thing alone: "a tiger", "the queen"; not "tigers", "a dog and a cat", "a man with his son". */
export const isOne = (subject) => { const t = String(subject ?? "").trim(); return (/^(?:an?|the|one|my)\s/i.test(t) || isName(t)) && !/\b(?:and|with|two|three|both|couple|pair|group|family|herd|flock|pack|team|crowd|band|people|men|women|children|together|feeding|hugging|kissing|riding)\b|&/i.test(t); };
