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
| `hair.style` | A cut by name. | `buzz`, `crewcut`, `crop`, `brushed`, `sidepart`, `slickback`, `quiff`, `curlytop`, `coilfade`, `pixie`, `bixie`, `curlycrop`, `coils`, `curtains`, `flow`, `bob`, `frenchbob`, `lob`, `shag`, `rounded`, `afro`, `bigafro`, `long`, `layers`, `longbangs`, `wolf`, `ponytail`, `hightail`, `bun`, `puff`, `boxbraids`, `cornrows`, `locs`, `twists` |  | from the seed |
| `hair.length` | A length, when no style is given. | `bald`, `shaved`, `short`, `medium`, `long`, `tied`, `braids`, `locs` |  | from the seed |
| `hair.color` | Color of the hair. | `black`, `darkbrown`, `brown`, `lightbrown`, `blond`, `red`, `gray` |  | from the seed |
| `hair.beard` | Beard, men only. | `none`, `stubble`, `short`, `full`, `mustache`, `goatee` |  | from the seed |
| `hair.loss` | How much hair is lost. Women thin evenly over the top. | `none`, `temples`, `crown`, `ring` |  | from the seed |
| `hair.part` | Side and place of the parting, in cuts that have one: -1 right, 1 left of the person. | -1 to 1 |  | from the seed |
| `hair.partAngle` | Where the parting runs to: -1 slanting over the head, 1 straight back. | -1 to 1 |  | from the seed |
| `hair.waveSize` | How wide waves, curls and coils are. | -1 to 1 |  | from the seed |
| `hair.waveRate` | How closely waves and curls follow each other. | -1 to 1 |  | from the seed |
| `hair.volumeTop` | How full the hair is on top. | -1 to 1 |  | from the seed |
| `hair.volumeSides` | How full it is at the sides. | -1 to 1 |  | from the seed |
| `hair.volumeBack` | How full it is at the back. | -1 to 1 |  | from the seed |
| `hair.fall` | From light hair that stands off to heavy hair that hangs close. | -1 to 1 |  | from the seed |
| `hair.layering` | How much shorter some groups of locks are than others. | 0 to 1 |  | from the seed |
| `hair.taper` | From locks that end bluntly to locks that run to a point. | -1 to 1 |  | from the seed |
| `hair.tips` | How uneven the ends are. | 0 to 1 |  | from the seed |
| `hair.clumps` | How much neighboring locks hold together. | -1 to 1 |  | from the seed |
| `face.width` | Width of the face at the cheekbones. | -2.5 to 2.5 | standard deviations | from the seed |
| `face.jaw` | Width of the jaw at its corners. | -2.5 to 2.5 | standard deviations | from the seed |
| `face.cheeks` | How far the cheekbones stand out. | -2.5 to 2.5 | standard deviations | from the seed |
| `face.forehead` | How far the forehead stands out. | -2.5 to 2.5 | standard deviations | from the seed |
| `face.noseWidth` | Width of the nose at the nostrils. | -2.5 to 2.5 | standard deviations | from the seed |
| `face.noseProfile` | How far the whole nose stands out. | -2.5 to 2.5 | standard deviations | from the seed |
| `face.eyes` | How wide the eyes are open. | -2.5 to 2.5 | standard deviations | from the seed |
| `face.mouth` | Width of the mouth. | -2.5 to 2.5 | standard deviations | from the seed |
| `face.brows` | Height of the eyebrows. | -2.5 to 2.5 | standard deviations | from the seed |
| `face.browArch` | How high the eyebrows arch. | -2.5 to 2.5 | standard deviations | from the seed |
| `face.eyeSpacing` | Distance between the eyes. | -2.5 to 2.5 | standard deviations | from the seed |
| `face.noseBridge` | How high the bridge of the nose is. | -2.5 to 2.5 | standard deviations | from the seed |
| `face.noseTip` | How far the tip of the nose turns up. | -2.5 to 2.5 | standard deviations | from the seed |
| `face.lips` | How full the lips are. | -2.5 to 2.5 | standard deviations | from the seed |
| `face.chin` | How far the chin stands out. | -2.5 to 2.5 | standard deviations | from the seed |
| `sides.brows` | Which eyebrow sits higher: 1 the left one of the person. | -1 to 1 |  | from the seed |
| `sides.lids` | Which eye is open wider. | -1 to 1 |  | from the seed |
| `sides.smile` | Which corner of the mouth smiles first and more. | -1 to 1 |  | from the seed |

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

These cuts look finished: `crewcut`, `crop`, `brushed`, `sidepart`, `slickback`, `quiff`, `curlytop`, `coilfade`, `pixie`, `curlycrop`, `coils`, `afro`, `bob`, `lob`, `rounded`, `long`, `boxbraids`, `cornrows`, `locs`, `ponytail`, `bun`.
These are experimental, they work and still look rough: `buzz`, `bixie`, `curtains`, `flow`, `frenchbob`, `shag`, `bigafro`, `layers`, `longbangs`, `wolf`, `hightail`, `puff`, `twists`.
