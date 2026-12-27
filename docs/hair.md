# Hair, brows, lashes and beard

Everything grows from the person record in `src/hair` as strands: a line of points from the root, a width and a column of one small texture.
The texture itself is baked from locks of our own strands. No scan, photo or ready-made asset is used.

## From the record to the picture

1. `spec.ts` draws the kind of hair, cut, colour, density and loss from the seed, sex and age. Skin is never read.
2. `places.ts` finds the places on the head. It is the one file to change when the head is built another way.
3. `scalp.ts` holds the maps of the scalp: hairline, density, length, parting, whorl and combing.
4. `grow.ts` lays the locks: cut, hanging, coiled, tied, braided, locs, shaved and bald. `facial.ts` does brows, lashes and beard.
5. `surface.ts` keeps them out of skin, ears, neck and shoulders with a grid of distances to the skin.
6. `geometry.ts` turns strands into ribbons and measures how deep each point lies in the hair, which gives the shade inside the mass.
7. `src/render/hair.ts` draws them, and `src/hair/skin.ts` darkens the skin at the roots.

## Why ribbons of locks

Three ways were built on the same three heads: ribbons that carry a texture of a lock, ribbons that are each a single hair, and shells (copies of the scalp one over another).

![From behind: ribbons of locks, single hairs with as many triangles, single hairs with eight or nine times as many](hair-methods.png)

Triangles and memory below are of the first comparison, in the page, with brows, lashes and beard.

| | Man, short | Woman, long | Coils, short | What was seen |
| --- | --- | --- | --- | --- |
| Lock ribbons | 39,000, 6.1 MB | 50,000, 5.7 MB | 41,000, 5.9 MB | a body of hair, with a broken outline |
| Single hairs, as many triangles | 39,000, 6.1 MB | 48,000, 5.5 MB | 39,000, 5.7 MB | the scalp shows through; long hair is a veil |
| Single hairs, twelve to a lock | 244,000, 36.6 MB | 384,000, 40.9 MB | 421,000, 61.8 MB | still a veil: each hair is far thinner than a pixel |
| Shells | 45,000, 11.9 MB | 38,000, 10.0 MB | 37,000, 10.1 MB | felt; cannot fall, part or hang |

Drawing took between 0.7 and 2 ms a picture for all of them, no more apart than the same bald head drawn twice (0.8 to 1.5 ms), so time did not decide.
The Mac was shared with other work, and no phone was measured.
The lock ribbons were kept and the other two deleted.

## Drawing without sorting or flicker

- A ribbon turns to the camera and is never drawn thinner than 0.62 of a pixel; what it gains in width it loses in coverage.
- Coverage picks samples of the pixel (alpha to coverage), so nothing is sorted. A fine grain keeps what covers less than one sample of four.
- The material leaves the alpha of the canvas alone. Without that the page behind shines through every partly covered pixel.
- The indices are ordered so that any start of the list is an even choice of the locks. From afar only a part is drawn, wider: about a sixth with the whole person on a phone, and three in a hundred far away in place of a cap.
- The light follows three paths through a hair, plus what has crossed many hairs. `tools/hair-render.ts` holds the same formulas for Node: change both together.

## Movement

Hair follows the head, and what hangs below the chin follows neck and chest.
Hair that swings is not built. Its place is ready: `hair.w` is the share of the length from root to tip, 0 at the skin and 1 at the end, on every vertex.

## Tools

- `node tools/hair-preview.ts --query "s=4&sx=0&hr.length=long" --views head:0,crown:180` draws in Node in a few seconds.
- `node tools/hair-shots.ts twelve` takes a sheet in the page; the sheets are listed in `tools/hair-sets.ts`. Add `--gl` for WebGL2.
- `node tools/hair-shots.ts numbers` measures growth, drawing and flicker: the camera turns 0.5 degrees a frame for 60 frames, and each frame is compared with itself drawn three times finer.
