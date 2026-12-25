#!/bin/zsh
# Signs a finished Jarvis.app anew, with this Mac's "Developer ID Application" certificate: sign-app.sh <Jarvis.app> [identity]
# From the inside out, each part with the rights it already has. Nothing in the app changes but its signature; macOS then asks for its
# permissions once more, because it knows an app by who signed it. Quit Jarvis first.
set -euo pipefail
app="${1:?the app}"; id="${2:-}"
[[ -d "$app/Contents" ]] || { echo "not an app: $app"; exit 1; }
[[ -n "$id" ]] || id=$(security find-identity -v -p codesigning | sed -n 's/.*"\(Developer ID Application[^"]*\)".*/\1/p' | head -1)
[[ -n "$id" ]] || { echo "This Mac has no Developer ID certificate with its key. The app keeps the signature it has."; exit 2; }
stamp=--timestamp; [[ "$id" == "-" ]] && stamp=--timestamp=none
for part in "Contents/Helpers/JarvisHelper.app" "Contents/Resources/runtime/node" ""; do
  codesign --force $stamp --options runtime --preserve-metadata=entitlements,identifier --sign "$id" "$app${part:+/$part}"
done
codesign --verify --deep --strict "$app"
codesign -dv "$app" 2>&1 | grep -E "^(Identifier|TeamIdentifier|Signature)"
