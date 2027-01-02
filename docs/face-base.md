# Heads from real people

The shape of the head comes from GNM Head, a statistical model that Google learned from scans.
Skin, eyes, brows and lashes are ours.
Nobody is copied: each head is a seeded draw, no photo goes in.

## Source

- GNM Head 4.0, github.com/google/GNM, commit `69a73d4e70c0daacdb2af9e71cc8e52260868781`, downloaded 2026-12-27, kept outside the repository.
- `gnm_head.npz`: SHA-256 `89bfb586614cf9baf7afbbe552877d6e96ea9d1877117fb8d01ebca0b0a2fc44`.
- `gnm_openxr_head.npz`: SHA-256 `92b12b276fa9612c529ff58ff68847691ba31ec3551f498f8f7e32a5dc544229`.
- README.md: "The ecosystem is released under the Apache 2.0 permissive license suitable for both non-commercial and commercial applications."
- README_HEAD.md: "This project is licensed under the Apache License, Version 2.0."
- Model card: "The model is released under the **Apache 2.0 permissive license**, suitable for both academic research and commercial applications."
- LICENSE, third party: "A portion of this repository, specifically the tongue animation meshes ... was adapted from work by Salvador Medina, which is licensed under the MIT License".
- Whoever ships the data ships `docs/licences/gnm-head.txt` with it: the Apache text, the note that we changed the files, and the MIT notice for the tongue.
- Limit stated by the model card: "trained on datasets using binary gender categories and four broad demographic groups".

## Run it

`GNM_DIR=<download> node tools/gnm/reduce.ts` writes `src/head/data/head-2.bin`: 100 modes at 8 bits, 3.58 MB compressed.
Run `node tools/gnm/traits.ts --write` after it: it adds how far each control of a face moves the head.
`tools/gnm/cuts.ts <modes> <bits>` measures one cut.
`node tools/neck/build.ts` writes `src/person/data/neck-1.bin`, 190 kB, from that head and the learned body. Run it again when the net of either changes.
`node tools/neck/check.ts [people] [first seed]` looks for holes, gaps, folds and colour steps at the neck, at rest and with the head turned 60 degrees each way.

## Size and error

Everything in one file: identity modes, all 68 expressions, teeth, tongue, eyes, the net that draws people.
Error over the skin above the shoulders, 40 people, against the full model.
Brotli at quality 7.

| modes | bits | mean mm | 95% mm | worst mm | raw MB | compressed MB |
| --- | --- | --- | --- | --- | --- | --- |
| 60 | 8 | 0.585 | 1.303 | 3.674 | 8.29 | 3.01 |
| 100 | 8 | 0.360 | 0.820 | 2.647 | 10.43 | 4.32 |
| 170 | 8 | 0.045 | 0.087 | 0.227 | 14.17 | 6.58 |
| 170 | 16 | 0.000 | 0.000 | 0.001 | 23.74 | 16.50 |

The expressions stay at 8 bits in every row.
100 and 170 modes were put side by side in the page, same four people and same light, whole head and close up: the faces look the same, and only a mole or two lands on another spot.
The page carries 100 modes at 8 bits.
On a busy Mac, in Node, one person takes 22 to 73 ms and opening the file 42 ms.
No phone has been measured.

## The 52 names of ARKit

`src/head/base/arkit.ts` gives every ARKit name as a mix of our expressions, so a clip captured with those names can drive this head.
All 52 were looked at in clay on one person.
Not one to one: `mouthSmile`, `cheekPuff`, `mouthClose` and `mouthShrugUpper` are held under full strength, because at full strength the inside of the mouth comes through the lips or teeth show where ARKit shows none.
The weights were set by eye and never compared with a real capture.

## Who the person is

