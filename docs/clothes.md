# Clothes

## Acceptance test

The target is zero visible breakthroughs deeper than 0.5 mm for zero frames.
A garment may touch skin at its opening.
A visible hole, a floating edge or a strip of the wrong material still fails the visual check, however small its measured depth.
Measure the current plain T-shirt, trousers and shoes with the same ruler as the new cuts.

Use the first twelve 32-bit words of the SHA-512 digest of the starting commit ID as seeds, in order.
Add the lightest and heaviest builds of each sex at age 30, a woman of 1.45 m and a man of 2 m.
For each person check all 36 outfits while standing, walking, running, crouching to full depth, climbing stairs and raising the arms.
Report the worst depth and duration, the number of triangles and the bytes used by the mesh buffers.
Include the footwear in the counts even when it lives on the body mesh.
The targets are 20,000 triangles up close and 6,000 at normal distance.

## Choosing clothes

A character keeps the cut, dye and optional print together in each slot.
The version stays at 1.
The first piece in each required slot supplies its default.
Leaving out a pattern gives a solid color.
The outer layer slot is reserved for the next set of cuts.
See [the character file](character.md) for the current list of pieces.

```ts
const person = createCharacter({
  person: { seed: 498 },
  clothes: {
    top: { piece: 'turtleneck', color: '#136766', pattern: 'stripes' },
    bottom: { piece: 'shorts', color: '#334260', pattern: 'plaid' },
    socks: { piece: 'knee', color: '#f1dfb6', pattern: 'blocks' },
    shoes: { piece: 'sneakers', color: '#c94d30' },
  },
})
const actor = await people.add(person)
await people.change(actor, actor.person, { shirt: '#214257' })
await people.change(actor, actor.person, clothesOf(person))
```

The three legacy color overrides still work.
Changing a color or a pattern keeps the mesh and the learned poses.
Passing a complete outfit replaces the previous one, including any socks.
Changing a cut sends a new fitting order to the worker.

## Geometry and dye

The reference body fixes the cuts and vertex order.
The wearer's skin, joint positions and normals determine the shape.
The shirt hangs over the waistband.
The front panel shortens in a deep bend and the two trouser legs move with their own thighs.
A moving plane between them leaves room for two hems where the thighs touch.
The collar follows the neck and yields to the chin during a nod.
An inner thigh can extend across the other thigh in the rest pose.
At the shorts opening, soft contact moves those skin points in the displayed copy of the position buffer.
It preserves the triangles below the hem, the source body, its measurements and the live fold buffer.
The skin mesh has no extra attributes.

Socks use the calf triangles and their skin offsets.
A trouser leg hides the upper part of a long sock.
A boot hides a short sock completely.
The closed shoe supplies the last for the new uppers, outsoles and lining.
The tongue, stays and crossed laces follow the surface of the instep and bend with the ball of the foot.
Every layer uses the same skeleton.

The shader computes stripes, plaid and color blocks from the dye and the dimensions of the panel at rest.
The sleeve and trunk meet at a seam with independent coordinates.
A tangent plane per stitch smooths the lengthwise coordinate across triangle edges.
Fine threads fade to their average as the screen footprint grows.
The reduced meshes use the same coordinates as the close ones.
After changing a cut, run `node tools/clothes/levels.ts` to rebuild the collapse maps.
The separate crowd renderer still bakes its own outfits.

## Reproducing the checks

Run the following from the project root with the project queue on shared machines.
The measuring scripts require the same data files as the character renderer.
The studio uses Playwright and the film encoder uses FFmpeg.

```sh
mkdir -p out/pr
bash tools/clothes/baseline.sh
node tools/clothes/measure.ts 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17 out/final
HEAD_TEST=1 node tools/clothes/measure.ts 12,13,14,15 out/head-final
node tools/clothes/report.ts out/final
node tools/clothes/feet.ts
node tools/clothes/foot-edges.ts
node tools/clothes/budget.ts
SO_NA_FOTO=0 node tools/clothes/photos.ts
sh tools/clothes/sheet.sh
SO_NA_FOTO=0 WORST=out/final node tools/clothes/photos.ts
sh tools/clothes/worst.sh
SO_NA_FOTO=0 FILM=1 node tools/clothes/photos.ts
sh tools/clothes/film.sh
```

The ruler samples the exposed vertices and triangle centres after skinning.
It looks for the outer panel along the inner surface normal within 20 mm.
A positive depth means the inner sample lies beyond that panel.
A negative value gives clearance, with -20 as the search limit.
A potential breakthrough must be visible from at least one of eight azimuths at two elevations.
For the two legs of the shorts, disjoint intervals on a common lateral axis prove separation even when a normal on the folded edge points backwards.
The test checks model space, before GPU weight quantization and shading.
It can miss a very small intersection between samples or between camera directions.
The studio pictures and the film cover those gaps in part.

Motion samples are 1/12 s apart.
A standing observation counts as a single sample.
The report counts time over the limit and the longest consecutive run per outfit and action.
The head test adds a turn and twelve increments of flexion.
The film samples motion independently at 60 Hz.

The edge ruler compares each boundary point with a cubic through points 10 and 20 mm along the edge on either side.
It measures the rendered close mesh after vertex reduction.
The sock and shoe limit is 0.75 mm.
The budget includes vertex and index buffers for the three levels, the shared shoe storage and the fold map.
The last column lists the shorts contact copy on the CPU separately.
The budget excludes driver overhead, temporary CPU fitting data, the rest of the body and hair.
