// Apps that the tidying up after a task never quits.
const BROWSERS = /^(?:com\.apple\.safari|com\.google\.chrome|org\.mozilla\.firefox|company\.thebrowser\..*|com\.brave\.browser|com\.microsoft\.edgemac)$/i;

/** A browser is only ever hidden. Quit, it loses the open pages, and what a page keeps only while the browser runs: a game's record and five open
 *  pages were gone (30 Dec 2026, 14:04). */
export const keepsOpen = (app) => BROWSERS.test(app?.id ?? "") || /^(?:safari|google chrome|chrome|firefox|arc|brave browser|microsoft edge|opera|vivaldi|orion)$/i.test(app?.name ?? "");

// Programs somebody uses to watch, control or record this Mac: closed, nobody can see or click there any more (a helper of that kind was quit by
// the tidying up on 30 Dec 2026, 15:59, and the Mac could not be reached).
const WATCHER_IDS = /^(?:com\.apple\.(?:screensharing|remotedesktop)|com\.teamviewer\..*|com\.philandro\.anydesk|com\.carriez\.rustdesk|com\.realvnc\..*|com\.p5sys\.jump\..*|com\.splashtop\..*|tv\.parsec\..*|com\.obsproject\..*)/i;
const WATCHER_NAMES = /^(?:screen sharing|(?:apple |chrome |microsoft )?remote desktop.*|teamviewer.*|anydesk|rustdesk|(?:real)?vnc.*|jump desktop.*|splashtop.*|parsec|obs(?: studio)?|terminalmacguest)$/i;

// Programs that run a whole other computer: quit, that computer loses its power with everything unsaved in it (the tidying up did that to a
// virtual Mac somebody was working in, 31 Dec 2026, 11:51).
const MACHINE_IDS = /^(?:dev\.terminal-mac\..*|com\.parallels\..*|com\.vmware\..*|com\.utmapp\..*|org\.virtualbox\..*|codes\.rambo\.virtualbuddy|com\.docker\..*|dev\.kdrag0n\.macvirt|com\.apple\.iphonesimulator)$/i;
const MACHINE_NAMES = /^(?:terminal-?mac|parallels.*|vmware.*|utm(?: se)?|(?:oracle (?:vm )?)?virtualbox(?:vm)?|virtualbuddy|viable|tart|docker(?: desktop)?|orbstack|qemu.*|simulator)$/i;
const runsMachine = (app) => MACHINE_IDS.test(app?.id ?? "") || MACHINE_NAMES.test(app?.name ?? "");

/** It is closed only when the person names it, never by "close everything" or by the tidying up. */
export const watchesMac = (app) => WATCHER_IDS.test(app?.id ?? "") || WATCHER_NAMES.test(app?.name ?? "") || runsMachine(app);
/** The AI wants to quit such a program and none of the person's `messages` names it. */
export const unnamedWatcher = (app, messages) => {
  const name = String(app ?? "").trim().toLowerCase();
  return watchesMac({ id: name, name }) && !messages.some((m) => m.role === "user" && typeof m.content === "string" && m.content.toLowerCase().includes(name));
};