- `OPEN` 0.85: the net draws people at about half the spread of real heads along the large directions, and at 1.2 to 1.4 times along small ones. What is missing up to 0.85 is drawn by our own seed. The number comes from comparing the spread of eleven lengths with ANSUR II and a Brazilian table; from 0.9 on they spread more than people do.
- `tools/gnm/steer.ts` moves the average woman and the average man to measured sizes, and says what one more unit of body mass index and one more year do to the shape. Each measured distance is linear in the modes, so the move is the smallest one that gives the measured change.
- Fat reaches the face through that index. ANSUR II does not measure fat: 1.2 points of fat for one unit is our assumption.
- Years: the measured part covers ears, nose, lips, lids and the arcs under the jaw. ANSUR ends at 58 years and the Brazilian table at 65; beyond that the same slope goes on.
- The net knows no age: it draws bags, folds and heavy cheeks into heads of 20. `tools/gnm/looks.json` holds the direction along which a face looks older, one number for each mode and one start for each sex. It was fitted by ridge regression to the ages that three judges gave to 384 rendered heads, all of 24 years: 192 of two earlier versions with a tenth of the weight, 192 of this one. The judges were language models looking at pictures, not people. They agree with each other (r 0.91 to 0.95), and the direction predicts them on heads left out of the fit with r 0.6. Below 26 years a face goes back along it until it reads as old as it is; from 26 to 42 the step fades out.
- Under 26 years the modes after the first twelve keep 40% of their distance from the average, fading out by 42. With both steps young women differ 6% less in shape than before (5.69 mm against 6.03 mm), young men 5%.
- The step between women and men is 1.5 times the measured one. Blind judges read the sex of capped heads right in 20 of 24 without it, 24 of 24 and 23 of 24 with it.
- Lips rest shut: the pairs of points that touch on the average head are brought to touch on every head, and the lining of the mouth goes with them.
- `tools/gnm/fields.ts` holds four fields of our own: sag, hollow, fold and full. Their places and sizes were set by eye. No table was found for them.
- `person.origins` chooses the blend of the four groups the net knows. The peoples of the Americas have no group of their own and use the one from East Asia, which is an approximation.
- `src/head/base/own.ts` gives each person what the model gives everybody alike. Ears have their own length and set, with the spread of ANSUR II (3.9 and 4.5 mm in length, 2.7 and 3.0 mm in how far they stand out, women and men). The skull has up to 8 mm more or less height, which brings its spread from 4 mm to 5.4 and 6.2, against 6.2 and 6.5 in ANSUR II. The model sets the ears low: in ANSUR II the notch before the ear is 17.5 mm below the outer corner of the eye, here it was about 30 mm (read off the average head by eye). They go up 9 mm, so the top lies 9 to 10 mm above the pupil and the lobe 3 mm below the base of the nose. How the ear leans, how the forehead leans and how the mouth line curves were set by eye.
- At rest everybody has lids of their own: the upper one 4.4 mm above the middle of the pupil, a little lower with age, the lower one 5.3 mm below it, both with a spread of 0.42 mm. One target for everybody had left the lower lid within 0.02 mm of the same place in every head.
- The corners of the mouth rest level or a little up, and the two sides differ. How far up is each person's own; see [At rest](#at-rest).
- Shut lids are joined and lifted off the cornea, which otherwise came through on one of twelve people.

## At rest

A face that does nothing should not look sad because its owner is old or heavy.
It did: the years and the weight pull the corners of the mouth and the outer end of the brow down, and `corners` and `awake` in `src/head/base/face.ts` gave back too little of it.

- **Mouth.** Each corner has a level of its own over the middle of the lips, 0.57 mm with a spread of 0.36 mm, drawn from the seed. Of what lies under it, 0.76 is given back. A corner above it stays where it is, so nobody is made to smile, and some people stay serious.
  Two muscles share the work: the one that draws the corners down gives way, and the one that lifts them takes just so much that the mouth stays as wide as it was.
- **Brow.** When its outer end has fallen, about half of the excess goes back, and the head of the brow hardly moves. If both rose, it would be surprise.
- **Weight.** What a heavy person adds to the sagging of the years now hangs below the eyes only. It used to press on brow and upper lid as well, which made heavy old men stern.

The rule knows no age: it asks how far something hangs, not why.
The level, the shares and the place where the weight stops were set by eye.
Everything built from a person gets this rest, because all of it goes through `poser`: skin and its lines, brows, beard, lashes, lids, the lighter versions and the crowd.

