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
For the same person, the new outfit starts in the pose on screen.
The body eases back to standing over 0.35 seconds, just as it does after a weight change.
A drag preview belongs to the figure and cut that requested it.
If the figure changes before the reply arrives, the renderer discards that reply and requests the latest preview for the new figure.

## Geometry and dye

The reference body fixes the cuts and vertex order.
The wearer's skin, joint positions and normals determine the shape.
The shirt hangs over the waistband.
With a turtleneck or shorts, both thighs can support the hem in a deep bend.
Each trouser leg moves with its own thigh.
The inner panels flatten as one ankle swings past the other shin.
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
During a height drag the four extremes of each sole move the entire upper, including the laces.
The exact refit reuses the materials for each slot.
The pose buffer holds the fit before collar, hem and leg adjustments so these changes apply once per frame.

The renderer fits each outfit to the body and pose in the current picture.
A call to `people.step(0.1)` runs six simulation ticks and needs at most one fit per person.
Between fits, the bones carry the cloth.
The renderer can reuse a fit for small changes in pose or for motion that falls within the screen tolerance.
A sideways glance leaves the collar on the neck bones until the next fit.
A nod can trigger a fit of its own when the chin compresses the collar.

With a turtleneck or shorts, the lower thigh and the forward reach of both knees determine how much of the shirt rests on the lap.
Support fades as the torso leans back on the stairs or folds over the knees.
The hem gathers as the legs rise, and the front clears the waist in a direction that points away from the trunk even when the edge curls under.
The elbows release the sides gradually as the arms swing away.
For shorts, the renderer smooths the weights of nearby walking poses as the hems move past each other.
The distance to the nearest learned pose still determines when a new fit is necessary.

The shader computes stripes, plaid and color blocks from the dye and the dimensions of each panel.
For long sleeves the upper arm carries its own print coordinates.
The cut runs across the posed shoulder and returns to the flat pattern as the armpit closes.
The signed distance to this cut occupies the existing panel channel in `grain`.
The shader filters each side of the armhole separately.
For plaid, the mesh stores offsets from the limb axis.
Each pixel computes the angle around that axis, so the checks continue around the side of a leg without a discontinuity inside a triangle.
A tangent plane per stitch smooths the lengthwise coordinate across triangle edges.
Fine threads fade to their average as the screen footprint grows.
The reduced meshes use the same coordinates as the close ones.
Run `node tools/levels/bake.ts` after changing the plain cut to regenerate the signed maps in `levels-1.bin`.
Run `node tools/clothes/levels.ts` after changing the extra cuts.
The workshop loads those maps when it receives a long sleeve, shorts or socks.
The separate crowd renderer still bakes its own outfits.

## Reproducing the checks

Run the following from the project root with the project queue on shared machines.
The measuring scripts require the same data files as the character renderer.
The studio uses Playwright and the film encoder uses FFmpeg.

```sh
mkdir -p out/pr
bash tools/clothes/baseline.sh
node tools/clothes/measure.ts 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17 out/final
HEAD_TEST=1 node tools/clothes/measure.ts 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17 out/head-final
node tools/clothes/running.ts > out/pr/stride.csv
node tools/clothes/cadence.ts 7 both
COMPARE=1 node tools/clothes/thigh.ts 78 both > out/contact.csv 2> out/cadence.csv
node tools/clothes/report.ts out/final
node tools/clothes/feet.ts
node tools/clothes/foot-edges.ts
node tools/clothes/budget.ts
node tools/clothes/armhole.ts > out/pr/armhole.csv
PRESETS=1 node tools/clothes/armhole.ts > out/pr/armhole-poses.csv
REACH=1 node tools/clothes/armhole.ts 7 30 45 55 65 75 80 85 90 95 100 105 115 125 135 145 155 165 172 > out/pr/armhole-reach.csv
SO_NA_FOTO=0 node tools/clothes/shoulder.ts
SO_NA_FOTO=0 FILM=1 node tools/clothes/shoulder.ts
SO_NA_FOTO=0 node tools/clothes/review.ts
SO_NA_FOTO=0 node tools/clothes/photos.ts
sh tools/clothes/sheet.sh
SO_NA_FOTO=0 WORST=out/final node tools/clothes/photos.ts
sh tools/clothes/worst.sh
SO_NA_FOTO=0 FILM=1 node tools/clothes/photos.ts
sh tools/clothes/film.sh
```

The cadence check compares every displayed front and side stitch relative to the pelvis at the same simulation tick.
It uses 60 Hz as its reference and checks 30, 20 and 10 Hz, a single 15-tick pause and a repeating sequence of one, two and three ticks.
The crouch and run end at tick 150.
The box is set down starting at tick 312.
These commands land on shared ticks even if a job finished between pictures.
The contact probe samples exposed thigh skin against the top and bottom at 30 and 20 Hz.
Each row lists seed, outfit, scene, rate and tick, followed by three depths in millimeters.
The first depth checks the lower garment against the upper one and the last two check skin against each garment.
The probe uses the displayed triangles, weights and skin offsets.

The armhole test traces the panel boundary on the close mesh after skinning with the quantized weights.
Each sleeve must have one closed seam.
At every triangle edge the seam must stay within 3 mm of the cubic through the points 10 and 20 mm away along the seam on either side.
The default run measures both arms on the twelve seeded bodies at 7, 45, 90 and 165 degrees.
The studio close-ups use the same lift at 125.5 degrees.
Set `ROOT` to a checkout of the earlier revision and `OUTPUT` to another directory to take the comparison pictures.

The contact ruler samples the exposed vertices and triangle centres after skinning.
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
The running check samples one second at 60 Hz on five heavy bodies.
For each pair of lower-leg triangles it projects the points onto the face normals and the cross products of edge pairs when bounding boxes alone do not establish enough separation.
A positive result gives a lower bound on the gap in millimeters.
The last four columns use the penetration ruler for each shoe and sock under the trousers.

The edge ruler compares each boundary point with a cubic through points 10 and 20 mm along the edge on either side.
It measures the rendered close mesh after vertex reduction.
The sock and shoe limit is 0.75 mm.
The budget includes vertex and index buffers for the three levels, the shared shoe storage and the fold map.
The last column lists the shorts contact copy on the CPU separately.
The budget excludes driver overhead, temporary CPU fitting data, the rest of the body and hair.
