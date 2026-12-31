#!/bin/sh
# Run under vez.sh -calc. Sections can be resumed individually with node tools/free-moves/film.ts.
set -eu
mkdir -p out/pr
for i in 0 210 420 630; do
  file="out/pr/at-$i.mp4"
  if [ "${RESUME:-0}" = 1 ] && [ -f "$file" ] && [ "$(ffprobe -v error -select_streams v:0 -show_entries stream=width,nb_frames -of csv=p=0 "$file")" = 1388,210 ]; then continue; fi
  echo "Rendering from tick $i"
  node tools/free-moves/film.ts "at-$i" "$i" 210
done
printf "file 'at-%s.mp4'\n" 0 210 420 630 >out/pr/run.txt
ffmpeg -v error -y -f concat -i out/pr/run.txt -c copy -movflags +faststart out/pr/run.mp4
