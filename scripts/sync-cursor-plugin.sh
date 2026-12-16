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
# manifest, hooks.json and commands are its own. It needs jq or node to read the
# Cursor manifest, and it refuses to overwrite uncommitted changes there or to
# write into a destination that is not a git work tree.
#
# The destination must be a checkout that carries .cursor-plugin/plugin.json
# with name "oxagen". macanderson/cursor-plugin#3 is what adds it; until that
# pull request lands, point this script at that branch.

set -euo pipefail
unset CDPATH

usage() {
    echo "usage: $0 [--check] <path to cursor-plugin>" >&2
}

check=0
target=""
for arg in "$@"; do
    case "$arg" in
        --check) check=1 ;;
        -h | --help)
            usage
            exit 0
            ;;
        -*)
            echo "Unknown option $arg." >&2
            usage
            exit 2
            ;;
        *)
            if [ -n "$target" ]; then
                echo "Name one folder." >&2
                usage
                exit 2
            fi
            target="$arg"
            ;;
    esac
done
if [ -z "$target" ]; then
    usage
    exit 2
fi

src="$(cd -P "$(dirname "$0")/.." && pwd -P)"
if [ ! -d "$target" ]; then
    echo "$target is not a folder." >&2
    exit 2
fi
dest="$(cd -P "$target" && pwd -P)"
manifest="$dest/.cursor-plugin/plugin.json"

if [ "$src" -ef "$dest" ]; then
    echo "The source and the destination are the same folder." >&2
    exit 2
fi
# jq first, then node, the order hooks/session-start uses.
read_name() {
    if command -v jq >/dev/null 2>&1; then
        jq -r 'if (.name | type) == "string" then .name else "" end' "$1" 2>/dev/null
    elif command -v node >/dev/null 2>&1; then
        node -e '
            const fs = require("fs");
            try {
                const manifest = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
                process.stdout.write(typeof manifest.name === "string" ? manifest.name : "");
            } catch {
                process.stdout.write("");
            }
        ' "$1"
    else
        echo "This script needs jq or node to read a manifest." >&2
        exit 2
    fi
}
# `set -e` aborts on a failed assignment, and jq — the preferred reader and the
# first branch — exits 2 on a missing file. So the message below never printed on
# the one path it was written for: a maintainer pointing this script at today's
# cursor-plugin main got a bare exit 2 and no explanation.
if ! name="$(read_name "$manifest")"; then
    name=""
fi
if [ "$name" != "oxagen" ]; then
    echo "$dest is not a checkout of the Oxagen plugin for Cursor: $manifest is missing, or its name is not oxagen." >&2
    echo "The rewrite that adds it is macanderson/cursor-plugin#3, which is open and unmerged. Until it lands, check out that branch and point this script at it." >&2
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
        echo "cursor-plugin's copies differ. Run $0 $target to update them." >&2
    fi
    exit "$status"
fi

if git -C "$dest" rev-parse --is-inside-work-tree >/dev/null 2>&1 &&
    [ -n "$(git -C "$dest" status --porcelain -- skills hooks/session-start)" ]; then
    echo "$dest has uncommitted changes in skills/ or hooks/session-start. Commit or discard them first, so this copy does not overwrite them." >&2
    exit 1
fi

# Build the new copies beside the old ones, then swap them in. The clean-tree
# guard above is what makes the overwrite recoverable, so a destination that is
# not a git work tree is refused rather than copied into with no net.
if ! git -C "$dest" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "$dest is not a git work tree, so an overwrite here could not be undone. Clone cursor-plugin and point this script at the clone." >&2
    exit 2
fi

stage="$(mktemp -d "$dest/.sync-cursor-plugin.XXXXXX")"
# The old skills/ is moved aside before the new one lands, so between the two
# moves the only copy is inside the stage. A plain `rm -rf "$stage"` on EXIT
# then deleted it outright when a SIGINT, ENOSPC or EXDEV landed in that
# window. The trap puts it back first.
restore() {
    if [ ! -e "$dest/skills" ] && [ -e "$stage/skills.old" ]; then
        mv "$stage/skills.old" "$dest/skills" &&
            echo "The copy failed, so the previous skills/ was put back." >&2
    fi
    rm -rf "$stage"
}
trap restore EXIT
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
