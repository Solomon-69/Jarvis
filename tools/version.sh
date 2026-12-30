#!/bin/zsh
# This build's numbers, "1.1 1345": the one people see, then how many changes the project has had (hidden, for macOS).
# VERSION is the only place of the visible number. It has two parts, the second at most 9 (1.8, 1.9, 2.0), and goes up by hand
# with each release and each installation, not with each change. Work that is not committed yet counts as the next change.
VERSION=3.2
[[ $VERSION =~ '^[1-9][0-9]?\.[0-9]$' ]] || { print -u2 "VERSION $VERSION: two parts, the second from 0 to 9 (after 1.9 comes 2.0)"; exit 1; }
root="${0:A:h}/.."
n=$(git -C "$root" rev-list --count HEAD 2>/dev/null || echo 1)
[[ -n "$(git -C "$root" status --porcelain 2>/dev/null | head -1)" ]] && n=$((n + 1))
print "$VERSION $n"
