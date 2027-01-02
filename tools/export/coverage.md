# Visible skin under a beard

Use the same close GLB and the same page figure in all three views.
Aim at the mouth from 19 cm for the detail, then at the eyes from 40 cm and 120 cm.
Keep a 12 degree camera angle and a 432 by 600 pixel viewport.
The detail uses a 45 degree vertical field of view and the other two use 51 degrees.

Measure transmission in a second, linear pass with four samples per pixel.
Draw the face in white and the beard in black, retaining depth, skinning, expression weights, opacity, sampling and alpha rejection.
A white pixel counts as exposed skin, a black pixel as covered and an intermediate value contributes its linear fraction.
Use this pass for both lighting setups since no light enters the measurement.
Do not infer visibility from the color of hair or shadow.

Project three sample regions anchored to the resting mouth center as it moves with the head.
All offsets below are millimeters in the head's local frame, with Y pointing up.

| Region | X | Y | Z |
| --- | --- | --- | --- |
| Mustache | 4 to 20 on both sides | 9 to 14 | 0 |
| Chin | -16 to 16 | -34 to -23 | -4 |
| Jaw on the side facing the camera | 31 to 48 | -19 to -5 | -22 |

Take each region's mean and give all three regions equal weight.
Report the visible percentage for the page and each file, each component and the absolute gap in percentage points.
The target is a mean absolute gap of at most five points at each distance across the six beards, and at most ten points for each individual view.
Check the pictures too, since the same average could hide patches of missing hair or a hard outline.

## Reproduce

Keep the GLBs from `verify.ts` at the reference revision in `out/before`.
Generate the ten new sheets at that revision with `node tools/export/hair-cases.ts out/before` using the current test script.
Then run the following on the changed exporter.

```sh
node tools/export/verify.ts --samples
node tools/export/hair-cases.ts out/pr
node tools/export/compare.ts --sweep sample-08 short-dark short-light stubble full gray
node tools/export/compare.ts --hair sample-08 short-dark short-light stubble full gray straight wavy coily salt-pepper wavy-fringe
node tools/export/compare.ts --faces sample-01 sample-02 sample-03 sample-05 sample-06 laugh
node tools/export/compare.ts --angles sample-01 sample-02 sample-05
node tools/export/coverage-check.ts
```

The sweep measures the old file with four cutoffs and four blend opacities.
The final comparison measures the untouched materials from both files.
The raw JSON includes region bounds in pixels from the lower left and individual scores.
The CSV repeats the mask result for each light.
The gray preset produced a uniform color, so a seventh beard with mixed pigmentation checks the same ten-point limit separately.
Keep it out of the original six-person averages.
The first wavy draw has a receding hairline.
Keep that case and use the next wavy draw for bangs across the forehead.

## Hair seen from behind and below

Inspect the long hair, white beard and blond hair from the front, back and a low angle.
The page and both GLBs use the same camera at 40 cm.
Pass those cameras to the Godot check with the other pose references.
In the CLI test and both verification scripts, compare triangles within each exported mesh across all materials.
Count a face as repeated if each of its three vertices lies within one micrometer of a distinct vertex of another triangle in the bind pose, in any order.
The original duplicate back faces shadow the front in Blender Cycles.

## Compare an outfit

Install the [Khronos validator](../../docs/export.md#reproduce-the-checks) under `out/validator`.
Run the following commands from the repository root with Chromium and FFmpeg available.

```sh
node tools/export/wardrobe.ts 3 summer winter knit
node tools/export/wardrobe.ts 12 winter
node tools/export/wardrobe.ts 15 summer winter
node tools/export/compare.ts --page 3-summer 3-winter 3-knit 12-winter 15-summer 15-winter
node tools/export/walk.ts --page 3-summer 3-winter
node tools/export/clearance.ts 3-summer 3-winter 12-winter 15-summer
node tools/export/clearance.ts --armsUp 15-summer
node tools/export/wardrobe.ts 15 summer --still
node tools/export/clearance.ts --still 15-summer
```

The number selects a body from [the clothing cases](../clothes/cases.ts).
Each sheet shows standing, raised arms and a walking pose in rows, with front, side and back views in pairs.
The MP4 files sample a full stride at 30 frames per second.
The clearance check reads the GLB positions, weights and animation keys.
It compares the initial fit at every indexed vertex and samples intersections at vertices and triangle centers from 16 viewing directions.
In the JSON reports, frame `-1` is the initial pose and positive depths indicate exposed overlap in millimeters.
The check can miss a narrow intersection between samples.

The pictures in `out/pr/wardrobe` show the page on the left and the imported GLB on the right.
These measurements apply to the bodies and poses in the examples.

| Picture | What to look for |
| --- | --- |
| `15-summer-knee-side.png` and `15-summer-knee-back.png` | At key 12 the exposed skin behind the knee differed by 23.1 mm. Skin creases stay in their initial shape. |
| `15-summer-sock.png` and `15-summer-knee-back.png` | The knit follows the bones. A point on the sock moved up to 14.6 mm away from the live fit during a stride. |
| `15-winter-bow.png` and `15-winter-turn.png` | The folded collar cannot yield to the chin. A 20-degree nod exposed 0.9 mm of neck through the collar in a pose test. |
| `12-winter-boot-step.png` | The hem rolls with the boot at key 20. Across three walking fixtures the minimum measured clearance over these boots was 5.0 mm. |
| `3-knit-cuff.png` and `3-knit-laces.png` | Compare the light on the ribs and the edges of the checks across the instep. |
