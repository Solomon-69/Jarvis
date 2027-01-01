// Pop-ups inside a web page: cookie questions, newsletter offers, "get the app". Found in the accessibility tree and answered by fixed
// words, without a model: refuse, or close; where a cookie question offers neither, its options are opened and saved as they are (all off
// is what the law makes them start as). An "accept or pay" wall is left open: accepting is
// a yes, and a yes is the person's (the press is asked about, src/rules/).
// Never pressed here: sign in, subscribe, buy, anything that is not plainly a way out.
const norm = (s) => String(s ?? "").toLowerCase().replace(/[’‘]/g, "'").replace(/[\u200b-\u200f\u2060]/g, "").replace(/\s+/g, " ").replace(/^[\s.»›>→]+|[\s.!»›>→]+$/g, "").trim();
const whole = (words) => new RegExp(`^(?:${words.join("|")})$`, "iu");

// Said only by cookie questions, so they count anywhere on a page, dialog or not.
const REFUSE = whole([
  "(?:reject|decline|refuse|deny|disagree to|object to|disable)(?: all)?(?: (?:optional|non-essential|unnecessary|additional|analytics|tracking))?(?: cookies)?(?: and (?:close|continue))?", "disagree(?: and close)?", "i (?:do not|don't) (?:accept|agree|consent)", "do not (?:accept|consent)",
  "(?:accept |use |allow |keep )?(?:only )?(?:the )?(?:strictly )?(?:necessary|essential|required)(?: cookies)?(?: only)?", "continue without (?:accepting|agreeing|consent)(?: .{1,20})?", "necessary cookies only",
  "(?:tout |tous )?refuser(?: tout| tous)?(?: les cookies)?(?: et (?:fermer|continuer))?", "je refuse(?: tout)?", "continuer sans accepter", "(?:accepter )?uniquement (?:les cookies )?(?:nécessaires|essentiels)", "non,? merci",
  "rechazar(?: tod[ao]s?)?(?: las cookies)?", "solo (?:las )?(?:necesarias|esenciales)", "continuar sin aceptar", "(?:alle )?(?:cookies )?ablehnen", "alle ablehnen", "nur (?:notwendige|erforderliche|essenzielle)(?: cookies)?(?: .{1,16})?", "weiter ohne (?:zustimmung|einwilligung)",
  "rifiuta(?: tutt[io])?", "continua senza accettare", "alles? weigeren", "rejeitar(?: tudo| todos)?",
]);
const ANYWHERE = /cookie|all|tou[st]|todo|tutt|alle|necessary|essential|nécessaires|essentiels|notwendig|without (?:accepting|agreeing)|sans accepter|ohne/i; // "Decline" on its own could be a calendar's
const CLOSE = whole(["close(?: (?:this|the))?(?: (?:dialog|modal|popup|pop-up|window|banner|message|overlay|button|ad|advert))*", "dismiss(?: .{1,20})?", "x", "×", "✕", "✖", "no,? thanks?(?: you)?(?:,? .{1,40})?", "not (?:now|today|interested)", "maybe later", "later", "remind me later", "skip(?: .{1,12})?", "stay (?:on|in) .{1,20}", "stay signed out", "continue (?:to|in|on|with) (?:the )?(?:site|web ?site|browser|web)", "continue without .{1,30}",
  "fermer(?: .{1,24})?", "plus tard", "pas maintenant", "non merci", "ignorer", "cerrar", "ahora no", "no,? gracias", "más tarde", "schließen", "nein,? danke", "später", "nicht jetzt", "chiudi", "no,? grazie", "sluiten", "fechar"]);
const OPTIONS = whole(["(?!(?:more|show|set|change|view|edit|privacy)$)(?:manage|more|cookie|privacy|show|customi[sz]e|set|change|view|edit)(?: (?:my|your|cookie|privacy|consent))* ?(?:options|preferences|settings|choices|purposes|cookies)?", "options", "settings", "preferences", "let me choose", "learn more and customi[sz]e", "gérer(?: .{1,30})?", "paramétrer(?: .{1,24})?", "personnaliser(?: .{1,20})?", "paramètres(?: .{1,20})?", "configurar(?: .{1,16})?", "gestionar(?: .{1,16})?", "einstellungen(?: .{1,16})?", "mehr optionen"]);
const SAVE = whole(["(?:confirm|save)(?: (?:my|your|and))*(?: (?:choices?|preferences|settings|selections?|exit|close|continue))*", "(?:confirmer|enregistrer|valider)(?: .{1,30})?", "confirmar(?: .{1,24})?", "guardar(?: .{1,24})?", "auswahl (?:bestätigen|speichern)", "(?:einstellungen )?speichern"]);
const ACCEPT = whole(["(?:yes,? )?(?:i )?(?:accept|agree|consent|allow)(?: (?:all|to all|cookies|and|&|continue|close|proceed))*", "(?:tout )?accepter(?: (?:tout|et|continuer|fermer|les cookies))*", "aceptar(?: (?:todo|todas|y|continuar|las cookies))*", "(?:alle )?(?:cookies )?(?:akzeptieren|zustimmen)(?: und weiter)?", "akzeptieren und weiter", "accetta(?: (?:tutti|tutto|e|continua))*"]);
const COOKIES = /\bcookies?\b|\bconsent|personal data|données personnelles|partners|partenaires|datenschutz|privacy|traceurs/i;
const SECRET = /\b(?:password|passcode|mot de passe|contraseña|passwort)\b/i;
const DIALOG = /^(?:web |web application )?(?:alert )?(?:dialog|dialogue|diálogo|dialogfeld)(?: web)?\b/i;
const FRAME = /^(?:html content|contenu html|contenido html|html-inhalt|contenuto html|conteúdo html)/i; // a page within the page
const FRAME_MOST = 90, END = 45, BESIDE = 8;
const PRESS = /^(?:toggle )?(?:button|link|bouton|lien|botón|enlace|taste|schaltfläche)\b\s*/i;

