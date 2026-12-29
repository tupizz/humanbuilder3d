# The learned body: where it comes from and how it becomes a person

The body people see is MHR 1.2.2 (Momentum Human Rig, Meta), a statistical model of real bodies under Apache 2.0.
Only our own reduced files are in git, and `src/body/data/MANIFEST.json` holds their hashes and the hashes of the makers' files.
The licence and the list of our changes are in `docs/licences/mhr.txt`.
No page builds the formula body of `docs/body.md` any more; it stays in the repository for its tests and sheets.

## Making the data

```sh
python3 -I tools/mhr/convert.py "$GENTE3D_BASES"   # once, the makers' files to flat arrays, outside git
node tools/mhr/build.ts           # writes src/body/data and src/person/bodyTable.ts, about 10 s
node tools/mhr/check.ts           # baked data against the exact model
```

`GENTE3D_BASES` names the folder of the makers' files, see `tools/mhr/flat.ts`.
The same input gives the same bytes.

## What is baked

- **Rest pose.** MHR's arms, straight legs, feet ahead and flat, a relaxed hand. All angles at zero give exactly this pose, so a person at zero stands on a level foot.
- **Columns.** The average body and 64 columns added to it: 20 body shapes, one from a woman's face to a man's, 9 bone lengths, one of ours that stretches the foot forward from the ankle, 2 for the length of the hand and of its fingers, and 31 forms.
- **Forms of our own** (`tools/mhr/forms.ts`). Smooth fields of offsets, drawn on the average body after the seam and the shoes are cut, so counts, marks, hems, neck band, bones and weights stay as they were.
  They are the seat, the waist, the front of the ribs, the belly, the bust and its height, the upper arm, the shoulder, the flank, the hip, the back, the square corners of the waist, the knee and the inner thigh.
  The build of the hand comes from the makers' own three numbers for it; `hand.ts` adds knuckles, soft flesh and nails, which are triangles marked `nail`.
  It also evens out a lump of the makers' net at the root of the index finger, on ten vertices of each hand and by half a millimetre at most.
  `bones.ts` shows elbow, wrist, ankle and throat, `muscle.ts` the muscles, the plate of the chest and the furrows between them, `hang.ts` the flesh that hangs, `legs.ts` what makes one pair of legs differ from another.
  A knee that stands 3 cm further forward in women and 1 cm in men, a woman's calf 2 cm lower, and her shoulder without its ball are set by eye, not measured.
  The part everybody shares is already in the average: the seat 6 cm lower, its two halves, a navel less deep, a kneecap and the hollow behind it.
- **Hems.** The forms slide the skin down and the hems with it. `settle.ts` moves the vertices around them back up along the finished skin, without changing its shape. In the finished person `waistband.ts` slides the band level to 1.5 % of the stature under their own navel; that share is our choice.
- **The crease of the underwear.** The makers scanned people in underwear, whose band prints a fold under the belly. `iron` rubs it out of the average and of the 20 shapes.
- **Marks.** Every triangle is body, head, shirt, shorts, shoe, sole or palm, or hidden. Hems are cut into the net. The clothes are the skin itself, moved out and marked. The band of neck above the cut stays in the data, hidden.
- **Folds.** MHR's net of pose correctives. It reads how each joint is turned and answers with an offset that is exactly zero at rest.
- **Table.** `bodyTable.ts` carries what the person needs without the mesh: joints, volume, tape rings, crown, sole and the notch of the neck.

## From a record to a body

1. `targets.ts` turns height, weight, fat, sex and proportions into the sizes the survey expects.
2. `solve.ts` sets the bones in closed form, then takes a fixed count of Newton steps to the body nearest to the seed's own with those sizes. Volume and stature are closed last.
   The breadths of hips and waist are asked as well as the tapes: with the tapes alone the hips of women came out 42 mm too wide.
   The side view is asked too: the height of the seat, the depths of navel and seat, the line of the front from chest to groin, and the bust ahead of the belly.
   The tapes of the arm hold more tightly than the others: loose, they took up weight, and a woman's arm came out 14 mm too thick.
   Knee, inner thigh and height of the bust are set directly, and so are bone, muscle, hanging flesh and legs; the other forms are free numbers of the solver.
   Where the fat goes (`pattern.ts`) moves waist, hip, limbs, chest and the depth of the belly together, as they go together in people of one height and weight. At 0 and 1 waist by hip is that of the least and the most abdominal twentieth of real people, give or take 0.03; the middle was already near the upper end, so 0 lies further from it than 1.
   Muscle is how far the person's fat-free mass index lies from the usual one of their sex, and fat hides half of it. A kilo of muscle in the place of a kilo of fat also adds to the tapes of chest, arm and calf.
3. `learned.ts` answers with the same `Measures` the movement already reads, taken from the solved body.
4. `skin.ts` adds the columns up, hides the feet and puts on the shoes of `shoe.ts`: rings of their own from sole to collar, sized by the foot, that bend at the ball only.
   Their vertices and triangles come after those of the data file, so the numbers of the skin never change; `worn` holds the whole net with its marks.
