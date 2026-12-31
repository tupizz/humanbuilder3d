#!/bin/bash
# Compare the unchanged reference code against the exact same subjects and motion samples.
set -eu
base=e25ddc3a62015b526d39c7ecc79ad385db6ce714
dir=out/reference
mkdir -p "$dir/src" "$dir/results"
git archive "$base" src/clothes | tar -x -C "$dir"
for folder in body person motion; do
  if ! test -e "$dir/src/$folder"; then ln -s "$PWD/src/$folder" "$dir/src/$folder"; fi
done
# Only switch the cut, fit and learned movement code. Keep the same ruler,
# body, random population, camera directions and exposure threshold.
sed -e "s|from './|from '../../tools/clothes/|g" \
  -e "s|from '../levels/|from '../../tools/levels/|g" \
  -e "s|from '../../src/clothes/moves.ts'|from './src/clothes/moves.ts'|" \
  -e "s|from '../../src/clothes/outfit.ts'|from './src/clothes/outfit.ts'|" \
  -e 's/\[0, 9, 18, 27\]/[0]/' -e 's/start + 9/start + 1/' \
  tools/clothes/measure.ts > "$dir/measure.ts"
node "$dir/measure.ts" 0,2,4,6,8,10,12,14,16 "$dir/results" > "$dir/even.log" &
even=$!
node "$dir/measure.ts" 1,3,5,7,9,11,13,15,17 "$dir/results" > "$dir/odd.log"
wait "$even"
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from 'node:fs'
const rows = ['body,pose,frame,layer,depth_mm']
for (let id = 0; id < 18; id++) {
  for (const r of JSON.parse(readFileSync('out/reference/results/' + id + '.json'))) {
    for (const [part, hit] of Object.entries(r.checks)) rows.push([id, r.name, r.frame, part, hit.mm.toFixed(4)].join(','))
  }
}
writeFileSync('out/pr/baseline.csv', rows.join('\n') + '\n')
JS
