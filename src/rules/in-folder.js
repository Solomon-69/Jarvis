// What lies in a folder, files and folders counted apart: "94 items" was told as 94 files, and 7 of them were folders (1 January 2027).
import { statSync } from "node:fs";
import { join } from "node:path";

/** Folders inside that macOS shows as one thing: an app, a Pages document. */
const PACKAGE = /\.(?:app|pages|numbers|key|rtfd|bundle|plugin|framework|photoslibrary|musiclibrary|tvlibrary|band|logicx|fcpbundle|imovielibrary|xcodeproj|xcworkspace|playground|pkg|scptd|workflow|download)$/i;
export const isFolder = (path) => { try { return !PACKAGE.test(path) && (statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false); } catch { return false; } }; // may not be looked at
const say = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "87 files and 7 folders", or only "87 files". */
export function inFolder(dir, names) {
  const folders = names.filter((n) => isFolder(join(dir, n))).length, files = say(names.length - folders, "file");
  return folders ? `${files} and ${say(folders, "folder")}` : files;
}
