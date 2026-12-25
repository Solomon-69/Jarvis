// Addresses the Mac's own apps answer to: straight to a search or a route, without a click in the app. Capitals are what to fill in.
// Only ones that show something; none that sends, calls, buys or starts anything.
export const APP_LINKS = {
  "com.apple.Maps": [["find a place", "https://maps.apple.com/?q=PLACE"], ["directions", "https://maps.apple.com/?saddr=FROM&daddr=TO&dirflg=w (w walking, d driving, r public transport)"]],
  "com.apple.Dictionary": [["look up", "dict://WORD"]],
  "com.apple.Music": [["search", "music://music.apple.com/search?term=WORDS"]],
  "com.apple.podcasts": [["search", "podcasts://podcasts.apple.com/search?term=WORDS"]],
  "com.apple.AppStore": [["search", "macappstore://apps.apple.com/search?term=WORDS"]],
  "com.spotify.client": [["search", "spotify:search:WORDS"]],
};
const BY_ADDRESS = [[/^https:\/\/maps\.apple\.com\//i, "Maps"], [/^dict:\/\//i, "Dictionary"], [/^musics?:\/\//i, "Music"], [/^podcasts:\/\//i, "Podcasts"], [/^macappstores?:\/\//i, "App Store"], [/^spotify:search:/i, "Spotify"]];
/** The app an address belongs to, when it is not a page for the browser. */
export const appOfAddress = (url) => BY_ADDRESS.find(([re]) => re.test(String(url)))?.[1] ?? null;
export const linksText = (id) => (APP_LINKS[id] ? `ready addresses, given to open: ${APP_LINKS[id].map(([t, u]) => `${t} ${u}`).join("; ")}` : "");
