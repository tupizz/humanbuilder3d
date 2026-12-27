# The tone curve

The picture goes through Khronos Neutral with half of its toe, exposure 1.2, in every tab (`src/render/light.ts`, `src/render/stage.ts`).
Five curves were compared on the same four people with the old lamps, reading one spot of the lit cheek and one of the hair in CIE L* and chroma.
AgX, the old curve, washes skin out: chroma 16 on the light cheek and 15 on the darkest, against 31 and 17 with the chosen one.
AgX with more saturation turns brown skin orange (chroma 30 on the second darkest cheek, against 27).
Full Neutral crushes the dark end: the darkest cheek falls from L* 35 to 24 and black hair from 16 to 8, while half the toe keeps 29 and 13.
Without a toe the dark end is lighter still (33 and 17), but the picture turns milky and the darkest skin loses colour (chroma 14).
The final light then keeps 88 % of the colour, because warm light on light skin ran to orange.
The curve was chosen by looking at the sheet; the numbers only describe it.
