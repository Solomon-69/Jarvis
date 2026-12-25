// Other ways to say an instant action (instant.js): the French and Spanish for opening, closing and the volume, "open up",
// and websites people call by their name. The instruction comes back in the words instant.js reads, or as it was.
const plain = (s) => s.toLowerCase().replace(/’/g, "'").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const SITES = { youtube: "youtube.com", gmail: "mail.google.com", google: "google.com", "google maps": "maps.google.com", "google docs": "docs.google.com", "google drive": "drive.google.com",
  "google calendar": "calendar.google.com", netflix: "netflix.com", instagram: "instagram.com", tiktok: "tiktok.com", amazon: "amazon.com", wikipedia: "wikipedia.org", reddit: "reddit.com",
  linkedin: "linkedin.com", facebook: "facebook.com", twitter: "x.com", github: "github.com", ebay: "ebay.com", spotify: "open.spotify.com", whatsapp: "web.whatsapp.com", twitch: "twitch.tv", pinterest: "pinterest.com" };

const POLITE = /^(?:(?:est-ce que )?(?:tu peux|peux[- ]tu|pourrais[- ]tu)|je (?:veux|voudrais) que tu|puedes|podrias)\s+|\s*,?\s*(?:s'il te plait|s'il vous plait|por favor)$/g;
const HEADS = [
  [/^(?:ouvre|ouvrez|ouvrir|lance|lancer|abre|abrir|abreme)(?:-moi)?\s+(?:l'application |la aplicacion |l'app |la app )?/, "open "],
  [/^(?:ferme|fermer|quitte|quitter|cierra|cerrar)\s+(?:l'application |la aplicacion |l'app |la app )?/, "quit "],
];
const WHOLE = [
  [/^(?:mets?|mettre|regle|pon|poner)\s+(?:le (?:volume|son)|el volumen)\s+(?:a|al)\s+(\d{1,3})(?:\s*(?:%|pour ?cent|por ciento))?$/, "set the volume to $1"],
  [/^(?:monte|augmente|sube)\s+(?:le (?:volume|son)|el volumen)$/, "turn the volume up"],
  [/^(?:baisse|diminue|baja)\s+(?:le (?:volume|son)|el volumen)$/, "turn the volume down"],
  [/^(?:coupe le son|silencia el (?:sonido|volumen))$/, "mute"],
  [/^(?:remets le son|activa el sonido)$/, "unmute"],
  [/^(?:turn (?:it|that) (?:up|down))(?: a (?:bit|little))?$/, (m) => `turn the volume ${/\bup\b/.test(m) ? "up" : "down"}`],
  [/^turn (?:the )?(volume|sound) (up|down) a (?:bit|little)$/, "turn the volume $2"],
];

/** `t` in the words of instant.js. `find(name)`: the installed app of that name, which wins over the website. */
export function instantWords(t, find = () => null) {
  const p = plain(t).replace(POLITE, "").trim();
  for (const [re, to] of WHOLE) if (re.test(p)) return p.replace(re, to);
  let out = t.replace(/^open up\s+/i, "open ");
  for (const [re, to] of HEADS) if (re.test(p)) out = to + p.replace(re, "").replace(/\s+(?:et|y)\s+(?=\S+$)/, " and ");
  const site = /^(?:open|go to|visit|show me)\s+(?:the )?(.+?)(?: website| site)?$/i.exec(out);
  const url = site && SITES[plain(site[1])];
  return url && !find(site[1]) ? `open ${url}` : out;
}

const TIME = /^(?:what(?:'s| is) the time|what time is it|do you have the time|tell me the time|quelle heure est[- ]il|il est quelle heure|que hora es)(?: now| right now| maintenant| ahora)?$/;
const DATE = /^(?:what(?:'s| is) (?:the date|today's date|the date today|today)|what day is it|what day is it today|on est quel jour|quel jour on est|quel jour sommes[- ]nous|que dia es(?: hoy)?)$/;

/** The time or the date, said at once: a sentence, or null when that is not the question. */
export function clockAnswer(t, now = new Date()) {
  const p = plain(t).trim(), lang = /^(?:quel|il est|on est)/.test(p) ? "fr" : /^que (?:hora|dia)/.test(p) ? "es" : "en";
  if (TIME.test(p)) return { en: "It is ", fr: "Il est ", es: "Son las " }[lang] + now.toLocaleTimeString(lang === "en" ? "en-GB" : lang, { hour: "2-digit", minute: "2-digit" }) + ".";
  if (DATE.test(p)) return { en: "It is ", fr: "On est ", es: "Hoy es " }[lang] + now.toLocaleDateString(lang === "en" ? "en-GB" : lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + ".";
  return null;
}
