#!/usr/bin/env bash
# Copy this plugin's skills and SessionStart hook into a checkout of the
# Oxagen plugin for Cursor (https://github.com/macanderson/cursor-plugin).
#
# This repository is the one source of the four skills and of
# hooks/session-start. The Cursor plugin carries copies. Change them here,
# run this script, and open a pull request in cursor-plugin with the result.
#
# Usage:
#   scripts/sync-cursor-plugin.sh <path to cursor-plugin>          copy
#   scripts/sync-cursor-plugin.sh --check <path to cursor-plugin>  compare only
#
# --check changes nothing. It exits 1 when the copies differ from this
# repository, and prints which files differ.
#
# The script copies skills/ and hooks/session-start only. The Cursor plugin's
# manifest, hooks.json and commands are its own.

set -euo pipefail

check=0
if [ "${1:-}" = "--check" ]; then
    check=1
    shift
fi
if [ "$#" -ne 1 ]; then
    echo "usage: $0 [--check] <path to cursor-plugin>" >&2
    exit 2
fi

src="$(cd "$(dirname "$0")/.." && pwd)"
dest="$(cd "$1" && pwd)"
manifest="$dest/.cursor-plugin/plugin.json"

if [ ! -f "$manifest" ] || ! grep -q '"name"[[:space:]]*:[[:space:]]*"oxagen"' "$manifest"; then
    echo "$dest is not a checkout of the Oxagen plugin for Cursor: $manifest is missing or does not name the plugin oxagen." >&2
    exit 2
fi
if [ "$src" = "$dest" ]; then
    echo "The source and the destination are the same folder." >&2
    exit 2
fi

if [ "$check" = "1" ]; then
    status=0
    diff -r "$src/skills" "$dest/skills" || status=1
    cmp "$src/hooks/session-start" "$dest/hooks/session-start" || status=1
    if [ ! -x "$dest/hooks/session-start" ]; then
        echo "$dest/hooks/session-start is not executable." >&2
        status=1
    fi
    if [ "$status" = "0" ]; then
        echo "cursor-plugin's skills and hooks/session-start match this repository."
    else
        echo "cursor-plugin's copies differ. Run $0 $1 to update them." >&2
    fi
    exit "$status"
fi

rm -rf "$dest/skills"
cp -R "$src/skills" "$dest/skills"
mkdir -p "$dest/hooks"
cp "$src/hooks/session-start" "$dest/hooks/session-start"
chmod +x "$dest/hooks/session-start"

commit="$(git -C "$src" rev-parse --short HEAD 2>/dev/null || echo unknown)"
dirty=""
if [ -n "$(git -C "$src" status --porcelain -- skills hooks/session-start 2>/dev/null)" ]; then
    dirty=" with uncommitted changes"
fi
echo "Copied skills/ and hooks/session-start from claude-code-plugin ${commit}${dirty} into $dest."
echo "Name that commit in the cursor-plugin pull request."
