#!/bin/sh
# Under vez.sh -calc, from the project root. Both sides use the same sensor.
set -eu
ref=out/point-reference
mkdir -p "$ref/out/pr" out/pr
git archive d92eed7730 src tools package.json | tar -xf - -C "$ref"
ln -snf ../../node_modules "$ref/node_modules"
cp tools/free-moves/sight.ts "$ref/tools/free-moves/"
(cd "$ref" && node tools/free-moves/sight.ts before)
cp "$ref"/out/before*.json out/
cp "$ref"/out/pr/before.json out/pr/
node tools/free-moves/sight.ts after
