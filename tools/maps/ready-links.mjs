// Links that do in one step what a person clicks for: sort orders, filters and pages with a fixed address. Written by hand from the
// sites' own public addresses; {{{s}}} style words are written WORDS.
export const READY = {
  "youtube.com": [["results, videos under 4 minutes", "https://www.youtube.com/results?search_query=WORDS&sp=EgIYAQ%253D%253D"], ["results, over 20 minutes", "https://www.youtube.com/results?search_query=WORDS&sp=EgIYAg%253D%253D"], ["results, this week", "https://www.youtube.com/results?search_query=WORDS&sp=EgIIAw%253D%253D"], ["results, today", "https://www.youtube.com/results?search_query=WORDS&sp=EgIIAg%253D%253D"], ["results, most viewed", "https://www.youtube.com/results?search_query=WORDS&sp=CAM%253D"], ["results, playlists", "https://www.youtube.com/results?search_query=WORDS&sp=EgIQAw%253D%253D"], ["results, channels", "https://www.youtube.com/results?search_query=WORDS&sp=EgIQAg%253D%253D"], ["history", "https://www.youtube.com/feed/history"], ["watch later", "https://www.youtube.com/playlist?list=WL"]],
  "github.com": [["a repository's newest release", "https://github.com/OWNER/REPO/releases/latest"], ["its issues", "https://github.com/OWNER/REPO/issues"], ["repositories by stars", "https://github.com/search?q=WORDS&type=repositories&s=stars&o=desc"], ["trending", "https://github.com/trending"]],
  "google.com": [["pictures", "https://www.google.com/search?q=WORDS&udm=2"], ["news", "https://www.google.com/search?q=WORDS&tbm=nws"], ["past 24 hours", "https://www.google.com/search?q=WORDS&tbs=qdr:d"], ["past week", "https://www.google.com/search?q=WORDS&tbs=qdr:w"], ["shopping", "https://www.google.com/search?q=WORDS&udm=28"]],
  "maps.google.com": [["directions", "https://www.google.com/maps/dir/?api=1&origin=FROM&destination=TO&travelmode=walking (or driving, transit, bicycling)"], ["a place", "https://www.google.com/maps/search/?api=1&query=WORDS"]],
  "news.ycombinator.com": [["newest", "https://news.ycombinator.com/newest"], ["Ask HN", "https://news.ycombinator.com/ask"], ["Show HN", "https://news.ycombinator.com/show"]],
  "reddit.com": [["a community's best of the week", "https://www.reddit.com/r/NAME/top/?t=week"], ["newest results", "https://www.reddit.com/search/?q=WORDS&sort=new"]],
  "bbc.co.uk": [["weather of a place", "https://www.bbc.co.uk/weather (search box \"Enter a town, city or UK postcode\")"], ["weather London", "https://www.bbc.co.uk/weather/2643743"], ["weather Edinburgh", "https://www.bbc.co.uk/weather/2650225"], ["weather Manchester", "https://www.bbc.co.uk/weather/2643123"], ["weather Glasgow", "https://www.bbc.co.uk/weather/2648579"], ["weather Paris", "https://www.bbc.co.uk/weather/2988507"], ["iPlayer", "https://www.bbc.co.uk/iplayer"], ["Sounds", "https://www.bbc.co.uk/sounds"]],
  "vinted.fr": [["cheapest first", "https://www.vinted.fr/catalog?search_text=WORDS&order=price_low_to_high"], ["newest first", "https://www.vinted.fr/catalog?search_text=WORDS&order=newest_first"]],
  "vinted.co.uk": [["cheapest first", "https://www.vinted.co.uk/catalog?search_text=WORDS&order=price_low_to_high"], ["newest first", "https://www.vinted.co.uk/catalog?search_text=WORDS&order=newest_first"]],
  "ebay.co.uk": [["cheapest with postage", "https://www.ebay.co.uk/sch/i.html?_nkw=WORDS&_sop=15"], ["newly listed", "https://www.ebay.co.uk/sch/i.html?_nkw=WORDS&_sop=10"], ["ending soonest", "https://www.ebay.co.uk/sch/i.html?_nkw=WORDS&_sop=1"]],
  "ebay.com": [["cheapest with postage", "https://www.ebay.com/sch/i.html?_nkw=WORDS&_sop=15"], ["newly listed", "https://www.ebay.com/sch/i.html?_nkw=WORDS&_sop=10"]],
  "ebay.fr": [["cheapest with postage", "https://www.ebay.fr/sch/i.html?_nkw=WORDS&_sop=15"]],
  "leboncoin.fr": [["cheapest first", "https://www.leboncoin.fr/recherche?text=WORDS&sort=price&order=asc"], ["newest first", "https://www.leboncoin.fr/recherche?text=WORDS&sort=time&order=desc"]],
  "etsy.com": [["cheapest first", "https://www.etsy.com/search?q=WORDS&order=price_asc"]],
  "arxiv.org": [["newest first", "https://arxiv.org/search/?query=WORDS&searchtype=all&order=-announced_date_first"]],
  "wikipedia.org": [["an article", "https://en.wikipedia.org/wiki/Title_with_underscores"]],
  "en.wikipedia.org": [["an article", "https://en.wikipedia.org/wiki/Title_with_underscores"]],
  "openstreetmap.org": [["directions on foot", "https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&from=FROM&to=TO"]],
  "unsplash.com": [["pictures of something", "https://unsplash.com/s/photos/WORDS"]],
  "docs.google.com": [["new document", "https://docs.new"], ["new spreadsheet", "https://sheets.new"], ["new slides", "https://slides.new"]],
  "calendar.google.com": [["new event", "https://cal.new"]],
  "roblox.com": [["search experiences", "https://www.roblox.com/discover/?Keyword=WORDS"]],
  "instagram.com": [["a profile", "https://www.instagram.com/NAME/"], ["a tag", "https://www.instagram.com/explore/tags/WORD/"]],
  "tiktok.com": [["a profile", "https://www.tiktok.com/@NAME"], ["search videos", "https://www.tiktok.com/search/video?q=WORDS"]],
};
for (const [h, own] of [["amazon.com", "com"], ["amazon.co.uk", "co.uk"], ["amazon.fr", "fr"], ["amazon.de", "de"], ["amazon.es", "es"], ["amazon.it", "it"], ["amazon.ca", "ca"]])
  READY[h] = [["cheapest first", `https://www.amazon.${own}/s?k=WORDS&s=price-asc-rank`], ["dearest first", `https://www.amazon.${own}/s?k=WORDS&s=price-desc-rank`], ["best reviewed first", `https://www.amazon.${own}/s?k=WORDS&s=review-rank`], ["newest first", `https://www.amazon.${own}/s?k=WORDS&s=date-desc-rank`]];

// Search addresses put right by hand, where the list's own is for one country or one part of the site.
export const SEARCH = {
  "ikea.com": "https://www.ikea.com/gb/en/search/?q={{{s}}}",
  "arte.tv": "https://www.arte.tv/fr/search/?q={{{s}}}",
  "deepl.com": "https://www.deepl.com/en/translator#en/fr/{{{s}}}",
  "imdb.com": "https://www.imdb.com/find/?q={{{s}}}",
  "justwatch.com": "https://www.justwatch.com/uk/search?q={{{s}}}",
  "microsoft.com": "https://www.microsoft.com/en-us/search/explore?q={{{s}}}",
  "pixabay.com": "https://pixabay.com/images/search/{{{s}}}/",
  "translate.google.com": "https://translate.google.com/?sl=auto&tl=en&text={{{s}}}&op=translate",
  "yr.no": "https://www.yr.no/en/search?q={{{s}}}",
  "wikipedia.org": "https://en.wikipedia.org/w/index.php?search={{{s}}}",
};
