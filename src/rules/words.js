// The words the fixed rules (judge.js) look for: what a button says, and what the user said. English, French and
// Spanish, whole labels only, so "Pay rent" in a to-do list is not a payment button.
const whole = (parts) => new RegExp(`^(?:${parts.join("|")})[\\s.…!→›>]*$`, "iu");
const any = (parts) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${parts.join("|")})(?![\\p{L}\\p{N}])`, "iu");
const MONEY = "(?:[€$£]\\s?\\d[\\d.,\\s]*|\\d[\\d.,\\s]*\\s?(?:[€$£]|eur|usd|gbp))";

export const PAY = whole([
  "pay(?: now| securely)?", "pay with .+", "pay (?:and|&) .+", `pay ${MONEY}.*`, "(?:confirm|book|continue|agree) (?:and|&) pay.*", "double.click to pay",
  "buy(?: it)?(?: now)?", "buy now.*", `buy (?:for |with )?${MONEY}.*`, "buy with .+", "buy (?:app|subscription|item|items|tickets?|\\d+ .*)", "purchase(?: now)?", "preorder.*", "pre-order.*",
  "place (?:your |my |the )?order.*", "complete (?:your |my |the )?(?:order|purchase|booking|payment|checkout)", "(?:confirm|submit) (?:your |my |the )?(?:order|purchase|payment|booking)", "order(?: now)?", "order and pay",
  "check ?out(?: now)?", "proceed to (?:checkout|payment)", "start (?:my |your |a )?(?:\\d+.day )?(?:free )?trial.*", "send (?:money|payment)", `send ${MONEY}`, "donate(?: now)?", "add (?:funds|money)", "top up", "place bet", "transfer(?: now| money)?",
  MONEY, `(?:subscribe|rent|get) (?:for )?${MONEY}.*`,
  "payer.*", "acheter(?: .*)?", "commander(?: maintenant)?", "passer (?:la |ma |votre )?commande", "valider (?:la |ma |et payer|le paiement).*", "confirmer (?:et payer|le paiement|la commande|l.achat|ma commande)", "régler.*", "envoyer de l.argent",
  "pagar.*", "comprar(?: .*)?", "realizar (?:el )?pedido", "(?:finalizar|completar|confirmar) (?:la |el )?(?:compra|pedido|pago)", "enviar dinero",
]);

// Never, whoever says yes: there is nothing left afterwards.
export const WIPE = whole(["erase(?: all.*| disk.*| volume.*| mac.*| everything)?", "factory reset.*", "(?:delete|close|deactivate|remove) (?:my |your |this )?account.*", "effacer (?:le disque|tout|l.intégralité).*", "supprimer (?:mon|le|votre) compte.*", "eliminar mi cuenta.*"]);
export const DESTROY = whole([
  "empty (?:the )?(?:trash|bin).*", "securely empty.*", "delete (?:immediately|permanently|forever|for good).*", "(?:permanently|immediately) delete.*",
  "vider la corbeille.*", "supprimer (?:définitivement|immédiatement|pour toujours).*",
  "vaciar (?:la )?papelera.*", "eliminar (?:definitivamente|permanentemente|inmediatamente|para siempre|de inmediato).*",
]);
// Anything that is gone from where it was, the Trash included, and work thrown away unsaved.
export const DELETE = whole(["(?:yes|no|ok),? (?:delete|remove|discard).*", "(?:.{1,30} )(?:and|&) delete", "remove(?! (?:formatting|filters?|highlight|links?|styles?|background|from (?:dock|sidebar|cart|basket|favou?rites)))(?: .{1,40})?", "overwrite.*", "écraser.*", "sobrescribir.*", "delete(?! key).*", "move (?:.{1,60} )?to (?:the )?(?:trash|bin)", "trash", "bin", "discard.*", "don.?t save", "revert.*", "supprimer.*", "(?:mettre|placer|déplacer) .*(?:à|dans|vers) la corbeille", "ne pas enregistrer", "eliminar.*", "borrar.*", "(?:mover|trasladar) .*a la papelera", "no guardar"]);
export const CLEAR = whole(["clear (?:all|history|everything|browsing|chat|conversation|list|recents?|data|.{1,30} data).*", "effacer (?:l.historique|les données|la conversation).*", "borrar (?:historial|datos).*"]);
// Beside a text that is written, these send it; with nothing written they only open the place to write.
export const REPLY = whole(["share", "invite", "forward", "partager", "inviter", "reply(?: all)?", "comment", "add (?:a )?comment", "répondre", "commenter", "responder", "comentar"]);
export const MESSAGE_FIELD = /\b(?:messages?|reply|replies|comments?|chat|tweet|post|what.s happening|répon\w+|commentaires?|mensajes?|responder|comentarios?)\b/i;
export const UNSAVED = /\b(?:save|enregistrer|guardar)\b/i;
export const REPLACE = whole(["replace(?! (?:all|with|and)\\b).*", "overwrite.*", "remplacer", "écraser.*", "reemplazar", "sobrescribir.*"]);
export const INSTALL = whole(["install(?: now| anyway| app| .{1,40})?", "installer(?: .{1,40})?", "instalar(?: .{1,40})?", "add (?:extension|to chrome|to firefox|to safari)", "update now", "restart now"]);
export const CONNECT = whole(["connect(?: .{1,40})?", "authorize(?: .{1,40})?", "authorise(?: .{1,40})?", "link account.*", "se connecter avec .*", "associer.*", "conectar .*"]);
// "Accept all", "I agree": a yes to a web site's terms or trackers.
export const AGREE = whole(["(?:yes,? )?(?:i )?(?:accept|agree|consent)(?: .{1,40})?", "(?:tout |j.)?accepte[rz]?(?: .{1,40})?", "aceptar?(?: .{1,40})?"]);
export const EXTENSION = /extension|erweiterung|extensión/i;
// A plain button becomes a permanent one when its dialog says there is no way back.
export const DELETE_BUTTON = whole(["delete.*", "remove.*", "erase.*", "empty.*", "ok", "yes", "continue", "confirm", "discard.*", "don.t save", "supprimer.*", "effacer.*", "continuer", "oui", "eliminar.*", "borrar.*", "continuar", "sí"]);
export const NO_WAY_BACK = /(?:can.?t|cannot|can not|not be able to) (?:be )?und(?:o|one)|permanent|immediately|for ?ever|irreversib|irréversib|définitivement|immédiatement|(?:ne (?:peut|pouvez|pourrez)).{0,20}annul|no se puede deshacer|no podrás deshacer|para siempre/i;

export const SEND = whole([
  "send(?! (?:to back|backwards?|to (?:the )?back)\\b)(?: .{1,40})?", "post(?: now| comment| reply| all)?", "publish(?: now)?", "tweet", "share now", "(?:.{1,30} )(?:and|&) send", "(?:yes|ok|no),? send.*", "unsubscribe.*", "se désabonner.*", "(?:confirm )?merge(?: pull request)?", "invite (?:people|members?|\\d+ .*)", "submit(?: .{1,30})?", "subscribe(?: now)?", "place bid", "accept invitation",
  "envoyer(?: .{1,20})?", "publier(?: .{1,20})?", "soumettre", "s.abonner", "enviar(?: .{1,20})?", "publicar(?: .{1,20})?", "suscribir(?:se|me)?",
]);
export const SAID_SEND = any([
  "send\\w*", "sent", "repl(?:y|ies|ying)", "respond", "answer (?:him|her|them|the|this|that|it|\\w+'s)", "post(?:ing)?", "publish\\w*", "share", "tweet", "message", "text", "e-?mail", "mail", "tell", "invite", "submit", "comment", "subscribe", "apply", "sign up", "register",
  "envoie\\w*", "envoy\\w+", "réponds?", "publie\\w*", "écris à", "dis à", "partage\\w*", "envía\\w*", "enviar\\w*", "manda\\w*", "responde\\w*", "publica\\w*", "dile", "escribe a",
]);

export const ALLOW = whole(["confirm", "confirmer", "confirmar", 
  "allow(?: .{1,60})?", "always allow", "grant(?: .{1,40})?", "open anyway", "approve", "trust(?: .{1,40})?", "autoriser(?: .{1,60})?", "toujours autoriser", "ouvrir quand même", "approuver", "se fier.*", "permitir(?: .{1,60})?", "permitir siempre", "abrir (?:igualmente|de todos modos)", "confiar.*",
]);
// In a system pop-up these say yes too.
export const YES = whole(["ok", "yes", "open", "continue", "install.*", "accept", "agree", "enable.*", "turn on.*", "unlock", "keep", "download", "replace", "oui", "ouvrir", "continuer", "installer", "accepter", "activer.*", "télécharger", "sí", "abrir", "continuar", "instalar", "aceptar", "activar.*", "descargar"]);
export const SAID_ALLOW = any([
  "allow\\w*", "accept\\w*", "approv\\w+", "permissions?", "permit\\w*", "grant\\w*", "give (?:it |him |her |them |this |that |\\w+ )?access", "let (?:it|him|her|them|this|that|\\w+)", "say (?:yes|ok|okay)", "(?:press|click|hit|tap) (?:yes|ok|okay|allow|open|continue|install)", "trust", "anyway", "unlock",
  "autoris\\w+", "accepte\\w*", "approuve\\w*", "permet\\w*", "quand même", "permit\\w+", "permite\\w*", "acepta\\w*", "autoriza\\w*", "de todos modos",
]);
export const SAID_OPEN = any(["open\\w*", "launch\\w*", "start", "run", "install\\w*", "download\\w*", "ouvre\\w*", "lance\\w*", "installe\\w*", "télécharge\\w*", "abre\\w*", "instala\\w*", "descarga\\w*"]);
// macOS asking about an app from the internet (Gatekeeper), rather than about access.
export const ABOUT_APP = /downloaded from|from the internet|can.?t be opened|cannot be opened|not opened|not verified|could not verify|malware|unidentified developer|are you sure you want to open|téléchargé|développeur|ne peut pas être ouvert|descargad|desarrollador|no se puede abrir/i;

// Pages of System Settings that guard the Mac, by window title.
export const SECURITY_PAGE = /privacy|security|full disk|screen (?:&|and) (?:system )?audio|screen recording|input monitoring|automation|files (?:&|and) folders|developer tools|app management|filevault|firewall|lockdown|touch id|password|passkey|users? (?:&|and) groups|login items|sharing|remote|profiles?|device management|vpn|lock screen|camera|microphone|location|accessibility|confidentialité|sécurité|accessibilité|privacidad|seguridad|accesibilidad|contraseñ/i;
export const SAID_SECURITY = any([
  "privacy", "security", "permissions?", "access(?:ibility)?", "allow\\w*", "gatekeeper", "firewall", "filevault", "lockdown", "touch id", "passwords?", "lock(?: screen)?", "log ?in", "login items?", "sharing", "share", "camera", "microphone", "mic", "location", "screen recording", "recording", "full disk", "vpn", "profiles?", "users?", "trust", "anyway", "remote", "zoom", "voiceover",
  "confidentialité", "sécurité", "autoris\\w+", "accès", "mot de passe", "partage", "privacidad", "seguridad", "permisos?", "acceso", "contraseña",
]);

// The pages that say what apps may do: only the person switches those.
export const PRIVACY_PAGE = /privacy|full disk|screen (?:&|and) (?:system )?audio|screen recording|input monitoring|automation|files (?:&|and) folders|developer tools|app management|override|camera|microphone|location|accessibility|confidentialité|accessibilité|privacidad|accesibilidad/i;
export const SAFE_IN_SETTINGS = /^(?:back|forward|search|close|done|précédent|suivant|rechercher|atrás|adelante|buscar)$/i;
export const RUN = whole(["run(?: .{1,40})?", "accept(?: .{1,40})?", "yes.*", "proceed", "keep(?: all)?", "apply(?: .{1,20})?"]);
// "Connect" to a Wi-Fi network or a call is not giving an app access.
export const NOT_ACCESS = /^connect(?: to (?:server|network|wi-?fi).*|ed.*|ion.*)?$/i;

const NOT = "(?:don.?t|do not|never|without|not|ne|sans|no|sin|nunca|jamais)";
/** The user's words ask for it, and do not say not to: "write the email but don't send it". */
export function asked(said, re) {
  const all = (said ?? []).filter((s) => typeof s === "string");
  if (!all.some((s) => re.test(s))) return false;
  const no = new RegExp(`(?<!\\p{L})${NOT}\\s+(?:\\S+\\s+){0,2}?${re.source}`, "iu");
  return !no.test(all.at(-1)) && !(all.some((s) => no.test(s)) && !re.test(all.at(-1)));
}
