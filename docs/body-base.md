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
- **Columns.** The average body and 31 columns added to it: 20 body shapes, one from a woman's face to a man's, 9 bone lengths, and one of ours that stretches the foot forward from the ankle.
- **Marks.** Every triangle is body, head, shirt, shorts, shoe, sole or palm, or hidden. Hems are cut into the net. The clothes are the skin itself, moved out and marked. The band of neck above the cut stays in the data, hidden.
- **Folds.** MHR's net of pose correctives. It reads how each joint is turned and answers with an offset that is exactly zero at rest.
- **Table.** `bodyTable.ts` carries what the person needs without the mesh: joints, volume, tape rings, crown, sole and the notch of the neck.

## From a record to a body

1. `targets.ts` turns height, weight, fat, sex and proportions into the sizes the survey expects.
2. `solve.ts` sets the bones in closed form, then takes a fixed count of Newton steps to the body nearest to the seed's own with those sizes. Volume and stature are closed last.
   The breadths of hips and waist are asked as well as the tapes: with the tapes alone the hips of women came out 42 mm too wide.
3. `learned.ts` answers with the same `Measures` the movement already reads, taken from the solved body.
4. `skin.ts` adds the columns up, hides the feet and puts on the shoes of `shoe.ts`: rings of their own from sole to collar, sized by the foot, that bend at the ball only.
   Their vertices and triangles come after those of the data file, so the numbers of the skin never change; `worn` holds the whole net with its marks.
5. `folds.ts` runs in every frame, and `relax.ts` after it evens out the corners that the bones leave around the shoulder and in the armpit.
6. `breath.ts` gives two shapes, belly and ribs, each the way of the skin from breathed out to breathed in. Their size follows from the air of a quiet breath, which comes to 2 to 4 mm at the front.
   Life asks for the breath, the movement answers with its height, and `src/three/mixer.ts` adds it to the folds. Nothing else writes the live offset. The clothes are the skin, so they breathe too.

Corpo, Movimento and Vida all ask `src/viewer/body/builder.ts` for a person.
`measure()` answers with the finished body for movement and life, and `limits()` in `range.ts` holds every person inside what this body can be.
The page keeps people inside `range.ts`: from 18 years, fat 8 to 42 % for men and 16 to 48 % for women.

## Limits

The breadth of the hips is held at a price: seat and thigh leave their tapes by 3.5 and 2.3 cm rms, and one person in ten has a body number above 3, the worst of 200 at 4.3.
MHR has no toes, so everybody wears closed shoes.
The clothes are paint on the skin: they have no thickness, no fold and no hem that stands off, and the armhole looks jagged from close by when the arm goes up.
With both arms straight up a notch stays between shoulder and neck.
In a crouch the worst of 40 people has 33 folded edges, most of them hidden in the crease of the armpit.
Elbows, ankles and throat show little bone, and the hands have neither nails nor knuckles.
The low back of a heavy person rounds too much in a crouch, a woman's chest hardly rises with the arms, and no muscle shows.
The toe joint lies further ahead of the ankle than in the formula body, and the movement, tuned on that one, slides more on the way down a stair.
