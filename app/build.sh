#!/bin/zsh
# Build "Jarvis.app": compile the Swift app, embed the JS service, the Mac helper and a Node runtime, sign.
#
#   app/build.sh [--no-node] [--no-native] [--identity "<codesign identity>" | --adhoc] [--worktree-service] [--install] [--open]
#
# Output: app/build/Jarvis.app. The service is the committed HEAD of bin, src, skills, docs/product and package.json plus the
# installed node_modules (--worktree-service: the working tree). Node comes from $NODE or `command -v node`. With no
# identity flag the first "Developer ID Application" identity is used, else ad-hoc.
# The two Metal shaders need full Xcode. Without it compiled copies are taken from $METALLIBS (app/Shaders/compiled/), which hold the
# same MIT source as app/Shaders and Sources/VoiceGlowKit; colours are passed in, not compiled in. .tools/node, when
# present, is the self-contained Node.js that ships in the app (Homebrew's needs its own libraries).
# --install quits a running copy, replaces /Applications/Jarvis.app with the build and, with --open, launches it
# in the background.
set -euo pipefail

APP_DIR=${0:A:h}
ROOT=${APP_DIR:h}
NAME="Jarvis"
OUT="$APP_DIR/build/$NAME.app"
EMBED_NODE=1
EMBED_NATIVE=1
IDENTITY=""
OPEN=0
WORKTREE_SERVICE=0
INSTALL=0
while (( $# )); do
  case "$1" in
    --no-node) EMBED_NODE=0 ;;
    --no-native) EMBED_NATIVE=0 ;;
    --identity) IDENTITY="$2"; shift ;;
    --adhoc) IDENTITY="-" ;;
    --open) OPEN=1 ;;
    --worktree-service) WORKTREE_SERVICE=1 ;;
    --install) INSTALL=1 ;;
    *) print -u2 "unknown option $1"; exit 2 ;;
  esac
  shift
done

# An installed app without its helper cannot click, type or see: it opens, then fails at the first task.
if (( INSTALL && ! EMBED_NATIVE )); then print -u2 -- "--install needs the helper: leave out --no-native"; exit 2; fi

# 1. Compile. The compiler also lists every localizable string (String(localized:), SwiftUI literals) for the
#    l10n check in step 3.
LOC_KEYS="$APP_DIR/build/localized-strings"
rm -rf "$LOC_KEYS"; mkdir -p "$LOC_KEYS"
BUILD=(swift build -c release --package-path "$APP_DIR"
  -Xswiftc -emit-localized-strings -Xswiftc -emit-localized-strings-path -Xswiftc "$LOC_KEYS")
if command -v cpu-build-gate >/dev/null; then cpu-build-gate run -- "${BUILD[@]}"; else "${BUILD[@]}"; fi
BIN="$(swift build -c release --package-path "$APP_DIR" --show-bin-path)/OpenSkydive"

# 2. Bundle layout.
read -r VERSION BUILD_NO <<< "$("$ROOT/tools/version.sh")" # 1.1, then how many changes
rm -rf "$OUT"
mkdir -p "$OUT/Contents/MacOS" "$OUT/Contents/Resources/service"
cp "$BIN" "$OUT/Contents/MacOS/$NAME"
sed -e "s/__VERSION__/$VERSION/" -e "s/__BUILD__/$BUILD_NO/" "$APP_DIR/Support/Info.plist" > "$OUT/Contents/Info.plist"
# The voice glow's layer shader (vendored VoiceGlowKit) and the onboarding backdrop's glow; without them the app draws
# plainer ones. swift build does not compile .metal files.
METALLIBS=${METALLIBS:-$APP_DIR/Shaders/compiled}
shader() { # <name> <source>
  if xcrun --find metal >/dev/null 2>&1 && xcrun metal -std=metal3.1 -mmacosx-version-min=14.0 -O3 -o "$OUT/Contents/Resources/$1.metallib" "$2" 2>/dev/null; then return 0; fi
  if [[ -f "$METALLIBS/$1.metallib" ]]; then cp "$METALLIBS/$1.metallib" "$OUT/Contents/Resources/"; else print -u2 "note: no Metal compiler and no $1.metallib"; fi
}
shader VoiceGlowKit "$APP_DIR/Sources/VoiceGlowKit/VoiceGlowShaders.metal"
shader OnboardingASCII "$APP_DIR/Shaders/OnboardingASCII.metal"

