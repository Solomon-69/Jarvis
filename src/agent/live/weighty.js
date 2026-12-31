/** Sending, deleting and buying: only once the sentence is complete. */
/** The same for words said without the name while others may be talking: "a text file", "write a message", "in order of date" send and buy nothing. */
const HARMLESS = /\btext(?:s)? ?(?:file|edit|document|page|box|field|note)s?\b|\b(?:in|by|of|right|wrong|same|reverse|date|alphabetical) order\b|\b(?:the|a|this|that|my) book\b|\bpost ?(?:it|office|card)s?\b|\b(?:write|type|called|named|the|short) (?:\w+ )?(?:a )?(?:short |little )?message\b/gi;
export const sends = (text) => WEIGHTY.test(String(text ?? "").replace(HARMLESS, " "));
export const WEIGHTY = /\b(?:delete|remove|erase|trash|bin|empty|discard|send|post|publish|reply|respond|email|e-mail|message|text|call|book|buy|order|pay|purchase|subscribe|unsubscribe|shut ?down|restart|log ?out|sign ?out|sign ?up|register|supprime|envoie|achète|borra|envía|compra|lösch\w*|kauf\w*)\b/i;
