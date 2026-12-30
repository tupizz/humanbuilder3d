# The tone curve

The picture goes through Khronos Neutral with half of its toe, exposure 1.2, in every tab (`src/render/light.ts`, `src/render/stage.ts`).
Five curves were compared on the same four people with the old lamps, reading one spot of the lit cheek and one of the hair in CIE L* and chroma.
AgX, the old curve, washes skin out: chroma 16 on the light cheek and 15 on the darkest, against 31 and 17 with the chosen one.
AgX with more saturation turns brown skin orange (chroma 30 on the second darkest cheek, against 27).
Full Neutral crushes the dark end: the darkest cheek falls from L* 35 to 24 and black hair from 16 to 8, while half the toe keeps 29 and 13.
Without a toe the dark end is lighter still (33 and 17), but the picture turns milky and the darkest skin loses colour (chroma 14).
The final light then keeps 88 % of the colour, because warm light on light skin ran to orange.
The curve was chosen by looking at the sheet; the numbers only describe it.

# The light from behind

Only the key casts a shadow. The rim (`RIM`) has none, because a second shadow map would cost too much, so `src/render/light.ts` tells each material what stands in its way.
`behind` is 1 for the rim and 0 for any other lamp, so that nothing here touches the key.
`blocker` holds a ball for the head and a column for the neck: skin and hair ask it how much of the rim gets past.
`pastTrunk` does the same for the shirt. The trunk is a card in the plane of the shoulders, carried by `spine_03`; it goes on down for ever, and its upper edge climbs from the shoulders to the neck.
What lies in front of the card and looks at the lamp through it gets none, such as the crease between chest and sleeve with a hand at the chin.
The card ends a few centimetres outside the shoulder joint: a wider one also takes the bright outline off the far side of the arm, which the lamp does reach.
Cloth of either garment gets no rim on its inside, nor where a seam bends the shading to the lamp but the cloth itself is turned away.

# The glint in the eyes

An eye mirrors one soft window, for the strongest direct light that reaches it (`src/render/glint.ts`).
Which light that is, and where, how large, what color and how bright its window is, are values that the shader reads, so no program is compiled when a light moves or changes.
The window has to be added after the lights are built, because only then there is a shadow map to ask; `emissiveNode` comes before them, so `WetLightingModel` adds it in `finish`.

The strength of a light at the eyes is its intensity times the luminance of its color, less what distance, cone and the back of the head take away.
A light with 70 % of the strongest one begins to show, and two equal ones show half each, so nothing jumps when one overtakes the other.
The shadow map is read once, 35 cm in front of the eye on the way to the light: a wall hides the light from the whole eye, while the nose or a lock of hair hides it from a point of the eye only.
Shadows in tiles or steps have a node of their own that cannot be asked for another place, so their lights are taken as if nothing stood in the way.

The lids cover what comes from high up, so the window stands nearer to the horizon than its light: the key, 38 degrees up, is mirrored at 24.
The key of the studio is turned in the shader, as in the rest of the picture; turned in JavaScript, 4 points of a close picture were rounded to the next tone.
The rim of the studio leaves no window.
