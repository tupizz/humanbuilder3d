#!/bin/sh
# sh tools/library/try/setup.sh <empty folder outside the repository> : packs the library and installs it, as a stranger would, in one empty project of each kind.
# Then: REPO=$PWD node <folder>/drive/drive.mjs    opens every project in a browser and writes pictures and what it found to <folder>/shots
set -eu
here=$(cd "$(dirname "$0")" && pwd); repo=$(cd "$here/../../.." && pwd); to=${1:?name an empty folder outside the repository}
mkdir -p "$to/pack" "$to/shots"; to=$(cd "$to" && pwd)
case "$to/" in "$repo"/*) echo 'The folder must lie outside the repository, or its node_modules would help.' >&2; exit 1;; esac
cp -R "$here"/. "$to"; rm "$to/setup.sh"
cd "$repo" && npm run library && (cd dist-lib && npm pack --pack-destination "$to/pack")
# each project by itself, all at the same time; a failure of any of them ends in an error
one() { cd "$to/$1" && npm install --no-audit --no-fund && case $1 in
  vite|r3f) npx tsc && npx vite build;;
  next) npx next build;;
  range) npm install --no-save --legacy-peer-deps "$to"/pack/humanbuilder3d-*.tgz;; # its versions of three.js are not all in the range the package allows
  esac; }
jobs=
for p in vite html r3f next range; do (one $p) > "$to/shots/$p.log" 2>&1 & jobs="$jobs $p:$!"; done
(cd "$repo" && npx vite build --outDir "$to/page" --emptyOutDir) > "$to/shots/page.log" 2>&1 & jobs="$jobs page:$!"
bad=0; for j in $jobs; do wait "${j#*:}" && echo "${j%%:*} is ready" || { bad=1; echo "${j%%:*} failed: see $to/shots/${j%%:*}.log" >&2; }; done
exit $bad
