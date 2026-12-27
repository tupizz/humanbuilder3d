# How the face is built

## The choice

The head is a hybrid, closer to "curves first" than to "anatomy first".
Published measurements place named landmarks, and a smooth warp carries a hand-written half-head cage to them.
The features are rings and curves of that cage: lid margins, lip borders, nostril rims and the ear outline.
Two levels of subdivision give the surface, and a few correction passes bring the measured distances back to size.

## What the pictures showed

`node src/head/preview.ts step1` renders the chosen method into `out/step1-curves-first.png`, one man and one woman.
`out/step1-anatomy-first.png` is the other method on the same two records: skull volumes, forensic tissue depth, then separate cartilage, eyeball, lids and lips.

Anatomy first gave a plausible large form under the skin, but the features read as separate balls and tubes pushed into it.
The brow became one heavy bar, the nose wings became two knobs and the lips had no border.
The surface also had no edge loops, so a template would still have had to be wrapped onto it.

Curves first gave eyelids that meet at real corners, a lip with a border and a nose that is one form.
It also gives the loops around eyes and mouth that animation needs.

## The limits of this comparison

The order asked for was not followed: the chosen method was already being built when the anatomy-first prototype was made.
The prototype got much less work than the chosen method, has no eyes or brows drawn and is lit differently.
The pictures show that the features are easier to control as curves.
They do not show that anatomy first could not reach the same quality with more work.

## The coordinator's hypothesis

The hypothesis was: skull and tissue give the large form and age, named curves give the features.
The second half holds.
The first half was not tested as built: the large form comes from measured surface landmarks, not from a skull with tissue depth over it.
That is why age and body fat are offsets on the surface values today, and skull plus tissue depth remains the better candidate for the fine ageing of milestone 5.
