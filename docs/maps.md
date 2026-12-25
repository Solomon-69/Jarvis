# Maps: where things are, known before the first look

A task goes faster when the first step already knows the control it needs. `src/maps/` keeps short maps and hands a task only the few
lines that fit its words.

| What | Where | How it is made |
|---|---|---|
| Apps of this Mac: menu commands with their keys, the controls round the work, version and date | `<state>/maps/apps/<bundle id>.json`, first ones in `src/maps/apps.json` | `sweep.js`: in quiet rounds (mains power, nobody at the Mac for 5 minutes, no task), after a job in an app whose map is missing or of another version, or at once with `POST /maps/learn` |
| Popular web sites: search address, search box, main links, sort values, the button that refuses cookies, ready links | `src/maps/sites.json` | `tools/maps/sites.swift` reads public pages with no window, no cookies kept and nothing pressed; `build-sites.mjs` keeps the fixed parts |
| Ways that worked | `<state>/maps/routes.json` | `routes.js` keeps the steps of a job that ended well, without anything typed or named, and offers them for a request like it |

## What is never kept

Only names of commands, controls and places. No text of documents, messages, files, history, bookmarks, accounts or addresses with a
search in them (`cleanMenus`, `cleanControls`, `plainStep`). Password apps, terminals and tools that control the Mac are never looked at
(`leftOut`). Camera apps and browsers are learned only while the person has them open (`onlyOpen`). Learning opens an app out of sight,
reads and closes it; it never presses anything.

## When a map is wrong

A map only suggests. Each step still finds its control by name and kind on the screen, so an old map costs one failed step and presses
nothing else. The app is then read again (`after.js`), and a new version of an app is learned anew.

## Making them again

```bash
swiftc -O tools/maps/sites.swift -o /tmp/sites && /tmp/sites jobs.json out.jsonl 3
node tools/maps/build-sites.mjs out.jsonl search.json bangs.json
node tools/maps/build-apps.mjs
```

`touch <state>/maps/off` turns the maps off, to time the same tasks without them.
