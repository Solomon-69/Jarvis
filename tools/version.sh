#!/bin/zsh
# This build's number, "1.0.1149 1149": the first two parts of package.json's version, then how many changes the project has had. Work that
# is not committed yet counts as the next change, so the number the app is built with is the number of the commit it ends up in.
root="${0:A:h}/.."
n=$(git -C "$root" rev-list --count HEAD 2>/dev/null || echo 1)
[[ -n "$(git -C "$root" status --porcelain 2>/dev/null | head -1)" ]] && n=$((n + 1))
v=$(sed -n 's/.*"version": *"\([0-9]*\.[0-9]*\).*/\1/p' "$root/package.json" | head -1)
print "$v.$n $n"
