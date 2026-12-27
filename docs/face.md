# How the face is built

## The choice

The large form is a skull with tissue on it, and the features are curves.

A half head drawn once by hand gives the template.
Every point of it goes through the same steps, in `src/head/form.ts`:

1. Named bone shapes push it: brow ridge, eye socket and rim, temple, cheekbone and arch, the hollow below, jaw angle and border, chin, forehead, back and top of the skull.
2. Soft tissue of a known depth is laid over the bone. The depths at 14 places are those of Brazilian adults, women and men apart, and body fat thickens them.
3. The proportions of the person move it: widths place by place, heights and the midline profile.

The features are rings built from measured landmarks: lid margins and fold, lip borders, nostril rims and the ear outline.
Two levels of subdivision give the surface, and a few correction passes bring the measured distances back to size.

## Kinds, not only sizes

What tells two people apart is mostly a kind of feature.
Each kind is a named value in `src/head/shape.ts` that blends: how the lid folds, the shape of the nose bridge and tip, the fullness of the lips, the chin, the ear lobe, the hollows and fat pads.
Some go together in people, so the seed draws them in groups as well as one by one.

## The road not taken

The first version warped one smooth template onto surface landmarks.
It gave twelve relatives with one skull: a warp moves what is there and adds no bone.

A full anatomy of separate parts, with cartilage, lids and lips modelled apart, was tried once on one man and one woman.
The features read as balls and tubes pushed into the head, and there were no edge loops.
That prototype got little work, so the pictures do not show that it could not be made to work.

## What is measured and what is guessed

The distances of the face come from Brazilian young adults, the head and ear sizes from ANSUR II, and the tissue depths from a Brazilian study.
The amplitude of every bone shape, the kinds of feature and what age does to them are guesses checked by eye.
`docs/SOURCES.md` lists each.