| 60 seeds at each age, women / men | 25 | 45 | 66 | 80 |
| --- | --- | --- | --- | --- |
| people whose corners of the mouth hang, before | 7% / 7% | 37% / 42% | 42% / 52% | 48% / 57% |
| people whose corners of the mouth hang, now | 0% / 0% | 2% / 3% | 2% / 3% | 2% / 8% |
| corners over the middle of the mouth, mm, before | 0.77 / 0.76 | 0.36 / 0.25 | 0.26 / 0.10 | 0.19 / 0.02 |
| corners over the middle of the mouth, mm, now | 0.96 / 0.95 | 0.82 / 0.78 | 0.78 / 0.76 | 0.76 / 0.75 |
| lowest of all, mm, before | -0.40 / -0.36 | -0.99 / -1.19 | -1.05 / -1.47 | -1.16 / -1.69 |
| lowest of all, mm, now | 0.25 / 0.15 | -0.02 / -0.04 | -0.04 / -0.10 | -0.06 / -0.15 |
| spread of the corners, mm, before | 0.54 / 0.53 | 0.89 / 0.91 | 0.87 / 1.06 | 0.91 / 1.16 |
| spread of the corners, mm, now | 0.42 / 0.41 | 0.60 / 0.57 | 0.58 / 0.62 | 0.60 / 0.66 |
| outer third of the brow over its head, mm, before | 0.56 / -0.47 | -0.06 / -1.35 | -0.18 / -1.79 | -0.30 / -2.08 |
| outer third of the brow over its head, mm, now | 0.70 / -0.44 | 0.45 / -1.00 | 0.46 / -1.18 | 0.42 / -1.30 |
| head of the brow over the pupil, mm, before | 17.94 / 16.33 | 17.83 / 15.83 | 18.68 / 15.70 | 18.74 / 15.50 |
| head of the brow over the pupil, mm, now | 18.01 / 16.35 | 18.09 / 16.00 | 19.01 / 16.04 | 19.12 / 15.95 |

The brow goes up without the forehead, so the root of the nose, the hairline, the ears and the eyes stay where they were, within 0.2 mm.
The wing of the nose goes 0.2 mm with the mouth on average and 0.9 at the most; chin and jaw 0.1 and 0.6 at the most.

### Hair and moles do not know how the face rests

Every root of hair is drawn over the whole area of skin around it, so a millimetre at the temple moves all the roots that are drawn after it.
Drawn on the resting face, 593,000 of the 605,000 hairs of 60 people changed with the first version of this rest, and four moles jumped more than 2 cm.
So `poser(...).before()` gives the head as years and weight left it, before the rest takes any of that back.
The hair of the head, the tone it leaves on the skin, the beard and the moles find their places on that head.
Beard, moustache and moles then go with the skin they stand on; brows and lashes are drawn on the face that is seen.
`shapeWhole` keeps that first head beside the one that is shown, and `underHair` hands it on. It is made only when hair grows, and never sent to the page.

`node tools/faces/hair.ts <other checkout>` compares 60 people hair by hair.
Against `main` before the calm rest all 602,730 hairs are the same to the last bit, and the mole that moved most went 0.6 mm with its skin.
What is drawn of them can differ by a few ribbons, because brows and hair share one budget of triangles.

The first head costs about 14 ms. `settle`, `shapeOwn` and `wearHead` became faster by almost as much without a change in what they give, so a person takes about 1 ms more than before, in Node on a busy Mac.

`node tools/faces/rest.ts <0|1> 60 <other checkout>` writes this table for women or men, and says how far the face moved from the other checkout.
`node tools/faces/shots.ts <other checkout>` takes the same people on both pages, and `node tools/faces/sheets.ts` lays them side by side.

What is left: a heavy man of 80 still looks serious.
That is his form, not the drawing of the skin: the bone over the eye, the skin that hangs over the lid, and the cheek that lies on the fold beside the mouth.
Taking more of it away would take his years away too.

