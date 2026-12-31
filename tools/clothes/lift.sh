#!/bin/sh
# Run lift.ts on the two builds first. Pair every frame by its simulation step.
set -eu
dir=out/fix
before=${1:-before}
after=${2:-after}
last=$(find "$dir/$before" -name 'front-*.png' | wc -l)
test "$last" -gt 0
for build in "$before" "$after"; do
  for view in front side; do
    test "$(find "$dir/$build" -name "$view-*.png" | wc -l)" -eq "$last"
    cp "$dir/$build/waist-$view.png" "out/pr/lift-$build-$view.png"
  done
done
set --
filters=
i=0
for view in front side; do
  for build in "$before" "$after"; do
    set -- "$@" -threads 1 -framerate 60 -start_number 1 -i "$dir/$build/$view-%03d.png"
    filters="$filters[$i:v]pad=iw:ih+34:0:34:color=0x272629,drawtext=text='$build / $view':fontsize=18:fontcolor=white:x=(w-tw)/2:y=6[v$i];"
    i=$((i + 1))
  done
done
file=out/pr/lift.mp4
ffmpeg -loglevel error -y "$@" -filter_complex_threads 1 -filter_complex "$filters[v0][v1][v2][v3]hstack=inputs=4" \
  -pix_fmt yuv420p -threads 3 -c:v libx264 -preset fast -crf 16 -movflags +faststart "$file"
test "$(ffprobe -v error -select_streams v -show_entries stream=nb_frames -of csv=p=0 "$file")" -eq "$last"
ffmpeg -loglevel error -y -threads 2 -i "$file" -vf 'scale=480:178,tile=2x10:padding=2:color=white' -fps_mode passthrough -threads 2 "$dir/lift-%02d.png"