5. `folds.ts` runs in every frame, and `relax.ts` after it evens out the corners that the bones leave around the shoulder and in the armpit.
   As the arm goes up, from 46 to 80 degrees off the trunk, the shoulder gives up the relief of the hanging arm, which would fold through itself, the cap of a thick shoulder spreads out, and a pit of up to 2 cm opens between the two folds of the armpit. Depth, cap and angles are set by eye.
   Behind a knee bent past 100 degrees, thigh and calf stop on the plane where they meet instead of passing through each other. The closing goes on to 126 degrees; its two angles are set by eye.
   Around neck, shoulder, elbow and knee the normals come from the posed skin and are turned back through the bones, because the screen turns them with the bones again. Turned with the bones alone they were up to 178 degrees off in the armpit and drew a hollow in a bent kneecap that is not there.
   Every other joint has the normals of the skin before the bones, see Limits.
   It keeps the sum of the last picture in whole steps and adds only the shapes whose share changed, so nothing drifts, however long it runs. A breath without a move leaves folds, shoulder and normals as they are.
6. `breath.ts` gives two shapes, belly and ribs, each the way of the skin from breathed out to breathed in. Their size follows from the air of a quiet breath, which comes to 2 to 4 mm each at the front, and to 6 mm where they overlap.
   Life asks for the breath, the movement answers with its height, and `src/three/mixer.ts` adds it to the folds. Nothing else writes the live offset. The clothes are the skin, so they breathe too.

The Body, Movement and Life tabs all ask `src/viewer/body/builder.ts` for a person.
`measure()` answers with the finished body for movement and life, and `limits()` in `range.ts` holds every person inside what this body can be.
The page keeps people inside `range.ts`: from 18 years, fat 8 to 42 % for men and 16 to 48 % for women.

## Age and posture

- **Sizes** (`src/person/years.ts`). Up to 31 years nothing changes. Later the waist grows, thighs, calves and shoulders lose, and the stature lost has all come from the trunk, so the limbs belong to somebody taller. The tapes hold softly, so `solve.ts` pulls waist, seat and thigh past the survey by `PULL`, and the finished body lands on it. `height` is the height of today.
- **Shapes** (`tools/mhr/age.ts`). Two columns of the data: `years` is what sinks and spreads (belly, its sides, under it, hip bones, seat, small of the back, thigh, calf, cap of the shoulder), `fall` what hangs lower (chest, under the arm). The solver sets them first and puts tapes, depths and volume back over them.
- **Posture** (`src/person/posture.ts`). Skin and joints at rest are bent along a line through the trunk that keeps its length. Limbs and head only move along, so arms hang plumb, the eyes stay level and no pose knows about it.
  `person.posture` holds back, pelvis and head in standard deviations from people of the same age. The seed draws them, `o.back`, `o.pelvis` and `o.head` in the address change them, and three zeros give somebody up to 31 years the straight body of the model.
  The bend changes the volume by a hundredth at most, and `skin.ts` puts it back over the trunk.
- **Movement must not bend old people a second time.** `stoop` and `neck` in `src/motion/traits.ts` still do, by age.
- **Weight.** Whoever comes without a share of fat weighs what people of Brazil weigh. With one, the muscle is drawn as before.

Change of the tapes since 25 years at the survey's mean height and weight, less the change in NHANES III, in cm, women / men:

| age | waist | seat | thigh | upper arm |
| --- | --- | --- | --- | --- |
| 45 | -0.1 / -0.1 | -0.3 / 0.0 | +1.0 / +0.9 | -0.1 / -0.1 |
| 65 | +0.2 / 0.0 | -0.3 / -0.3 | +1.9 / +1.8 | -0.1 / -0.2 |
| 75 | +0.2 / +0.1 | -0.4 / -0.7 | +1.9 / +1.8 | -0.1 / -0.1 |
| 85 | -0.2 / -0.2 | -1.2 / -1.4 | +1.8 / +1.9 | -0.3 / -0.3 |

Round of the upper back on the finished skin, steepest slope to steepest slope over 5 cm, 16 people each, women / men: 33 / 24 degrees at 25, 36 / 26 at 45, 40 / 33 at 65, 42 / 37 at 85.
X-rays give 34 degrees under 40 years, 40 up to 60 and 48 over 60, measured on the vertebrae and not on the skin.
Men start 10 degrees under that because the model's own back does.

## Shoulder and neck against the surveys

40 women and 40 men, standing, in mm; the survey's number is what it expects of somebody of the same height and weight. The slope comes from the 1988 survey.

