#!/bin/sh
# Render both listeners at 60 Hz, preserving the clock across cuts.
set -eu
mkdir -p out/pr
for start in 0 195 390 585 780 975 1170 1365 1560 1755; do
  printf "file 'talk-%s.mp4'\n" "$start"
done >out/pr/talk.txt
printf '%s\n' 0 195 390 585 780 975 1170 1365 1560 1755 | xargs -P2 -n1 sh -c '
  set -eu
  file="out/pr/talk-$0.mp4"
  if [ "${RESUME:-0}" = 1 ] && [ -f "$file" ] && [ "$(ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of csv=p=0 "$file")" = 195 ]; then exit 0; fi
  echo "Talk from $0"
  node tools/free-moves/watch.ts talk "$0" 195
'
ffmpeg -v error -y -f concat -i out/pr/talk.txt -c copy -movflags +faststart out/pr/talk.mp4