## One feature at a time

`person.traits.face` has fifteen numbers, and each of them moves one part of the head.
`tools/gnm/traits.ts` works out how.
The marks that a control is about get a place to go to, and all the other marks stay.
Of every shape the model knows, the likeliest one that does this is taken and kept to its part of the face, so a wider jaw still looks like a jaw the model has seen.
What the cut took off is put back around the marks.
Brows, forehead, cheeks and the width of the face run out over some millimetres of skin (`soft`), or the end of their part would show as a crease near the temple and the ear.
The cheek stops below the fold under the eye (`stops`): lifted with it, that fold would be deeper in a laugh.
The distances were set by eye.

A tight crease, such as the one over the lid, goes along as one piece where a control would turn its two sides over each other (`src/head/base/creases.ts`).
That is looked at on the face at rest, smiling, laughing, speaking, frowning and with shut eyes, each against the same face without the controls.
Two limits belong to the head they are on and change nothing of what is saved.
The inner corners of the eyes come no closer together and no further apart than those of real eyes.
And `brows`, `browArch` and `forehead` press on the same skin over the lid: each goes all the way by itself, but together they slow down before that skin would hang over the eye.

The fields go into `head-2.bin` beside the modes and add 90 kB to it.
`src/head/base/traits.ts` adds them to the head that seed, age and weight have made, before lids, lips and brows find their place on it.
So a wider nose does not open the lips, and the eyeball, the lid and the lashes go aside together.
`eyes` has no field: it is the muscle of the lid, held between where fright and sleep begin.

`src/head/base/traits.test.ts` moves each control by itself over its whole range and measures the marks that should stay, at rest, smiling and talking.

Hair, beard and moles keep the roots they had on the head without traits, and then go along with the skin (`src/hair/carry.ts`).
Drawn on the shaped head, every control would have dealt them all anew.

## One side against the other

`person.traits.sides` has three numbers, and plus is the person's left.
`brows` holds one brow up to 0.7 mm higher and the other as much lower, `lids` does the same with up to 0.32 mm of the upper lid, and `smile` says which corner of the mouth goes first.
They are muscles, not shape, so they give way: where an expression or a blink uses the same muscles at more than a fifth of their strength, the difference fades and is gone at seven tenths.
Both eyes still shut completely and look at the same point (`src/head/sides.test.ts`).

## A mouth that opens

At rest gums and teeth are fitted under a face that does nothing.
A chin that comes down or a lip that is drawn wide lies elsewhere, and they came through it: in most open smiles something of the inside was seen on the cheek or below the lip.
Teeth belong to the bone, so they are not bent for each expression.
`fitMouth` in `src/head/base/mouth.ts` draws the rows in once for each person, to where none of the eight expressions and no two of them together reach.

- **The row goes as a whole.** With its gum it becomes up to a tenth narrower and stands up to 3 mm further back. What is left after that gives way over 18 mm around, and a tooth keeps its shape.
- **The gum** meets each tooth point for point in the model. A tooth that is drawn finer is a little smaller and gives way in one piece, which left a dark line of up to 0.9 mm around it, so the edge of the gum is put back on its tooth.
- **The lining** of the lips and cheeks goes in point by point. Its neighbours go along, 0.3 mm less for each millimetre that they are away, so that the inner side of the far lip has no steps.
- **The wall behind each lip** stays out of the opening, or it would lie on the teeth as a bright flap beside the corners.
- **Upper canines** ended up to 4 mm below the front teeth. Now they end level with them and taper to a worn tip, and the premolars behind them have worn cusps.
- **Upper premolars** stood half under the gum, and from in front only a slanted corner of each was left, 0.55 of the canine high. The gum now rises over them and the first molar in an arch, and they show about 0.90 and 0.79 of its height; on people the crowns are 8.5 and 7.5 mm to 10 mm.
- **An upper front tooth** may stand before the lower lip. One that only just does would lie half in it, and goes behind it.
- **The tongue** filled the mouth like a dome that is split along its middle, a heart to whoever looks in. It lies lower, with room beside it, and is round, with a shallow furrow that ends before the tip.
- **The corner of the mouth.** The red of a thin old lip turned inside out there, also at rest, and its dark lining lay before the skin. `tuck` in `src/head/base/face.ts` puts it back behind the skin.

