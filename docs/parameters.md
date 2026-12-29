# Options of a person

<!-- Written by tools/library/reference.ts from the code. Change the comments in src and run it again. -->

These are the options of `createPerson`, `people.add` and `people.change`.
All of them are optional.
What you leave out is drawn from the `seed`, with values that go together, so the same options always give the same person.

`describe()` returns this table as plain data, for example to build sliders.

| Option | What it is | Range or values | Unit | Default |
| --- | --- | --- | --- | --- |
| `seed` | Everything left out is drawn from it. | 0 to 4294967295 | whole number | 1, or the next number in `people.add` |
| `sex` | 'female', 'male', or a number between: 0 is female, 1 is male. | 0 to 1 |  | from the seed |
| `age` | Age. Adults only. | 18 to 90 | years | from the seed |
| `height` | Barefoot height. | women 1.4 to 1.92, men 1.5 to 2.08 | m | from the seed |
| `weight` | Weight. Fat and muscle follow from it; give two of weight, fat and muscle at most. | see below | kg | from the seed |
| `fat` | Share of the weight that is fat. | women 0.16 to 0.48, men 0.08 to 0.42 | share | from the seed |
| `muscle` | Fat-free mass index. | women 14 to 19.5, men 17 to 24 | kg/m2 | from the seed |
| `fatPattern` | Where the fat goes: 0 hips and thighs, 1 belly. | 0 to 1 |  | from the seed |
| `proportions.legs` | Larger or smaller legs than people of this size usually have. | -2.5 to 2.5 | standard deviations | from the seed |
| `proportions.arms` | Larger or smaller arms than people of this size usually have. | -2.5 to 2.5 | standard deviations | from the seed |
| `proportions.shoulders` | Larger or smaller shoulders than people of this size usually have. | -1.5 to 1.5 | standard deviations | from the seed |
| `proportions.hips` | Larger or smaller hips than people of this size usually have. | -2.5 to 2.5 | standard deviations | from the seed |
| `proportions.neck` | Larger or smaller neck than people of this size usually have. | -2.5 to 2.5 | standard deviations | from the seed |
| `proportions.hands` | Larger or smaller hands than people of this size usually have. | -2.5 to 2.5 | standard deviations | from the seed |
| `proportions.feet` | Larger or smaller feet than people of this size usually have. | -2.5 to 2.5 | standard deviations | from the seed |
| `proportions.head` | Larger or smaller head than people of this size usually have. | -2.5 to 2.5 | standard deviations | from the seed |
| `skin.melanin` | How dark the skin is. | 0 to 1 |  | from the seed |
| `skin.blood` | How red it is. | 0 to 1 |  | from the seed |
| `skin.tan` | How much sun it had. | 0 to 1 |  | from the seed |
| `skin.freckles` | Kept with the person, but not drawn yet. | 0 to 1 |  | from the seed |
| `origins.europe` | Weight of this group in the blend of face shapes. | 0 or more |  | from the seed |
| `origins.africa` | Weight of this group in the blend of face shapes. | 0 or more |  | from the seed |
| `origins.americas` | Weight of this group in the blend of face shapes. | 0 or more |  | from the seed |
| `origins.eastAsia` | Weight of this group in the blend of face shapes. | 0 or more |  | from the seed |
| `origins.westAsia` | Weight of this group in the blend of face shapes. | 0 or more |  | from the seed |
| `hair.type` | How the hair grows. | `straight`, `wavy`, `curly`, `coily` |  | from the seed |
| `hair.style` | A cut by name. | `buzz`, `crewcut`, `crop`, `brushed`, `sidepart`, `slickback`, `quiff`, `curlytop`, `coilfade`, `pixie`, `bixie`, `curlycrop`, `coils`, `curtains`, `flow`, `mullet`, `bob`, `frenchbob`, `lob`, `shag`, `rounded`, `afro`, `bigafro`, `long`, `layers`, `longbangs`, `wolf`, `ponytail`, `hightail`, `bun`, `puff`, `boxbraids`, `cornrows`, `locs`, `twists` |  | from the seed |
| `hair.length` | A length, when no style is given. | `bald`, `shaved`, `short`, `medium`, `long`, `tied`, `braids`, `locs` |  | from the seed |
| `hair.color` | Color of the hair. | `black`, `darkbrown`, `brown`, `lightbrown`, `blond`, `red`, `gray` |  | from the seed |
| `hair.beard` | Beard, men only. | `none`, `stubble`, `short`, `full`, `mustache`, `goatee` |  | from the seed |
| `hair.loss` | How much hair is lost. Women thin evenly over the top. | `none`, `temples`, `crown`, `ring` |  | from the seed |

A name with a dot is an object inside the options: `skin.melanin` is `{ skin: { melanin: 0.6 } }`.

## Weight, fat and muscle

These three depend on each other, so give two of them at most.
The range of the weight follows from the height and the sex, and `weightLimits(person)` returns it in kilograms.

## Origins

An origin leans the shape of the face and the default skin tone.
Only the proportion between the numbers counts.
`eastAsia` and `americas` use the same face shape.
The faces of two people of the same origin usually differ more than the typical faces of two origins.
To choose the skin tone, use `skin.melanin`.

## Hair styles

These cuts look finished: `crewcut`, `crop`, `brushed`, `sidepart`, `slickback`, `quiff`, `curlytop`, `coilfade`, `pixie`, `curlycrop`, `coils`, `afro`, `bob`, `lob`, `rounded`, `long`, `boxbraids`, `cornrows`, `locs`.
These are experimental, they work and still look rough: `buzz`, `bixie`, `curtains`, `flow`, `mullet`, `frenchbob`, `shag`, `bigafro`, `layers`, `longbangs`, `wolf`, `ponytail`, `hightail`, `bun`, `puff`, `twists`.
