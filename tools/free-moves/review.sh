#!/bin/sh
# Run under vez.sh -calc. Make the half speed copy by repeating samples, never by interpolation.
set -eu
for name in "$@"; do
  src="out/pr/$name.mp4"
  ffprobe -v error -select_streams v:0 -show_entries stream=r_frame_rate,duration,nb_frames,width,height -of compact "$src"
  ffmpeg -v error -y -threads 2 -i "$src" -filter_threads 1 -vf 'setpts=2*PTS,fps=60' -threads 2 -preset veryfast -crf 18 -pix_fmt yuv420p -movflags +faststart "out/pr/$name-half.mp4"
  ffprobe -v error -select_streams v:0 -show_entries stream=r_frame_rate,duration,nb_frames,width,height -of compact "out/pr/$name-half.mp4"
  # One sheet per 4 seconds, chronological, with room for both simultaneous views.
  ffmpeg -v error -y -threads 2 -i "$src" -filter_threads 1 -vf 'select=not(mod(n\,12)),scale=-2:112,tile=2x10' -fps_mode passthrough -threads 1 "out/$name-%02d.png"
done
