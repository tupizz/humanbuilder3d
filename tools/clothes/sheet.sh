#!/bin/sh
# Two rows of studio views. Keep the original pixels in the detail sheet.
set -eu
ffmpeg -loglevel error -y -threads 1 -i out/pr/first.png -threads 1 -i out/pr/trims.png \
  -threads 1 -i out/pr/pairs.png -threads 1 -i out/pr/original.png \
  -filter_complex_threads 1 -filter_complex '[0:v][1:v]hstack[a];[2:v][3:v]hstack[b];[a][b]vstack' \
  -frames:v 1 -threads 2 out/pr/wardrobe.png