# 3. Interface strings (en, zh-Hans, zh-Hant): app/Resources/<lang>.lproj. l10n.js warns about strings the
#    code uses that a table lacks; it does not stop the build.
cp -R "$APP_DIR"/Resources/*.lproj "$OUT/Contents/Resources/"
# Model makers' marks for the voice model cards (NOTICE.md: trademarks of their owners).
cp -R "$APP_DIR/Resources/Brands" "$OUT/Contents/Resources/"
node "$APP_DIR/l10n.js" "$LOC_KEYS" || print -u2 "note: the l10n check found a broken table (see above)"
#    What's New: the update feed and its screenshots (app/WhatsNew, shots from app/whats-new-shots.js).
[[ -f "$APP_DIR/WhatsNew/whats-new.json" ]] && rsync -a --delete "$APP_DIR/WhatsNew/" "$OUT/Contents/Resources/WhatsNew/"

#    Icon, tiles, menu bar and companion images, drawn by the app itself (BrandMark.swift).
BRAND="$APP_DIR/build/brand"
rm -rf "$BRAND"
"$OUT/Contents/MacOS/$NAME" --render-brand "$BRAND"
# The Finder and Dock icon is the orb's flowing colours and the arrow on Apple's own tile (app/Brand/AppIcon.png, 1024 px).
for px in 16 32 128 256 512; do
  sips -z $px $px "$APP_DIR/Brand/AppIcon.png" --out "$BRAND/AppIcon.iconset/icon_${px}x${px}.png" >/dev/null
  sips -z $((px * 2)) $((px * 2)) "$APP_DIR/Brand/AppIcon.png" --out "$BRAND/AppIcon.iconset/icon_${px}x${px}@2x.png" >/dev/null
done
iconutil -c icns "$BRAND/AppIcon.iconset" -o "$OUT/Contents/Resources/AppIcon.icns"
cp "$BRAND"/*.png "$OUT/Contents/Resources/"
cp "$ROOT/LICENSE" "$ROOT/NOTICE.md" "$OUT/Contents/Resources/"

# 4. Service and runtime.
#    The service is the committed HEAD (bin, src, skills, docs/product, package.json), so uncommitted work in a shared
#    checkout never ships; --worktree-service takes the working tree instead.
SERVICE_SRC="$ROOT"
if (( ! WORKTREE_SERVICE )); then
  SERVICE_SRC="$APP_DIR/build/service-head"
  rm -rf "$SERVICE_SRC"; mkdir -p "$SERVICE_SRC"
  git -C "$ROOT" archive HEAD bin src skills docs/product package.json | tar -x -C "$SERVICE_SRC"
fi
#    Of the libraries only what runs goes along: no type files, source maps, readmes or second copies in another module format.
rsync -a --delete --exclude test --exclude bench --exclude '*.d.ts' --exclude '*.d.cts' --exclude '*.d.mts' --exclude '*.map' --exclude 'README*' --exclude 'CHANGELOG*' \
  --exclude '/node_modules/zod/src' --exclude '/node_modules/zod/**/*.cjs' --exclude '/node_modules/@modelcontextprotocol/sdk/dist/cjs' --exclude '/node_modules/.package-lock.json' "$SERVICE_SRC/bin" "$SERVICE_SRC/src" "$SERVICE_SRC/skills" "$SERVICE_SRC/package.json" \
  "$ROOT/node_modules" "$OUT/Contents/Resources/service/"
sed -i '' "s/\"version\": *\"[^\"]*\"/\"version\": \"$VERSION\"/" "$OUT/Contents/Resources/service/package.json" # the service says the same number
# Jarvis's answers about itself (src/agent/product-docs.js reads service/docs/product).
mkdir -p "$OUT/Contents/Resources/service/docs"
cp -R "$SERVICE_SRC/docs/product" "$OUT/Contents/Resources/service/docs/"
if (( EMBED_NODE )); then
  NODE_BIN=${NODE:-$([[ -x "$ROOT/.tools/node" ]] && print "$ROOT/.tools/node" || command -v node)}
  mkdir -p "$OUT/Contents/Resources/runtime"
  cp "${NODE_BIN:A}" "$OUT/Contents/Resources/runtime/node"
  chmod u+w "$OUT/Contents/Resources/runtime/node"
  # Homebrew's node is a small program that needs a library beside it: it starts on no other Mac (27 Dec 2026).
  if otool -L "$OUT/Contents/Resources/runtime/node" | tail -n +2 | awk '{print $1}' | grep -vqE '^(/usr/lib/|/System/)'; then
    print -u2 "missing: a Node that stands alone. ${NODE_BIN:A} needs other files; put the one from nodejs.org at $ROOT/.tools/node"; exit 1
  fi
  strip -x "$OUT/Contents/Resources/runtime/node" 2>/dev/null || true # names of its insides, 31 MB nobody reads; signed below
