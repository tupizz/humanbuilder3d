#!/bin/sh
# Encode the actual 60 Hz samples. Keep a numbered contact sheet of every frame for inspection.
set -eu
ffmpeg -loglevel error -y -framerate 60 -i out/film/%04d.png -pix_fmt yuv420p -threads 4 -c:v libx264 -preset fast -crf 16 -movflags +faststart out/pr/movement.mp4
ffmpeg -loglevel error -y -threads 2 -i out/pr/movement.mp4 -vf 'scale=384:156,tile=3x6:padding=2:color=white' -fps_mode passthrough -threads 2 out/film/check-%02d.png
