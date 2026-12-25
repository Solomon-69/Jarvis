#!/bin/zsh
# Build CielitoHelper.app: compile the Swift helper, assemble the LSUIElement bundle, sign.
#
#   native/build.sh [--identity "<codesign identity>" | --adhoc] [--install] [--open]
#
# Output: native/build/CielitoHelper.app. Uses the first "Developer ID Application" identity
# when none is given. Inside Cielito.app the service spawns Contents/MacOS/CielitoHelper directly
# so it inherits Cielito.app's TCC grants; Developer ID signing also keeps grants on standalone runs.
set -euo pipefail

NATIVE_DIR=${0:A:h}
ROOT=${NATIVE_DIR:h}
OUT="$NATIVE_DIR/build/CielitoHelper.app"
IDENTITY=""
INSTALL=0
OPEN=0

while (( $# )); do
  case "$1" in
    --identity) IDENTITY="$2"; shift ;;
    --adhoc) IDENTITY="-" ;;
    --install) INSTALL=1 ;;
    --open) OPEN=1 ;;
    *) print -u2 "unknown option $1"; exit 2 ;;
  esac
  shift
done

# 1. Compile through cpu-build-gate when available.
BUILD=(swift build -c release --package-path "$NATIVE_DIR")
if command -v cpu-build-gate >/dev/null; then cpu-build-gate run -- "${BUILD[@]}"; else "${BUILD[@]}"; fi
BIN="$(swift build -c release --package-path "$NATIVE_DIR" --show-bin-path)/OSDNative"

# 2. Bundle layout.
VERSION=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$ROOT/package.json" | head -1)
BUILD_NO=$(git -C "$ROOT" rev-list --count HEAD 2>/dev/null || echo 1)
rm -rf "$OUT"
mkdir -p "$OUT/Contents/MacOS" "$OUT/Contents/Resources"
cp "$BIN" "$OUT/Contents/MacOS/CielitoHelper"
sed -e "s/__VERSION__/$VERSION/" -e "s/__BUILD__/$BUILD_NO/" "$NATIVE_DIR/Support/Info.plist" > "$OUT/Contents/Info.plist"

# 3. Developer ID sign with hardened runtime so TCC grants survive rebuilds.
if [[ -z "$IDENTITY" ]]; then
  IDENTITY=$(security find-identity -v -p codesigning | sed -n 's/.*"\(Developer ID Application[^"]*\)".*/\1/p' | head -1)
  [[ -z "$IDENTITY" ]] && IDENTITY="-"
fi
STAMP=--timestamp
KEYCHAIN=()
ASKED=$IDENTITY
# `--identity local`: this Mac's own certificate, in a keychain file of its own that nothing else uses. Every build then has
# the same designated requirement, so macOS keeps the permissions the user gave.
if [[ "$IDENTITY" == local ]]; then
  LOCAL_SIGN=~/.config/macpilot-signing
  security unlock-keychain -p "$(<$LOCAL_SIGN/pass)" "$LOCAL_SIGN/signing.keychain-db"
  IDENTITY=$(<$LOCAL_SIGN/hash) KEYCHAIN=(--keychain "$LOCAL_SIGN/signing.keychain-db") STAMP=--timestamp=none
fi
[[ "$IDENTITY" == "-" ]] && STAMP=--timestamp=none
codesign --force "$STAMP" --options runtime "${KEYCHAIN[@]}" --sign "$IDENTITY" \
  --entitlements "$NATIVE_DIR/Support/helper.entitlements" "$OUT"
codesign --verify --deep --strict "$OUT"
print "built $OUT ($VERSION build $BUILD_NO, signed by ${IDENTITY})"

# 4. Optional install into /Applications.
if (( INSTALL )); then
  DEST=/Applications/CielitoHelper.app
  pkill -x CielitoHelper 2>/dev/null || true
  sleep 0.2
  rm -rf "$DEST"
  ditto "$OUT" "$DEST"
  codesign --verify --deep --strict "$DEST"
  print "installed $DEST"
  OUT=$DEST
fi

# 5. Optional standalone launch via LaunchServices (for running CielitoHelper.app without Cielito.app).
(( OPEN )) && open -g -j -a "$OUT"
exit 0