fi

# 5. Sign inside-out. Hardened runtime needs JIT entitlements for Node.
if [[ -z "$IDENTITY" ]]; then
  IDENTITY=$(security find-identity -v -p codesigning | sed -n 's/.*"\(Developer ID Application[^"]*\)".*/\1/p' | head -1)
  [[ -z "$IDENTITY" ]] && IDENTITY="-"
fi
# Developer ID signatures carry a secure timestamp (notarization requires it); ad-hoc ones cannot.
STAMP=--timestamp
[[ "$IDENTITY" == "-" ]] && STAMP=--timestamp=none
SIGN=(codesign --force "$STAMP" --options runtime --sign "$IDENTITY")
# The helper signs itself (its own entitlements) with the same identity, so its TCC grants match
# the copy native/build.sh installs; it is nested before the outer app is signed.
if (( EMBED_NATIVE )) && [[ -x "$ROOT/native/build.sh" ]]; then
  "$ROOT/native/build.sh" --identity "$IDENTITY"
  mkdir -p "$OUT/Contents/Helpers"
  ditto "$ROOT/native/build/JarvisHelper.app" "$OUT/Contents/Helpers/JarvisHelper.app"
elif (( EMBED_NATIVE )); then
  print -u2 "note: native/build.sh not found; JarvisHelper.app is not bundled"
fi
# The speech model's program for Apple's chips (ear/): plain Swift with FluidAudio, no entitlements needed.
swift build -c release --package-path "$ROOT/ear"
mkdir -p "$OUT/Contents/Helpers"
cp "$(swift build -c release --package-path "$ROOT/ear" --show-bin-path)/JarvisEar" "$OUT/Contents/Helpers/JarvisEar"
strip -x "$OUT/Contents/Helpers/JarvisEar"
"${SIGN[@]}" "$OUT/Contents/Helpers/JarvisEar"
# The drawing board's program (draw/): its own window and its own mouse in it, no permission needed.
swift build -c release --package-path "$ROOT/draw"
cp "$(swift build -c release --package-path "$ROOT/draw" --show-bin-path)/JarvisDraw" "$OUT/Contents/Helpers/JarvisDraw"
strip -x "$OUT/Contents/Helpers/JarvisDraw"
"${SIGN[@]}" "$OUT/Contents/Helpers/JarvisDraw"
if (( EMBED_NODE )); then
  "${SIGN[@]}" --entitlements "$APP_DIR/Support/node.entitlements" "$OUT/Contents/Resources/runtime/node"
fi
"${SIGN[@]}" --entitlements "$APP_DIR/Support/app.entitlements" "$OUT"
codesign --verify --deep --strict "$OUT"
print "built $OUT ($VERSION build $BUILD_NO, signed by ${IDENTITY})"

# 6. Install into /Applications so Finder, Launchpad and the Dock find it.
if (( INSTALL )); then
  DEST="/Applications/$NAME.app"
  # Never under a task: its helper would go away in the middle of a click. The last look is right before the app is quit.
  busy() { curl -s -m 3 http://127.0.0.1:18950/health 2>/dev/null | grep -q '"active_run":"'; }
  for _ in {1..60}; do busy || break; sleep 1; done
  if busy; then print -u2 "not installed: $NAME is working on a task; build is in $OUT"; exit 3; fi
  osascript -e 'if application id "com.solomon.macpilot" is running then quit app id "com.solomon.macpilot"' 2>/dev/null || true
  for _ in {1..40}; do pgrep -f "^$DEST/Contents/MacOS/" >/dev/null || break; sleep 0.1; done
  pkill -f "^$DEST/Contents/" 2>/dev/null || true
  # The folder itself stays: a new one is another app for the Dock, which then shows two icons (27 Dec 2026).
  rm -rf "${DEST:?}/Contents"
  ditto "$OUT" "$DEST"
  codesign --verify --deep --strict "$DEST"
  [[ -x "$DEST/Contents/Helpers/JarvisHelper.app/Contents/MacOS/JarvisHelper" ]] || { print -u2 "installed without its helper"; exit 1; }
  print "installed $DEST"
  OUT=$DEST
fi

(( OPEN )) && open -g "$OUT"
exit 0