`tools/faces/through.ts` judges it as somebody who looks at the face would: rays go through the mouth from five sides, and one that meets a tooth, a gum, the tongue or the lining before skin that faces the eye has gone through a face with a hole.
Each half of the mouth is judged from the front and from its own side, for from the other one a tooth is rightly seen before the skin beyond the corner.
`node tools/faces/mouths.ts 48 <part/of>` counts it.

| in how many mouths, and how far at the worst | 48 women, before | 48 women, now | 48 men, before | 48 men, now |
| --- | --- | --- | --- | --- |
| smile, half | 1, 0.2 mm | 0 | 0 | 0 |
| smile, full | 12, 1.8 mm | 0 | 4, 1.1 mm | 0 |
| grin, half | 6, 1.5 mm | 0 | 0 | 0 |
| grin, full | 27, 4.0 mm | 0 | 9, 2.9 mm | 0 |
| laugh, half | 10, 2.5 mm | 0 | 0 | 0 |
| laugh, full | 24, 4.0 mm | 0 | 10, 4.0 mm | 0 |
| any two at full strength | 47, 4.0 mm | 3, 2.6 mm | 37, 4.0 mm | 0 |

In all the others (calm, attention, doubt, worry, tired) nothing came through before either.
Two at full strength is more than a face ever does, for one goes down while the other comes up.
In the three women who are left it is a strip of 0.5 to 2 mm² at the edge of a lip.
Followed through the real change from one expression to the other, both ways, no tooth shows in them, and of the wall of the mouth at most 0.31 mm² in one, for a moment.
Setting the rows farther back for it moved the teeth of nearly everybody by up to 2.8 mm, so the fit stays as it is.

### On the page

The page moves a face on the processor, in the same buffer as the lids.
`muscles` in `src/head/base/muscles.ts` cuts the moves that the expressions use out of the model once for everybody, and `src/render/faced.ts` adds them up for one person, together with the lining and the normals.
Brows, beard, moustache, lashes and what lies on the lids go with the skin at the root of each hair; only the jaw carries the lower teeth and the tongue.
Whoever shows nothing has none of it: no table, no fitted mouth and no work in a picture.
Only the folds are there for everybody: they are terms in the one shader of the skin, at nothing for a face at rest.

A mouth is fitted in the worker, away from the page, once its owner is seen from close by.
It comes after everybody that somebody waits for and before those who are only expected: whom the page has on its bench, and whom `people.prepare` makes ahead.
Another body of the same person needs another mouth, unless the face is at rest by then; the old one goes on until the new one is there.
One that nobody waits for any more, because its owner left or became somebody else, is forgotten before it is made.
Somebody may be made taller while their mouth is on its way.
What grows on the skin still finds its root on the head as it was built, and the mouth is moved to where the lips are now.
The page then finds where every hair of brows, beard and lashes stands on the skin, one part in each picture, and the face starts to move once all of them hang on it.
`node tools/faces/moods-cost.ts` measures all of this.

### Light behind the lips

`src/render/mouth.ts` lights teeth, gums and tongue with one material that knows where the edges of the lips are.
How much of the room a point sees is the share of its view that the opening leaves free, and a lamp reaches it only through that opening.
So the back of the mouth is dark, an upper tooth is brighter at its edge than at the gum, and all of it goes dark when the lips close.
What comes back from the walls is red, and as much as came in: with the lips just parted the molars disappear.
The fold in which the lips end is finer than the map of shadows, so `src/skin/paint.ts` paints its shade.
Teeth have a wet shine, a warm neck and an edge that lets some light through.

Nobody sees any of it while the lips are shut, so it is not drawn then: its 7,480 triangles come with the first gap between the lips.
All mouths share that one material, and each part tells it about the lips of its owner.
Its program is made after the mouth has come and before the face starts to move, or the first smile would wait for it.

