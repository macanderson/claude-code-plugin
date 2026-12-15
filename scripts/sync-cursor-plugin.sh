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
# manifest, hooks.json and commands are its own. It needs node to read the
# Cursor manifest, and it refuses to overwrite uncommitted changes there.

set -euo pipefail
unset CDPATH

check=0
if [ "${1:-}" = "--check" ]; then
    check=1
    shift
fi
if [ "$#" -ne 1 ]; then
    echo "usage: $0 [--check] <path to cursor-plugin>" >&2
    exit 2
fi

src="$(cd -P "$(dirname "$0")/.." && pwd -P)"
if [ ! -d "$1" ]; then
    echo "$1 is not a folder." >&2
    exit 2
fi
dest="$(cd -P "$1" && pwd -P)"
manifest="$dest/.cursor-plugin/plugin.json"

if [ "$src" -ef "$dest" ]; then
    echo "The source and the destination are the same folder." >&2
    exit 2
fi
if ! command -v node >/dev/null 2>&1; then
    echo "This script needs node to read $manifest." >&2
    exit 2
fi
name="$(node -e '
    const fs = require("fs");
    try {
        const manifest = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
        process.stdout.write(typeof manifest.name === "string" ? manifest.name : "");
    } catch {
        process.stdout.write("");
    }
' "$manifest")"
if [ "$name" != "oxagen" ]; then
    echo "$dest is not a checkout of the Oxagen plugin for Cursor: $manifest is missing, or its name is not oxagen." >&2
    exit 2
fi
for part in skills hooks/session-start; do
    if [ ! -e "$src/$part" ]; then
        echo "$src/$part is missing." >&2
        exit 2
    fi
done

if [ "$check" = "1" ]; then
    status=0
    if [ -d "$dest/skills" ]; then
        diff -r "$src/skills" "$dest/skills" || status=1
    else
        echo "$dest/skills is missing." >&2
        status=1
    fi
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

if git -C "$dest" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    if [ -n "$(git -C "$dest" status --porcelain -- skills hooks/session-start)" ]; then
        echo "$dest has uncommitted changes in skills/ or hooks/session-start. Commit or discard them first, so this copy does not overwrite them." >&2
        exit 1
    fi
fi

# Build the new copies beside the old ones, then swap them in, so a failed
# copy leaves the checkout as it was.
stage="$(mktemp -d "$dest/.sync-cursor-plugin.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
cp -R "$src/skills" "$stage/skills"
cp "$src/hooks/session-start" "$stage/session-start"
chmod +x "$stage/session-start"

mkdir -p "$dest/hooks"
if [ -e "$dest/skills" ]; then
    mv "$dest/skills" "$stage/skills.old"
fi
mv "$stage/skills" "$dest/skills"
mv "$stage/session-start" "$dest/hooks/session-start"

commit="$(git -C "$src" rev-parse --short HEAD 2>/dev/null || echo unknown)"
dirty=""
if [ -n "$(git -C "$src" status --porcelain -- skills hooks/session-start 2>/dev/null)" ]; then
    dirty=" with uncommitted changes"
fi
echo "Copied skills/ and hooks/session-start from claude-code-plugin ${commit}${dirty} into $dest."
echo "Name that commit in the cursor-plugin pull request."
