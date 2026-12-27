// The Mac keeps an accent in a file name as a letter and a mark of its own ("a" + "`"), a person's or an app's words have one letter ("à"). "Lettre à Madame.pdf"
// was saved and called missing (invite, 27 Dec 2026). So names of files are compared through here.
export const oneForm = (name) => String(name ?? "").normalize("NFC");
export const lowName = (name) => oneForm(name).toLowerCase();
export const sameName = (a, b) => lowName(a) === lowName(b);

/** Heard names come in small letters, and a new paper's name begins with a capital ("electricity.pdf", meter, 27 Dec 2026). "iPhone guide", "2027 plan", a file for a program ("index.html") stay. */
const PAPER = /\.(?:pdf|txt|rtfd?|docx?|pages|numbers|key|xlsx?|pptx?|png|jpe?g|heic)$/i;
export const titled = (name) => { const s = String(name ?? ""); return (PAPER.test(s) || !/\.\w{1,5}$/.test(s)) && /^\p{Ll}(?:\p{Ll}|[\s.]|$)/u.test(s) && !/[_/]/.test(s) ? s[0].toUpperCase() + s.slice(1) : s; };
