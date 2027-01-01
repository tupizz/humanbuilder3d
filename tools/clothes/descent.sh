#!/bin/sh
# In each row, the old and new front, then the old and new side.
set -eu
before=${1:-out/base}
after=${2:-out/current}
for id in seed7 7 3 14 15; do
  set --
  for height in 30 60 100; do
    for angle in 0 90; do
      for dir in "$before" "$after"; do
        set -- "$@" -threads 1 -i "$dir/$id-$height-$angle.png"
      done
    done
  done
  ffmpeg -loglevel error -y "$@" -filter_complex_threads 1 \
    -filter_complex '[0:v][1:v][2:v][3:v]hstack=4[a];[4:v][5:v][6:v][7:v]hstack=4[b];[8:v][9:v][10:v][11:v]hstack=4[c];[a][b][c]vstack=3' \
    -frames:v 1 -threads 2 "out/pr/descent-$id.png"
done
