#!/bin/sh
# After pair.sh, under vez.sh -calc. Two renderers with one encoder each.
set -eu
if [ "${1:-}" != join ]; then
  node tools/free-moves/aim-film.ts sheet
  printf '%s\n' 0 1 2 3 | xargs -n 1 -P 2 node tools/free-moves/aim-film.ts
fi
for i in 0 1 2 3; do
  printf "file 'pr/aim-%s.mp4'\n" "$i"
  mv "out/pr/aim-$i.png" "out/aim-$i.png"
done >out/aim-list.txt
ffmpeg -v error -y -f concat -i out/aim-list.txt -c copy -movflags +faststart out/pr/aim.mp4
for i in 0 1 2 3; do mv "out/pr/aim-$i.mp4" "out/aim-$i.mp4"; done
ffprobe -v error -select_streams v:0 -show_entries stream=r_frame_rate,duration,nb_frames,width,height -of compact out/pr/aim.mp4
