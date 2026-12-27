# Contract between the body session and the face session

Four sessions build one person: body, movement, face with skin, and hair.
This file is what lets them work at the same time.
Change it only through the coordinator, and only with a reason that a picture or a number shows.

## 1. The rule that comes first: everything is generated here

The people, their skeletons, faces, skin, hair and movements come out of code written in this repository.

Not allowed, in the product or as a hidden starting point:

- human meshes, rigs, blend shapes or parametric human models made by others (GNM, Anny, MakeHuman, MPFB, SMPL, MHR, MetaHuman, ICT, FLAME, Blender's human base meshes and similar);
- recorded or purchased motion clips;
- scanned or downloaded skin, eye or hair textures;
- meshes, textures or motions made by a generative AI service.

Allowed:

- published measurements and curves (body sizes, tissue depths, joint angles, gait timing, skin reflectance), as numbers that feed or check our own formulas, with source and licence in `docs/SOURCES.md`;
- photographs and anatomy plates for looking only, never saved in the repository;
- papers and their mathematics, written again by us;
- ordinary libraries: three.js, Vite, Vitest, Playwright, TypeScript. Blender only as an offline tool working on our own geometry.

Numbers from a source whose licence forbids commercial use do not enter the code.

## 2. Target

Three.js first, on a phone.
Other engines come later, so `src/person`, `src/body`, `src/head`, `src/motion` and `src/skin/tone` are plain TypeScript with typed arrays and never import three.js.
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
| `skin` | `melanin`, `blood`, `tan`, `freckles` | 0 to 1 |
| `face` | named face shape values, owned by the face session | -2.5 to 2.5 standard deviations |
| `eyes` | owned by the face session | named values |
| `hair` | owned by the hair session: head hair, brows, lashes, beard and body hair | named values |

Weight is not a slider: it follows from height, fat and muscle, `weight = muscle * height^2 / (1 - fat)`, and the page shows it.
The closed body mesh must have the matching volume, using the density of a body with that share of fat. This is a test, not a wish.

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

## 6. Where head and body meet

One person is one surface on screen. During the work it has two owners.

- The seam is a closed ring of **48 vertices** around the neck. Its plane tilts down towards the front: it passes just below the larynx in front and just above the seventh neck vertebra behind.
- Vertex 0 is at the front centre. The order goes towards the person's left. Vertex `i` mirrors vertex `(48 - i) % 48`; 0 and 24 are on the midline.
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

Edges follow the form: rings around every joint, loops around eyes, mouth, nostrils and ears, dense where the shape turns and sparse where it does not.

Expressions use the 52 ARKit names, plus `jaw` as a real bone.
Joint correctives are named after the pose that needs them, for example `knee_flexion_l`.
They may be stored in any number. On screen they arrive as one live offset per vertex, position and normal together, added before skinning, so folds are lit as folds and the cost does not grow with their number.
The page keeps to 8 vertex buffers per mesh, the default limit of WebGPU: interleave when a new attribute would pass it.

## 8. Budgets to aim for, to be corrected by measuring

| | Close, 1 person | Normal, up to 10 | Far, up to 200 |
| --- | --- | --- | --- |
| Triangles each, head about half | up to 80,000 | up to 16,000 | up to 1,500 |
| Bones | about 90 | about 55 | about 24 |
| Live morphs | up to 52 on the head, up to 12 on the body | up to 8 | none |

Hair is counted apart: aim for up to 40,000 triangles close, 6,000 at normal distance, and a plain cap far away.
Quality comes first. These numbers say what to measure, not what to cut.
A changed slider shows the new person in under 100 ms.

## 9. Who owns which files

| Path | Owner |
| --- | --- |
| `package.json`, configs, `src/person`, `src/body`, `src/render/stage.ts`, `src/render/body*`, `src/viewer/shell`, `src/viewer/body`, `tools`, `docs/SOURCES.md` layout | body session |
| `src/motion`, `src/viewer/move`, `tools/gait*`, `tools/move*`, `docs/movement.md` | movement session |
| `src/head`, `src/skin`, `src/eyes`, `src/viewer/face`, `src/viewer/person`, `src/render/skin*`, `src/render/eye*` | face session |
| `src/hair`, `src/viewer/hair`, `src/render/hair*`, `tools/hair*`, `docs/hair.md` | hair session |
| `docs/contract.md` | coordinator |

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
- Ring identical on both sides.
- Extremes too: shortest, tallest, leanest, heaviest, youngest and oldest allowed.

`npm run preview` draws clay pictures of any person, pose and angle straight from Node, with no browser, in seconds.
It is the daily tool. The browser is for materials, light and movement on the real page.
