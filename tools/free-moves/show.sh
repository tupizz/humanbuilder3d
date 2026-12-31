#!/bin/sh
# Run under vez.sh -calc. The two processes each feed one frame at a time to a two-thread encoder.
set -eu
printf '%s\n' point walk wave | xargs -n1 -P2 node tools/free-moves/watch.ts
sh tools/free-moves/review.sh point walk wave
