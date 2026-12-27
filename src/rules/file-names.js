// The Mac keeps an accent in a file name as a letter and a mark of its own ("a" + "`"), a person's or an app's words have one letter ("à"). "Lettre à Madame.pdf"
// was saved and called missing (invite, 27 Dec 2026). So names of files are compared through here.
export const oneForm = (name) => String(name ?? "").normalize("NFC");
export const lowName = (name) => oneForm(name).toLowerCase();
export const sameName = (a, b) => lowName(a) === lowName(b);
