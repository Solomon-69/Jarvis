// Apps that the tidying up after a task never quits.
const BROWSERS = /^(?:com\.apple\.safari|com\.google\.chrome|org\.mozilla\.firefox|company\.thebrowser\..*|com\.brave\.browser|com\.microsoft\.edgemac)$/i;

/** A browser is only ever hidden. Quit, it loses the open pages, and what a page keeps only while the browser runs: a game's record and five open
 *  pages were gone (30 Dec 2026, 14:04). */
export const keepsOpen = (app) => BROWSERS.test(app?.id ?? "") || /^(?:safari|google chrome|chrome|firefox|arc|brave browser|microsoft edge|opera|vivaldi|orion)$/i.test(app?.name ?? "");
