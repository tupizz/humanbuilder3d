#!/bin/sh
# One page per top and bottom pair, in the row order of outfits.csv.
set -eu
for first in 0 9 18 27; do
  ffmpeg -loglevel error -y -start_number "$first" -i out/pr/worst-%02d.png -vf 'tile=3x3:padding=3:color=white' -frames:v 1 -threads 2 "out/pr/worst-$first-sheet.png"
done
