#!/bin/sh
# Run under vez.sh -calc. Sections can be resumed individually with node tools/free-moves/film.ts.
set -eu
mkdir -p out/pr
for i in 0 210 420 630; do
  echo "Rendering from tick $i"
  node tools/free-moves/film.ts "at-$i" "$i" 210
done
printf "file 'at-%s.mp4'\n" 0 210 420 630 >out/pr/run.txt
ffmpeg -v error -y -f concat -i out/pr/run.txt -c copy -movflags +faststart out/pr/run.mp4
ffmpeg -v error -y -threads 2 -i out/pr/run.mp4 -filter_threads 1 -vf setpts=2*PTS,fps=60 -r 60 -threads 2 -pix_fmt yuv420p -preset veryfast -crf 18 out/pr/run-half.mp4
