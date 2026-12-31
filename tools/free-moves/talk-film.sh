#!/bin/sh
# Render both listeners at 60 Hz, preserving the clock across cuts.
set -eu
mkdir -p out/pr
export view=${1:-talk}
case "$view" in talk) export width=1020 ;; close) export width=1948 ;; *) exit 2 ;; esac
for start in 0 195 390 585 780 975 1170 1365 1560 1755; do
  printf "file '${view}-%s.mp4'\n" "$start"
done >out/pr/$view.txt
printf '%s\n' 0 195 390 585 780 975 1170 1365 1560 1755 | xargs -P2 -n1 sh -c '
  set -eu
  file="out/pr/$view-$0.mp4"
  if [ "${RESUME:-0}" = 1 ] && [ -f "$file" ] && [ "$(ffprobe -v error -select_streams v:0 -show_entries stream=width,nb_frames -of csv=p=0 "$file")" = "$width,195" ]; then exit 0; fi
  echo "$view from $0"
  node tools/free-moves/watch.ts "$view" "$0" 195
'
ffmpeg -v error -y -f concat -i out/pr/$view.txt -c copy -movflags +faststart out/pr/$view.mp4
