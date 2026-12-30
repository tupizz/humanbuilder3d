#!/bin/sh
# sh tools/library/try/setup.sh <empty folder outside the repository> : packs the library and installs it, as a stranger would, in every project of examples/ and in some more of this folder.
# Then: REPO=$PWD node <folder>/drive/drive.mjs    opens every project in a browser and writes pictures and what it found to <folder>/shots
# STREET=<folder> with the street.bin of docs/crowd.md also opens the pages about a crowd, which are left out without it.
set -eu
here=$(cd "$(dirname "$0")" && pwd); repo=$(cd "$here/../../.." && pwd); to=${1:?name an empty folder outside the repository}
[ -z "${STREET:-}" ] || STREET=$(cd "$STREET" && pwd)
export STREET="${STREET:-}"
mkdir -p "$to/pack" "$to/shots" "$to/examples"; to=$(cd "$to" && pwd)
case "$to/" in "$repo"/*) echo 'The folder must lie outside the repository, or its node_modules would help.' >&2; exit 1;; esac
cp -R "$here"/. "$to"; rm "$to/setup.sh"
cd "$repo" && git ls-files --cached --others --exclude-standard examples | while read -r f; do mkdir -p "$to/$(dirname "$f")"; cp "$f" "$to/$f"; done
npm run library && (cd dist-lib && npm pack --pack-destination "$to/pack") && mv "$to"/pack/humanbuilder3d-*.tgz "$to/pack/humanbuilder3d.tgz"
# the examples ask for the released package; here they get the one just made, and nothing else in them changes
for f in "$to"/examples/*/package.json; do sed -i.bak "s#https://github.com/tupizz/humanbuilder3d/releases/latest/download/humanbuilder3d.tgz#file:$to/pack/humanbuilder3d.tgz#" "$f"; rm "$f.bak"; done
node "$here/pages.ts" "$to/snippets"
# each project by itself, all at the same time; a failure of any of them ends in an error
one() { cd "$to/$1" && npm install --no-audit --no-fund --prefer-offline && case $1 in
  examples/html) ;;
  range) npm install --no-save --legacy-peer-deps "$to/pack/humanbuilder3d.tgz";; # its versions of three.js are not all in the range the package allows
  snippets) mkdir -p public && cp -R node_modules/humanbuilder3d/dist/data node_modules/humanbuilder3d/dist/worker.js public && if [ -n "$STREET" ]; then cp "$STREET/street.bin" public; fi && npx tsc && npx vite build;; # what docs/serving-files.md tells people to copy
  cdn) ;;
  *) npm run build;;
  esac; }
jobs=
for p in vite cdn range snippets examples/vite examples/own-lights examples/react-three-fiber examples/next examples/html; do (one $p) > "$to/shots/$(basename $p)-$(dirname $p | tr -dc a-z).log" 2>&1 & jobs="$jobs $p:$!"; done
(cd "$repo" && npx vite build --outDir "$to/page" --emptyOutDir) > "$to/shots/page.log" 2>&1 & jobs="$jobs page:$!"
bad=0; for j in $jobs; do wait "${j#*:}" && echo "${j%%:*} is ready" || { bad=1; echo "${j%%:*} failed: see its .log in $to/shots" >&2; }; done
exit $bad
