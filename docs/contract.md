# Contract between the body session and the face session

> A working paper of this project, for those who build it. Parts of it are out of date. The [README](../README.md) says what the library does today.

Five sessions build one person: body, movement, face with skin, hair and behaviour.
This file is what lets them work at the same time.
Change it only through the coordinator, and only with a reason that a picture or a number shows.

## 1. The rule that comes first: everything is generated here

The people, their skeletons, faces, skin, hair and movements come out of code written in this repository, with the three exceptions named below.

Not allowed, in the product or as a hidden starting point:

- human meshes, rigs, blend shapes or parametric human models made by others (Anny, MakeHuman, MPFB, SMPL, MetaHuman, ICT, FLAME, Blender's human base meshes and similar), except the two named below;
- purchased motion clips, and recorded ones outside the third exception below;
- scanned or downloaded skin, eye or hair textures;
- meshes, textures or motions made by a generative AI service.

Allowed:

- published measurements and curves (body sizes, tissue depths, joint angles, gait timing, skin reflectance), as numbers that feed or check our own formulas, with source and licence in `docs/SOURCES.md`;
- photographs and anatomy plates for looking only, never saved in the repository;
- papers and their mathematics, written again by us;
- ordinary libraries: three.js, Vite, Vitest, Playwright, TypeScript. Blender only as an offline tool working on our own geometry.

Numbers from a source whose licence forbids commercial use do not enter the code.

Two exceptions, both decided by the owner on 2026-12-27 after seeing pictures side by side: the **shape of the head** and the **shape of the body** may come from statistical models learned from real people.
The head uses GNM Head (Google) and the body uses MHR (Meta), both Apache 2.0.
Until the real head is joined, MHR's own head stands in, in plain clay. After that its triangles may only carry the finished head far away.
The licence must allow commercial use, its notices go with the product, and the downloads stay outside git: only our own reduced files enter.
No generated person copies a real one: no photograph or scan is fitted and nobody is made to look like somebody.
What the models do not know stays our work: muscle, old age and children, as our own shapes on top of theirs.
Skin, eyes, hair and clothes keep the rule.

Third exception, decided by the owner on 2026-12-27 after seeing film 1 of `move-base-1`: **movement is learned from real people**, for every action.

- Two forms are allowed: curves reduced from many people (a mean and its main variations, steered by speed, height, weight, age and sex), and short pieces of one recording for what happens once, such as stopping from a run or lifting a box.
- The source page must allow use in a commercial product. The sentence, link and date go to `docs/SOURCES.md`, and the notice each source asks for goes with the product. An unclear licence means the data stays out.
- Only our own reduced files enter git. Recordings stay outside it, and the scripts that reduce them are in `tools/base-movimento`.
- Nothing learned from the CMU library is sold, or offered as a library of movement. Its terms allow free copies and use inside paid products, and forbid reselling the data, even converted.
  In the open repository its reduced pieces travel free, as part of the engine. They stay in files of their own, with the CMU notice beside them.
- Numbers under a share-alike licence never share a file with ours, and stay out of the package when a result computed from them is enough.
- The engine keeps the last word: where and when a foot lands, balance, direction, contacts, joint limits, and the same bytes for the same person. What is learned passes through our angles.
- Where no usable recording exists, our own movement stays, and `docs/movement.md` says so by name.
- No movement is made to be recognised as one real person.

## 2. Target

Three.js first, on a phone.
Other engines come later, so `src/person`, `src/body`, `src/head`, `src/hair`, `src/motion`, `src/life`, `src/world`, `src/human` and `src/skin/tone` are plain TypeScript with typed arrays and never import three.js.
Only `src/render` and `src/viewer` do.

- `three` pinned to 0.188.0, `WebGPURenderer` with TSL materials, one set of shaders. `?gl=1` forces WebGL 2 and both must look the same.
- No clock and no `Math.random` in the core. One seeded generator is passed as an argument. The same person record gives the same bytes.

## 3. Units and axes

- Metres, kilograms, seconds, radians in code. Degrees and centimetres only on screen and in test names.
- Y up, right-handed, the person faces +Z, the person's left is +X. Origin on the floor, midway between the ankles.
- Height is baked into vertices and bones. A person node never has a scale.

## 4. The person record

One plain object describes a person. It serialises to a short URL.

| Field | Meaning | Range |
| --- | --- | --- |
| `seed` | everything not set by hand is drawn from it | uint32 |
| `sex` | 0 female, 1 male, continuous | 0 to 1 |
| `age` | years | 4 to 90, adults first |
| `height` | barefoot stature in metres | limits follow age and sex |
| `fat` | fat share of body mass | 0.04 to 0.50 |
| `muscle` | fat-free mass index, kg/m2 | limits follow age and sex |
| `fatPattern` | where fat goes, 0 hips and thighs, 1 belly | 0 to 1 |
| `proportions` | `legs`, `arms`, `shoulders`, `hips`, `neck`, `hands`, `feet`, `head` | -2.5 to 2.5 standard deviations |
| `origins` | `europe`, `africa`, `americas`, `eastAsia`, `westAsia`: weights of the blend of face shapes, only the proportion counts | 0 and up |
| `skin` | `melanin`, `blood`, `tan`, `freckles` (not drawn yet) | 0 to 1 |
| `face` | what a version 1 file holds of the face: kept, never drawn | -2.5 to 2.5 standard deviations |
| `traits` | `face`, `hair` and `sides`: single features of the face, a cut's variations and one side against the other. Absent on everybody of version 1, see section 13 | -2.5 to 2.5 standard deviations, -1 to 1 or 0 to 1 |
| `eyes` | owned by the face session | named values |
| `hair` | owned by the hair session: head hair, brows, lashes, beard and body hair | named values |
| `clothes` | owned by the clothes session: which garments and in which of the few plain colours | named values |

Weight is not a slider: it follows from height, fat and muscle, `weight = muscle * height^2 / (1 - fat)`, and the page shows it.
The closed body mesh must have the matching volume, using the density of a body with that share of fat. This is a test, not a wish.

`origins` is owned by the face session. Without it the seed draws a blend around the Brazilian average. It moves the default skin tone, with wide scatter: the same blend must give light and dark people. A tone set by hand always wins. The names never appear on screen, and the docs say where the model has no group of its own and which one stands in.

Hair, skin and brows go together because the seed draws them together. A picture list may choose a seed; it may not force on a person a colour or a type of hair that the generator would make rare for that person.

`createPerson(seed, partial)` fills the rest with values that go together: a 7-year-old gets the height, head and limbs of a 7-year-old, not a small adult.

`measure(person)` returns the target measurements of the body in metres: joint centres, segment lengths, girths at named levels, head length, breadth and height, neck girth. The body session owns it. The face session reads the head and neck part.
For the head it gives the size that goes with that body. The face session adds the individual difference in head length, breadth and form on top, as long as the crown stays at the stature and the neck ring does not change.

## 5. Skeleton

Names, parents and order live in `src/body/skeleton.ts`.
Side suffix `_l` and `_r`.

- `root`, `pelvis`, `spine_01`, `spine_02`, `spine_03`, `neck_01`, `neck_02`, `head`, `jaw`, `eye_l`, `eye_r`
- `clavicle`, `scapula`, `upperarm`, `lowerarm`, `hand`, and twist helpers `upperarm_twist_01`, `lowerarm_twist_01`, `lowerarm_twist_02`
- `thumb_01` to `thumb_03`, and for `index`, `middle`, `ring`, `pinky`: `_metacarpal`, `_01`, `_02`, `_03`
- `thigh`, `calf`, `foot`, `ball`, and twist helpers `thigh_twist_01`, `calf_twist_01`

Rest pose: standing, arms about 45 degrees from the body, palms towards the thighs, elbows and knees slightly bent so that every solver knows which way they fold.

Movement code speaks in anatomical angles (flexion, abduction, axial rotation), with a table of limits.
Only `src/body/joints.ts` knows how these become bone rotations.

The girdle follows the arm: the clavicle and scapula rise and turn as the arm goes up, and slide forward around the ribs as it reaches forward.
The skin over the tip of the shoulder belongs to them, not to the arm.

The body session may append helper bones at the end of the list, such as a half-angle bone at hip, knee, shoulder and elbow.
Movement never drives a helper: it follows from the joint beside it.

At most four bones per vertex.

The learned body brings its own rest frames: arms 42 degrees from the body, elbows bent 34.5, legs straight down, feet flat and ahead, hand relaxed.
Its joint centres come from a generated table.
Its clavicle takes the whole girdle, one turn about the forward axis, at most 0.57 rad, and no slide forward; the scapula keeps its name and does not turn.
`neck_01` takes the whole bend and half the twist of the neck, `neck_02` the other half.
A new girdle runs the movement checks first.
Until everybody has switched to the learned body, the paragraphs above on rest pose, girdle and helpers describe the old one.

## 6. Where head and body meet

One person is one surface on screen. During the work it has two owners.

- The seam is a closed ring of **24 vertices** around the neck. Its plane tilts down towards the front: it passes just below the larynx in front and just above the seventh neck vertebra behind.
- Vertex 0 is at the front centre. The order goes towards the person's left. Vertex `i` mirrors vertex `(24 - i) % 24`; 0 and 12 are on the midline.
- The mesh of the head also draws the skin of the body below the seam, in finer triangles. The band takes the triangles with a corner less than 6 cm from the ring on the average body, and ends sooner where the shirt painted on the body begins (`refineNeck` in `src/person/band.ts`). The body leaves those triangles out.
- `neckRing(measures)` in `src/person/neck.ts` returns, for each vertex, position, outward normal, upward tangent and the weights of `neck_01` and `neck_02`. Both meshes start from exactly these numbers.
- `joinPerson(body, head)` welds the ring and computes normals once over the joined surface. The seam must not be visible in clay, in raking light or with the head turned 60 degrees.
- Skin colour is computed from the same pigment values and the same function on both sides. Head and body never get separate colours.

## 7. What each mesh hands over

```ts
interface SkinnedPart {
  positions: Float32Array   // xyz, metres, rest pose
  indices: Uint32Array
  uvs: Float32Array
  skinIndex: Uint16Array    // 4 per vertex
  skinWeight: Float32Array  // 4 per vertex, sum 1
  region: Uint8Array        // named regions: lip, ear, palm, sole, nail, scalp... either side may append a name at the end of the list, never reorder
  morphs: Record<string, Float32Array> // xyz deltas, only what must move live
}
```

Topology never depends on the person: the same vertex is the same anatomical place on everybody.
That is what lets clothes, hair, skin maps and lower levels of detail follow any body.

The body keeps the triangles of the learned model at each level, plus the cuts along the hems, the same for everybody.

Expressions use the 52 ARKit names, plus `jaw` as a real bone.
Folds of the body come from the pose through the model's own net. Shapes of our own are named after what they do.
They may be stored in any number. On screen they arrive as one live offset per vertex, position and normal together, added before skinning, so folds are lit as folds and the cost does not grow with their number.
Clothes are meshes of their own, made from the triangles of the body under them. They follow the same bones and the same live offset, and they never add an attribute to the skin.
The page keeps to 8 vertex buffers per mesh, the default limit of WebGPU: interleave when a new attribute would pass it.

## 8. Budgets to aim for, to be corrected by measuring

| | Close, 1 person | Normal, up to 10 | Far, up to 200 |
| --- | --- | --- | --- |
| Triangles each, head about half | up to 80,000 | up to 16,000 | up to 1,500 |
| Bones | about 90 | about 55 | about 24 |
| Live morphs | up to 52 on the head, up to 12 on the body | up to 8 | none |

Hair is counted apart: aim for up to 40,000 triangles close, 6,000 at normal distance, and a plain cap far away.
Hair that is tied may take up to 49,500 close.
Clothes are counted apart too: aim for up to 20,000 triangles close and 6,000 at normal distance for the whole set. Skin hidden under a garment is not drawn.
Quality comes first. These numbers say what to measure, not what to cut.
A changed slider shows the new person in under 100 ms.
While a finger moves, a second copy of the worker makes only the body and the face (`src/worker/near.ts`). The hair that is there goes along with the skin.
Every picture gets clothes that fit its body: they lie between the ones the person wears and two more sets, made for the same person almost as light and almost as heavy as they can be. Until those two are ready the clothes go along with the skin, evened out.
When it rests, the first copy makes the exact person, who takes that place in one picture with the materials of the one before, so no shader is compiled.
What was made for an older wish is thrown away.
There is one worker for the page and the library, `src/worker/people.ts`, and one way to it, `src/three/workshop.ts`.
The worker does its work in steps of some tens of milliseconds, and looks after each what goes first: clothes that have to hang before somebody can be shown, what a finger waits for, a person who was asked for, a mouth, how whoever stands there moves, and at last the people whom the page only expects.
Those come one after the other, each with all they learn, and whoever is asked for after all leaves that row at once.
On our pages the second copy opens its files while the first person is made, so that the first touch is answered.

## 9. Who owns which files

| Path | Owner |
| --- | --- |
| `package.json`, configs, `src/person`, `src/body`, `src/render/stage.ts`, `src/render/body*`, `src/viewer/shell`, `src/viewer/body`, `src/body/data`, `tools`, `tools/mhr`, `docs/body-base.md`, `docs/licences/mhr.txt`, `docs/SOURCES.md` layout | body session |
| `src/motion`, `src/viewer/move`, `tools/gait*`, `tools/move*`, `docs/movement.md` | movement session |
| `src/head`, `src/skin`, `src/eyes`, `src/viewer/face`, `src/viewer/person`, `src/render/skin*`, `src/render/eye*`, `src/head/data`, `tools/gnm`, `docs/face-base.md`, `docs/licences/gnm-head.txt` | face session |
| `src/hair`, `src/viewer/hair`, `src/render/hair*`, `tools/hair*`, `docs/hair.md` | hair session |
| `src/clothes`, `src/viewer/clothes`, `src/render/cloth.ts`, `src/render/light.ts`, `tools/clothes`, `docs/clothes.md` | light, clothes and page session |
| `src/life`, `src/world`, `src/human`, `src/three`, `src/worker`, `src/viewer/life`, `src/index.ts`, `tools/life*`, `docs/life.md` | behaviour session |
| `docs/contract.md` | coordinator |

On loan during the polish that began on 2026-12-27, one writer each until the coordinator says otherwise:

| File | Writer now |
| --- | --- |
| `src/render/stage.ts`, `tools/preview/raster.ts`, `src/viewer/shell` | light, clothes and page session |
| `src/person/join.ts`, `src/person/neck.ts`, `tools/neck` | face session |
| `src/render/bodyMesh.ts` | body session; it exports the folds, a skin mask and the live buffer, and head and clothes only call them |
| `src/motion` | behaviour session until `life-2`, then the body session for the switch, then the movement session |
| `src/viewer/move`, `src/viewer/life/figure.ts` | body session until the switch is in |

There is one set of lights, in `src/render/light.ts`. Skin, hair, eyes, cloth and the previews in Node read it. Nobody keeps a lamp of their own.

Joint names, axes and limits (`src/body/skeleton.ts`, `src/body/joints.ts`, `src/body/rig.ts`) are the border between body and movement.
The body session may move joint centres and change the surface at will, but keeps these names and angle meanings.
The movement session asks for a new limit or helper instead of writing one of its own.

Hair grows from places on the scalp, brow and lid given by surface coordinates and named landmarks, never from vertex numbers: the head mesh may gain or lose vertices while hair is being made.
A hair part is handed over like any other part of section 7, bound to the same bones, so it follows the head without a special case.

Each session adds rows to `docs/SOURCES.md` for its own numbers.
Until the other half exists, use a stand-in that respects this contract, kept in your own folder.

## 10. Checks both keep green

`npm run check`, with no browser and in under a minute: types, and tests that measure the result against numbers that come from outside the code.

- Same record twice gives the same bytes.
- No NaN, no flipped or zero-area triangle, no hole, weights add to one.
- Stature within 2 mm of the record. Volume within 3 % of the weight.
- No open edge and no flipped triangle at the neck.
- Extremes too: shortest, tallest, leanest, heaviest, youngest and oldest allowed.
- A fresh checkout passes with no download of data. Every data file matches its manifest. A missing data file is a failure, never a quiet second choice. Both licence texts are in the build.

`npm run preview` draws clay pictures of any person, pose and angle straight from Node, with no browser, in seconds.
It is the daily tool. The browser is for materials, light and movement on the real page.

## 11. Behaviour

**One door.** `src/motion/ask.ts` defines `Ask`, what a person wishes in this tick, and `Told`, what really happened. Movement owns the file. Only behaviour fills an `Ask`. A new field is asked for, never added by the other side.

**Movement promises.** An empty `Ask` gives the same bytes as no `Ask`, and a test holds it. It alone decides footsteps, balance, root and limits. It may give less than was asked, never something else, and says so in `Told`. Contacts and arrivals are read from the finished pose, not from the clock. The old commands keep working.

**Behaviour promises.** It asks for headings, places, shares of weight and named rests. It never writes a joint angle, bone, footstep, vertex or shape. Each field has one writer in each tick, and each wish has a reason in words. It never reads the camera, the level of detail or a clock.

**Body promises.** Bone names, angle meanings and `measure()` stay. `joints.ts` alone turns angles into bones; it gains eye angles and limits for neck, head and eyes. It gives two breathing shapes, belly and ribs, as `Shape` of `src/body/live.ts`.

**Head promises.** Whatever head is chosen, it gives eye centres, shut lids, lids looking down and up, and eight face shapes as `Shape`, plus one mouth opening from 0 to 1. Whether a bone or a shape opens the mouth stays inside the head. The `jaw` bone keeps its name. The head never moves by itself.

**Hair promises.** It follows the bones. Behaviour never speaks to it.

**Clothes tell movement how high they lie.** `wear({ lap })` of `src/motion/moves.ts` takes what `src/motion/worn.ts` describes: four heights in metres, straight above the line from the hip joint to the knee joint, at 0.8, 0.9, 1 and 1.1 of the way to the knee, with the legs bent as at the bottom of a crouch.
Each is the highest point a palm would meet there, of cloth or, past the leg of a pair of shorts, of bare skin.
The clothes measure it, once for each person and outfit; the page hands it over as soon as it is known, and again when the outfit changes.
It is optional: without it the hands go where trousers of a middling cut would be.
`wear({})` says that nothing is worn there, and the palm lies on the skin.
Whoever is already down heeds it at the next crouch.
A height that cannot be is refused with a `RangeError`, and nothing changes.

**A box goes where the caller says.** `asks('lift', box)` holds it before the belly; `asks('lift', box, 'l')` or `'r'` takes it to that shoulder, and `true` means the right one.
`box` is `{ size, mass, at, yaw, roll }`, in metres, kilograms and radians. `at` is the middle of the box, not its base, in the axes of the world and not of the person; movement writes it, `yaw` and `roll` for as long as somebody has the box.
For as long as somebody has a thing, be it a box or something light, movement also writes `thing.turn`: how it is turned in the world, as four numbers in the order `[x, y, z, w]` of a unit quaternion, `w` last. Whoever draws needs only `at` and `turn`. For a box, `yaw` and `roll` stay valid and say the same turn.
Somebody on their way stops first. On a flight of stairs, or beside one, the answer is `refused` and they go on.
The answer comes in a few ticks: `state` turns to `refused` when the box does not fit or is too heavy, and nobody has moved by then. How long and how heavy a box may be depends on the person, and `error` says the limit of this one.
`asks('pick', thing)` takes something light with the right hand and `asks('pick', thing, 'l')` with the left one. With it people walk, turn, run, take the stairs and stop.
What does not fit the hand or weighs too much turns to `refused` in the same way, with the limit in `error`, as for a box.
`putDown()` sets it on the floor, but not on stairs: there the answer is `refused`. Said again while it goes down, it gives the same answer. With a box in both hands or on a shoulder people walk, turn and stop; running, stairs and crouching throw an error, and a walk is never faster than people walk.

**One mixer.** `src/three/mixer.ts` sums folds, breath and face into the one live offset of section 7. Nobody else writes it.

**One tick.** 1/60 s for everybody: orders, feelings, noticing, will, `Ask`, movement, eyes and breath, events. The page blends the last two poses.

**Files on loan.** When a stage needs behaviour to edit a file of another owner, the order names the functions and the time. The owner does not touch them meanwhile, and takes them back with the merge.

**Failures only shrink.** `docs/move-baseline.json` lists the failing movement checks with their values. A join may not add a name or make a value worse by more than 2 %.

**Pages use the doors.** From stage 3, `src/viewer` imports only `src/index.ts` and `src/three`.

## 12. Learned data

The makers' files stay outside git, with their SHA-256 in `docs/`.
Our reduced files are in git, made only by the tools in `tools/`, and each carries its format, source, version and notice.
The core receives bytes and never fetches.

## 13. The character file

A character is one JSON object: `format`, `version`, `name`, `person`, `clothes`, `mood` and `move`.
`src/character` owns it, needs no three.js, and is the only reader and writer of the file and of the link.
The table in `src/character/shape.ts` and the lists in `src/character/lists.ts` make the types, the reader, the JSON Schema and [character.md](character.md). A new garment or move is added to a list and nowhere else.

**What the version means.** `version` is 2, and files of version 1 are read and written as they were. It goes up when something that a file already says comes to mean something else, or when a new field is required.
A new name in a list leaves it alone, and so does a new optional field, as long as a file without it means the same as before.
An older library says that a newer one may know the name or the field, and never leaves it out in silence.
A version that is out there is read for good.

**What the seed draws is part of the format.** A file has every value with a name. The shape of the face, the moles, the color of the eyes and the place of each hair still come from `person.seed`.
What the seed draws for a character of version 1 never changes again.
Whoever changes the draw of the face, the moles, the eyes or the hair changes the meaning of the format: that raises `version`, and the old drawing stays for the old files.
`src/character/drawn.test.ts` keeps three people of each version as they were drawn when it came out and fails when one of them comes out different by more than about a tenth of a millimetre.

**Version 2** adds the traits: 15 numbers in `person.face`, 12 in `person.hair` and 3 in `person.sides`, kept together as `Person.traits` in the code (`src/person/traits.ts`).
Each one adds to what the seed draws and redraws nothing, so a person whose traits are all at rest looks the same as in version 1.
Each comes from a random sequence of its own, `traits.<group>.<name>`, so a new one never shifts another.
A number that the cut cannot show is kept and draws nothing.
A file of version 1 has no traits. Its eight face values stay in the file, are still not drawn, and do not turn on by themselves.
Someone of version 1 becomes version 2 when a trait is set: every other trait starts at rest, so only the one that was set shows.
In the older addresses `gen=2` says the same; without it the person is of version 1.

**`person.hair.draw`** is an optional field of version 2, and the way to change a draw without a new version: a file without it means what it always meant.
With 2 every lock has a random sequence of its own, and the mistakes at the ends and the temples that the shared one had are mended.
Whoever is made now has it, and so has somebody of version 1 from their first trait on.
A file without it is grown with the shared sequence as on the day it was saved. Nothing adds the field on reading, on writing or when something else is changed.
In the addresses it is `t.hair.draw=2`.

**The link.** `character=1_...` or `character=2_...` holds the values in the order of `ORDER` in `src/character/link.ts`. A new value goes to the end of that list, whatever it belongs to.
The older addresses, such as `?s=7&hr.style=bob&mood=smile`, stay readable.

**What a move is.** `MOVES` has what somebody can go on doing by themselves, anywhere. Pointing at a place, taking a thing and climbing stairs need something of the world and stay in `human.do`.
Each move names the recordings it is made of, and a test holds that to the engine. Their licences are in [SOURCES.md](SOURCES.md).

**Strangers' files.** A file has a size limit, names nothing that could be fetched, and may hold no key that is not known. A name is shown as text, never as HTML.