| | women | survey | men | survey |
| --- | --- | --- | --- | --- |
| girth of the neck | 313 | 320 | 386 | 382 |
| height of the shoulder's tip, off the survey | -8 | 0 | -5 | 0 |
| height of the neck's side, off the survey | +6 | 0 | -6 | 0 |
| slope from neck to tip, degrees | 33 | 25.8 | 25.9 | 26.4 |
| breadth over the deltoids | 436 | 437 | 492 | 491 |
| girth of the arm at the armpit | 283 to 297 | 301 | 327 to 339 | 336 |

The side of the neck is so steep where the slope is read that 2 mm sideways change the height by 5 mm, so the slope is the least sure of these.
The girth of the arm at the armpit is the flexed girth of today's survey times the ratio of the two in 1988, 1.036 in women and 0.995 in men.
A standing arm hangs 7 degrees off the trunk; we found no published angle for it.
All our own forms together move the outline of a woman's shoulder by 5 mm at most on each side.

## Limits

The breadth of the hips is held at a price: seat and thigh leave their tapes by 3.3 and 1.8 cm rms. Of 200 people none has a body number above 2.81.
Nobody is flatter or narrower at the navel than the leanest people of the survey were: 0.1455 and 0.103 of the stature for women, 0.1475 and 0.097 for men.
Of 500 women this holds back 26, all under a body mass index of 21.4, and of 500 men 5, all under 20.7.
In the very lean the shoulder joints also stand closer together, so flesh is left over the bone.
Where heavy thighs meet under the seat a small dark pit is left at the fork, seen from the back.
MHR has no toes, so everybody wears closed shoes.
The clothes are paint on the skin: they have no thickness, no fold and no hem that stands off, and the armhole looks jagged from close by when the arm goes up.
With both arms straight up a notch stays between shoulder and neck.
With the arm 60 degrees ahead its inner side lies up to 23 mm inside the chest of a heavy woman, hidden where the two touch.
In a crouch the worst of 40 people has 26 folded edges, most of them hidden in the crease of the armpit.
The waistband moves the net a little, not the shape: 95 % of the breadths and depths around it change by less than 0.5 mm on a straight body and 0.8 mm on a bent one, the worst, at a crease in the flank of a heavy person, by 3 mm.
Age and posture turn triangles over: 156 more in 200 drawn people than in the same people at 25, 121 of them on the pelvis, between the legs.
At the ends of the spread of posture a few more turn on both thumbs and on the right index, at most 2 square millimetres, open hand only; we did not see them at normal size.
Behind a knee bent to about 141 degrees a light dot shows at the end of the crease, and at 150 the outer side of the crease still folds. No movement of ours bends a knee past 131.
Seen with the hand filling the screen, the tips of bent fingers show the flat triangles of their net.
The backs of men start 10 degrees flatter than X-rays, and nearly everybody carries the head a little ahead, because the model's own body does.
What chest and calf do after 65 is a guess, and so is how much of the shapes of age somebody has.
The bow of a leg moves the skin of the knee and leaves its joint in place, 17 mm off at the most.
The low back of a heavy person rounds too much in a crouch, a woman's chest hardly rises with the arms, and muscles keep their shape when a joint bends.
The toe joint lies further ahead of the ankle than in the formula body, and the movement, tuned on that one, slides more on the way down a stair.

### Light on the other joints

The light of fingers, wrist, hip, ankle and spine is turned with the bones, which is wrong where bones stretch or press the skin.
How far off it is, over seven people from lean to heavy and from 25 to 78 years, worst vertex and how many of 12,900 are more than 10 degrees off:

| pose | joint | worst, degrees | vertices over 10 degrees |
| --- | --- | --- | --- |
| fist | fingers | 169 to 176 | 616 to 681 |
| half a fist | fingers | 106 to 172 | 174 to 268 |
| wrist 75 degrees in | wrist | 56 to 75 | 55 to 62 |
| wrist 65 degrees out | wrist | 42 to 58 | 68 to 88 |
| on the toes | ankle | 173 to 177 | 355 to 361 |
| squat | hip | 160 to 173 | 535 to 561 |
| squat | ankle | 174 to 179 | 143 to 145 |
| squat | spine | 30 to 45 | 17 to 27 |
| bent over 75 degrees | spine | 141 to 179 | 98 to 124 |
| bent over 75 degrees | hip | 18 to 131 | 3 to 32 |
| turned 40 and leaning 25 degrees | spine | 50 to 154 | 43 to 70 |

Standing, and with the forearm turned, everything is under 10 degrees.
Neck, elbow and knee are under 1 degree in the poses of `src/three/mixer.test.ts`, and the shoulder under 10 with the arms up; it goes to 29 when the trunk bends, and to 81 in a heavy woman.

It stays so because it does not show. Hip, ankle and spine lie under clothes or inside the fold, and in close pictures in clay we saw no difference in the fingers and next to none in the wrist.
The right light for all of them costs 0.5 ms a picture for each person, and for the wrist alone 0.08 ms, against 0.04 to 0.12 for the joints that have it. All measured on a Mac, not on a phone.
