// No mail address is ever guessed: Jarvis may type or send to one only when the person said it, or it was read on this Mac (a window,
// a contact, a page) since the service started. A model asked to write "to me" once made up an address one letter group short and the
// mail went out (2026-12-25), so this is checked here and not left to the words of the prompt.
const MAIL = /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/gu;
const MADE_UP = /@(?:[\w-]+\.)*(?:example\.(?:com|org|net)|[\w-]+\.(?:test|invalid|example))$/i; // kept free for samples by the standards
const MOST = 5000;
const known = new Set();
const mails = (value) => ((typeof value === "string" ? value : JSON.stringify(value ?? "")).match(MAIL) ?? []).map((m) => m.toLowerCase().replace(/\.$/, ""));

/** Addresses in what the person said or a tool showed may be used from now on. */
export function heard(...values) {
  for (const v of values) for (const m of mails(v)) { known.delete(m); known.add(m); }
  while (known.size > MOST) known.delete(known.values().next().value);
}

/** The addresses in a call that nobody said and nothing showed. */
export const guessed = (args) => [...new Set(mails(args))].filter((m) => !known.has(m) && !MADE_UP.test(m));

export const GUESSED = (list) => `not run: ${list.join(", ")} was neither said by the user nor read on this Mac. Never make an address up: look it up first (the account's own one stands in Mail's From field or in System Settings, `
  + "others in Contacts or an earlier message). If it cannot be found, leave the field empty and say so.";
export const forgetAddresses = () => known.clear();
