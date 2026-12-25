#!/bin/zsh
# Give the app another name:  app/rename.sh <Name>
#
# Changes the name everywhere it is shown or typed and moves the user's settings folders with it. The hidden identity
# (bundle id com.solomon.macpilot and the signing certificate) stays, so macOS keeps the permissions the user gave.
# Build and install afterwards: app/build.sh --identity local --worktree-service --install
set -euo pipefail
cd "${0:A:h}/.."
NEW=${1:?usage: app/rename.sh <Name>}
OLD=$(sed -n 's/^NAME="\(.*\)"$/\1/p' app/build.sh)
[[ "$NEW" =~ '^[A-Za-z][A-Za-z0-9]*$' ]] || { print -u2 "one word, letters and digits only"; exit 2; }
[[ "$NEW" == "$OLD" ]] && exit 0
{ git ls-files; git ls-files -o --exclude-standard; } | grep -v '^LICENSE$' | while read -r f; do
  [[ -f "$f" ]] && grep -qI -e "$OLD" -e "${OLD:l}" "$f" && sed -i '' "s/$OLD/$NEW/g;s/${OLD:l}/${NEW:l}/g" "$f" || true
done
for d in ~/.config ~/.local/state; do
  [[ -d "$d/${OLD:l}" && ! -e "$d/${NEW:l}" ]] && mv "$d/${OLD:l}" "$d/${NEW:l}" || true
done
print "renamed $OLD to $NEW; remove /Applications/$OLD.app after installing the new one"