function parse(tree) {
  return String(tree ?? "").split("\n").map((l) => /^(\t*)(\d+) (.*)$/.exec(l)).filter(Boolean).map((m) => ({ depth: m[1].length, index: Number(m[2]), rest: m[3].replace(/,? Secondary Actions:.*$/, "") }));
}
const labels = (rest) => { const own = rest.replace(PRESS, ""); return [own.replace(/\b(?:Description|Value|Help|ID):.*$/, ""), ...[...own.matchAll(/\b(?:Description|Help): ([^,]+)/g)].map((m) => m[1])].map(norm).filter(Boolean); };
const within = (nodes, i) => { let j = i + 1; while (j < nodes.length && nodes[j].depth > nodes[i].depth) j++; return nodes.slice(i, j); };
/** A button's name may only be in the texts it holds. */
const buttonsOf = (all, from = all) => from.filter((n) => PRESS.test(n.rest) && !/\(disabled\)/.test(n.rest)).map((n) => {
  const own = labels(n.rest); if (own.length) return { index: n.index, names: own };
  return { index: n.index, names: [norm(within(all, all.indexOf(n)).slice(1).map((c) => /Value: (.*)$/.exec(c.rest)?.[1] ?? "").join(" "))].filter(Boolean) };
});
const by = (buttons, re) => buttons.find((b) => b.names.some((n) => re.test(n)));

/** `only: "cookies"` leaves every other dialog alone: an agent may have opened it itself.
 * The way out of the pop-up on top of the page: {index, label, how, about}, or {about, stuck: true} for one with no plain way out, or null. */
export function wayOut(tree, { tried = [], only = "" } = {}) {
  let stuck = null;
  const nodes = parse(tree), found = [];
  // While a page asks something, Safari calls its whole window a dialog. What holds the page itself is no pop-up: "More" in its menu was pressed there (1 Jan 2027).
  const page = nodes.find((n) => FRAME.test(n.rest));
  nodes.forEach((n, i) => { if (!DIALOG.test(n.rest)) return; const part = within(nodes, i); if (!page || !part.includes(page)) found.push(part); });
  // Many cookie questions are a small page of their own in a frame, with no dialog around it.
  nodes.filter((n) => FRAME.test(n.rest)).slice(1).forEach((n) => { const part = within(nodes, nodes.indexOf(n)); if (part.length < FRAME_MOST && COOKIES.test(part.map((c) => c.rest).join(" "))) found.push(part); });
  const pick = (b, how, about) => ({ index: b.index, label: b.names[0], how, about });
  for (const part of found.reverse()) { // the last one is on top
    const text = part.map((n) => n.rest).join(" "), about = norm(part[0].rest.replace(DIALOG, "").replace(FRAME, "").replace(/^\s*Description:/, "")).slice(0, 90) || "a cookie question", buttons = buttonsOf(nodes, part);
    const cookies = COOKIES.test(text);
    if (SECRET.test(text) || !buttons.length || (only === "cookies" && !cookies)) continue;
    const b = by(buttons, REFUSE), fresh = (x) => x && !tried.includes(x.names[0]);
    if (fresh(b)) return pick(b, "refuse", about);
    if (cookies && fresh(by(buttons, SAVE))) return pick(by(buttons, SAVE), "save", about);
    if (cookies && fresh(by(buttons, OPTIONS))) return pick(by(buttons, OPTIONS), "options", about);
    if (fresh(by(buttons, CLOSE))) return pick(by(buttons, CLOSE), "close", about);
    if (cookies) stuck = { about, stuck: true };
  }
  if (!COOKIES.test(nodes.map((n) => n.rest).join(" "))) return stuck;
  const fresh = (b) => b && !tried.includes(b.names[0]), all = buttonsOf(nodes), about = "a cookie question";
  const loose = all.find((b) => fresh(b) && b.names.some((n) => REFUSE.test(n) && ANYWHERE.test(n)));
  if (loose) return pick(loose, "refuse", about);
  // A question put at the end of the page with nothing around it: known by its accept button, so a footer's "Cookie settings" is not one.
  const end = nodes.slice(-END), accept = COOKIES.test(end.map((n) => n.rest).join(" ")) ? all.find((b) => end.some((n) => n.index === b.index) && b.names.some((n) => ACCEPT.test(n))) : null;
  if (!accept) return stuck;
  const beside = all.filter((b) => fresh(b) && Math.abs(b.index - accept.index) <= BESIDE);
  for (const [re, how] of [[REFUSE, "refuse"], [SAVE, "save"], [OPTIONS, "options"]]) if (by(beside, re)) return pick(by(beside, re), how, about);
  return { about, stuck: true };
}

/** Whether a tree shows a web page at all. */
export const isPage = (tree) => parse(tree).some((n) => FRAME.test(n.rest));
/** Whether the page itself is in the tree yet: a browser gives its frame first and the page a moment later. */
export const pageRead = (tree) => parse(tree).length > 25;