## Eight expressions

`src/head/moods.ts` holds them as amounts of the moves that the model knows: at ease, a light smile, an open smile, a laugh, attention, doubt, worry and tiredness.
Each lies over the rest of its owner, so a mouth that is level or not at rest stays so in a smile, and nothing is drawn from the seed again.
In all smiles the cheek and the lower lid come with the mouth, or it would be a mask.
All eight do a little more on one side than on the other, doubt most of all.

Lids, eyes, head and skin take part as well.
A tired lid comes down to rest on the pupil, by a share of how far it stands open in this person: the eye looks low as well, so no white shows under the iris.
Counted past the skin that hangs in front of the eye, 45 % of the pupil stays in sight in the middle of 96 people and 70 % at the most (`tools/faces/eyes.ts`).
In 67 of them one eye shows less than half.
Heavy lids stop earlier, so that each eye still shows a quarter of what it shows at rest (`src/head/base/pupils.ts`): that holds back 11 of the 96, all men of 60 and more, by 1 to 25 % of the way.
In worry and doubt it is the brow that comes down, and with it the skin over the eye.
Under a heavy lid it stops where worry still leaves 83 % of what this pupil shows at rest, and doubt 66 %: where there is room the brow goes all of its way.
The tips of the lashes go down with the fold that comes over them.
In a blink the upper lid goes with the lower one of the same eye, wherever cheek and lid muscle have taken that, so each eye shuts in a laugh and none goes through in doubt.
Light falls on the skin where lid and expression have taken it together: with the turns of the two simply added, a shut lid in doubt faced inwards and looked like a hole.
A doubtful eye goes aside unless there is a finger to follow, and the head tilts while the eyes stay on what they look at.
The skin folds across the forehead, between the brows, beside the eyes and from the nose to the mouth by a number of its own, apart from the age: `folds` in `src/render/skin.ts`.
Young skin folds less deeply than old skin, and what the years have folded stays.

`src/head/acting.ts` takes a face from one expression to the next:

- The brow and the eye begin, the cheek follows, then the corners of the mouth, and the jaw comes last.
- A smile needs 0.60 s and its two sides differ by 0.17 s, a brow 0.74 s and 0.07 s. These were measured on people (Schmidt, Bhattacharya and Denlinger 2009, in [SOURCES.md](SOURCES.md)). The order was set by eye.
- Every move sets off and arrives with the least jerk, and one that is called back half-way goes on from where it is, as fast as it was.
- A blink falls into the turn of the eyes, or hides half of the other changes.
- What is held gives a little of itself back and stirs by less than three hundredths.

The lighter versions and the crowd rest their faces.
Whoever becomes less than 560 pixels tall lets go of the expression over half a second, and takes it up again above 620, so the change of version shows no jump.

`node tools/faces/moods.ts` takes pictures of them on our page, `node tools/faces/film.ts` films a face that goes from one to the next at sixty pictures a second, and `node tools/faces/moods-cost.ts` says what it costs.

## On the body

`src/person/whole.ts` builds one person from the learned body and this head, off the main thread.
The head stands on the joint of the body and its crown at the stature.
Body and head stay two meshes that share a ring of 24 points; the ring has the same place, bones, folds, normal and colour on both sides.
Below the jaw the skin of the head lies on the neck of the body: each of its 2,529 points follows a few points of the body, wholly at the ring and not at all under the jaw.
The learned body has a thinner neck than people of the same size, so the neck is widened to the girth that was asked.
Over 120 people: no hole, no gap, no colour step, no edge folded back, and with the head turned 60 degrees the worst edge near the neck grows to twice its length.

Hair, brows and lashes grow on the finished person, in the same worker, so they follow the skull as it is worn.
The brow line comes from five landmarks of the head, and the lashes learn the same six shapes as the lids.
The light is the one of `docs/light.md`; it gets the skull and the neck of each head through `skullOf`, for the shade under the jaw.
On the lower lip the model has a row of points only every 4 mm, and light broke at each row.
`roundLip` draws one slope across the lip instead; how steep it is was set by eye.

