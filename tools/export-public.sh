#!/bin/sh
# the public proof of concept (the owner, 2026-12-10: "just work on cleaning repo to publish as a poc"): a copy of this
# repo's committed tree, as one fresh history, without what isn't ours to publish:
#   - the light test wallpapers (concepts/desktop/walls/*.jpg): from the owner's dotfiles, their licences unknown.
#     agartha's own five stay (tokens/wallpapers). walls/palettes.json is left empty, so the desktop lists none
#   - .claude/ (a vendored skill for the taste canvases, which are gone)
#   - the internal round log (docs/history.md), replaced with a pointer to the current handover
# this repo's history stays private: it holds every round's notes and those wallpapers.
# usage: tools/export-public.sh <new or empty directory>
set -eu
out=${1:?usage: tools/export-public.sh <new or empty directory>}
if [ -e "$out" ] && [ -n "$(ls -A "$out")" ]; then echo "$out is not empty" >&2; exit 1; fi
cd "$(dirname "$0")/.."
if [ -n "$(git status --porcelain)" ]; then echo "commit first: the export is of HEAD, and the tree has changes" >&2; exit 1; fi
mkdir -p "$out"
git archive HEAD | tar -x -C "$out"
cd "$out"
rm -f concepts/desktop/walls/*.jpg
rm -rf .claude
cat > docs/history.md <<'MARKDOWN'
# history

this proof of concept starts with a single commit. [the handover](../HANDOVER.md) describes the current desktop.
MARKDOWN
cat > concepts/desktop/walls/palettes.json <<'JSON'
{
  "_source": "the public copy carries no test wallpapers (tools/export-public.sh); add some with tools/test-wallpapers.py",
  "palettes": {}
}
JSON
echo "exported HEAD ($(cd "$OLDPWD" && git rev-parse --short HEAD)) to $out"