The face keeps the size the model gives it, times how much larger than usual this person's skull is; a face follows 0.7 of that, the slope of face length, cheek width and pupil distance on head size in ANSUR II (0.57 to 0.89).
The skull of the model is short, so `src/head/base/own.ts` raises it above the brows (6.2 mm in women, 8 in men) and pushes the back out behind the ears (2.2 and 4.6 mm).

| millimetres, 60 women / 60 men of 20 to 40, unscaled | before | now | measured people |
| --- | --- | --- | --- |
| top of the head over the middle of the ear, against the tragion of ANSUR II | 120.5 / 124.5 | 126.7 / 132.5 | 126.5 / 131.1 |
| glabella to the back of the head, ANSUR II | 187.6 / 194.9 | 189.8 / 199.5 | 189.8 / 199.5 |
| breadth above the ears, ANSUR II | 149.1 / 155.2 | 149.1 / 155.2 | 147.8 / 154.3 |
| top of the head to the chin, ANSUR 1988 | 206.4 / 217.4 | 212.6 / 225.4 | 217.6 / 232.0 |
| root of the nose to the top of the head, ANSUR 1988 | 97.4 / 101.4 | 103.6 / 109.4 | 105.3 / 112.0 |

What still lacks from top to chin is mostly face, about 3 to 4 mm between the root of the nose and the chin.
The lids of the model meet 3 mm before the inner corner of the eye, which made every eye short. The slit now ends 33.1 mm apart in women and 33.7 in men, where 39.6 and 41.2 was, and the table has 32.3 and 32.9.

## Somebody in there

`src/head/gaze.ts` decides where the person looks and when they blink, from the seed alone; `src/viewer/person/actor.ts` carries it to the person on the stage, and the neck takes the turn of the head.
The eyes jump and rest, the head comes after them, and while the head turns the eyes hold their place.
On the face tab one finger on the picture is looked at; two fingers turn and zoom.
The clock runs in fixed steps, so the same seed gives the same looks and blinks at any frame rate.
The lids move by six shapes made once per person after the person is on screen.

## Open

- No phone has been measured.
- Children: only adults here.

## Judged: tag face-base-1

Two fresh critics, each blind to which sheet was which, compared twelve heads of this proof with the same twelve people of tag `face-3`, same skin and light.
The first chose the proof with 96% confidence, 6/10 against 3/10, and read fear in two heads; the opening of the eyes was corrected after that.
The second chose it with 95%, 6/10 against 2.5/10, read nobody as angry or afraid (two stern, one wary) and guessed the sex of all twelve.
Both name what still gives it away: brows like loose wires, soft cheeks shared by all twelve, age that is only drawn on the skin.

## Judged: tag face-base-2

One fresh critic, blind to which sheet was which, compared the twelve people of this tag with those of `face-base-1`.
It chose this tag with 85% confidence, 5.5/10 against 4/10.
Do they look like twelve unrelated people? "Cousins, not strangers", against "one large family" before: width, cheeks, jaw and age now differ, while skull, ears, spacing of the eyes and the line of the mouth still look shared.
How old is each one? The guesses miss the true age by 5 years on average (11 at worst), against 16 (30 at worst) before.
Sex was read right in eleven of twelve; the woman of 51 was taken for a man, without certainty.
Worst first, what gives it away: brows and lashes, eyes without a bright glint and with too vivid a blue, pores that are the same everywhere, one straight closed mouth for everybody, one skull and neck for everybody.

## Judged: ages of the young

Twelve people of 20 to 30 with a cap over the hair, one picture at a time, three fresh judges, none of the twelve in the fit.
The guesses miss the true age by 4.1 years on average, the oldest guess is 37, and the sex was read right 36 times of 36.
On 96 other heads of 24 years the step before the last brought the mean guess from 30.8 to 28.8 years and the oldest from 51 to 39.
The women with a heavy lower cheek still read about ten years too old.
These pictures come from our Node renderer, not from the page with its real skin.
