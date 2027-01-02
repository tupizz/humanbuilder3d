# Hair, brows, lashes and beard

Everything grows from the person record in `src/hair` as strands: a line of points from the root, a width and a column of one small texture.
The texture itself is baked from locks of our own strands. No scan, photo or ready-made asset is used.

## From the record to the picture

1. `styles.ts` lists the cuts people wear now, as numbers: lengths on top, at the sides and low at the back, fade, parting, bangs, the line where the ends are cut, layers, how much the ends break up, and the tie. `READY` holds the ones a person gets without asking; the rest, and full beard, moustache and goatee, only come when asked for. A cut may name the `heaviest` body mass index it is drawn for: 20 for box braids and locs, because on broader shoulders they were not judged yet.
   `spec.ts` draws the kind of hair, cut, colour, density and loss from the seed, sex and age. The skin only makes a drawn blond, red or light brown rare on dark skin; a colour that is asked for is always given.
2. `places.ts` finds the places on the head. It is the one file to change when the head is built another way.
3. `scalp.ts` holds the maps of the scalp: hairline, density, length, parting, whorl and combing.
4. `grow.ts` lays the locks: cut, hanging, coiled, tied or wound in a bun, braided, braided on the skin, locs, shaved and bald. `facial.ts` does brows, lashes and beard.
5. `surface.ts` keeps them out of skin, ears, neck and shoulders with a grid of distances to the skin.
6. `geometry.ts` turns strands into ribbons and measures how deep each point lies in the hair, which gives the shade inside the mass.
7. `src/render/hair.ts` draws them, and `src/hair/skin.ts` darkens the skin at the roots. It is given the strands, so the hair of a person grows before the skin is painted (`painted` in `src/person/whole.ts`).

## Cuts

`hr.style` in the address, or `hair.style` in the record, asks for one by name; without it the seed picks one that suits the curl, the sex, the age and the length that was asked for.
Only finished cuts are picked that way; where hair of that kind has none of that length, the finished cut nearest in length is taken.
A shaved head is the exception: whoever asks for `shaved` gets `buzz`, finished or not.
To add a cut, add a row to `src/hair/styles.ts` and look at it with `node tools/hair-preview.ts --query "s=3&sx=1&hr.type=wavy&hr.style=quiff"`.

`hr.loss`, or `hair.loss`, asks for how much hair is lost: `none`, `temples` (bare temples), `crown` (the crown thin as well) or `ring` (only the ring at the sides).
It then holds at every age. Women thin evenly over the top, so for them every value but `none` means that.
Without it the seed draws the loss from how often it was counted at that age and origin (docs/SOURCES.md).
White hairs, and the thin top of women, start at an age of each person's own and spread from there a little every year.

| Length | Cuts |
| --- | --- |
| shaved | buzz |
| short | crewcut, crop, brushed, sidepart, slickback, quiff, curlytop, coilfade, pixie, bixie, curlycrop, coils |
| medium | curtains, flow, bob, frenchbob, lob, shag, rounded, afro |
| long | long, layers, longbangs, wolf, bigafro |
| tied | ponytail, hightail, bun, puff |
| braids, locs | boxbraids, cornrows, locs, twists |

## Two heads with one cut

Twelve numbers in `person.traits.hair` vary a cut.
`hairSpec` turns those the cut can show into places and sizes (`hairTraitsOf` says which), and `grow.ts` adds them to what the seed draws.
At zero nothing is added, and a file of version 1 grows every hair where it always did: `src/hair/traits.test.ts` compares nine cuts point by point.
A number that the cut cannot show is at rest here (`shownIn`), and so is one nearer to 0 than half a step of 0.01.

`owned` is hair with any number that is not at rest, and it is drawn with more care at the forehead and the ends.
Where the parting lies does not count, so a rounded file or another sex never turns it on or off.

`draw: 2` makes owned hair `steady`: every lock takes its chance from a draw of its own (`dealt`).
With one draw for all, a lock that was left out at some step of a slider dealt all that follow anew, and the hair flickered under the finger.
Files of version 2 without `draw` keep the one draw and the way each lock was laid, since a lock that jumps would be another person's.
The skin under it may still be mended, and the hair goes along with it.

- `part` and `partAngle` move and slant the line of the parting, and the combing goes with it.
- `volumeTop`, `volumeSides` and `volumeBack` raise or press the hair in one region and leave the other two.
- `fall`, `layering` and `clumps` go by tuft. The head has about 70 of them, and their borders wander. The locks of one tuft share how heavy they fall and how short they are, so neighbors agree and the next tuft differs.
- `taper` and `tips` shape the ends.

The bob used to end in square blocks.
Its locks were wide, and all of them stopped along one line.
With traits each wide lock at the edge becomes two slimmer ones of unequal length, those that lie under end before those above, and a lock that the collar would bend aside hangs on straight until it would touch.

Short hair combed to both sides of a parting left a bare triangle where the line meets the forehead.
`fronted` lays fine locks there, some of which start beyond the line.

## Why ribbons of locks

Three ways were built on the same three heads: ribbons that carry a texture of a lock, ribbons that are each a single hair, and shells (copies of the scalp one over another).

![From behind: ribbons of locks, single hairs with as many triangles, single hairs with eight or nine times as many](hair-methods.png)

Triangles and memory below are of the first comparison, in the page, with brows, lashes and beard.

| | Man, short | Woman, long | Coils, short | What was seen |
| --- | --- | --- | --- | --- |
| Lock ribbons | 39,000, 6.1 MB | 50,000, 5.7 MB | 41,000, 5.9 MB | a body of hair, with a broken outline |
| Single hairs, as many triangles | 39,000, 6.1 MB | 48,000, 5.5 MB | 39,000, 5.7 MB | the scalp shows through; long hair is a veil |
| Single hairs, twelve to a lock | 244,000, 36.6 MB | 384,000, 40.9 MB | 421,000, 61.8 MB | still a veil: each hair is far thinner than a pixel |
| Shells | 45,000, 11.9 MB | 38,000, 10.0 MB | 37,000, 10.1 MB | felt; cannot fall, part or hang |

Drawing took between 0.7 and 2 ms a picture for all of them, no more apart than the same bald head drawn twice (0.8 to 1.5 ms), so time did not decide.
The Mac was shared with other work, and no phone was measured.
The lock ribbons were kept and the other two deleted.

## Drawing without sorting

- A ribbon turns to the camera and is never drawn thinner than 0.62 of a pixel; what it gains in width it loses in coverage.
- Coverage of locks, braids, lashes and beard hairs picks samples of the pixel (alpha to coverage), so they need no sorting. A fine grain keeps what covers less than one sample of four. It fades out towards full coverage: there it only took a sample away, and a pale shirt behind long hair came through as rows of dots.
- The gaps between the hairs of a lock are closed from a coarser picture of it (`CLOSED` in `far.ts`), whose level the shader works out from the width of the lock. Left to the card it went by the length, where the picture is hardly made smaller, and wider gaps stayed open as rows of dashes.
- Stubble, brows and the single hairs of the head cover too little for that: the grain showed as a grid on a shaved head and as a dotted line along a loose hair. They are blended, write no depth and are not sorted either, since faint layers of one colour look the same in any order. `ribbons` keeps them together in the list (`ropes`, `stubble`, `singles`), and a part that has both kinds is drawn as groups with two materials.
- The coverage of locks is made firmer, that of stubble is not. Firmer, only the peaks were left of stubs that run together from afar, and a shaved head turned paler and dotted with distance.
- The material leaves the alpha of the canvas alone. Without that the page behind shines through every partly covered pixel.
- The indices are ordered so that any start of the list is an even choice of the locks. From afar only a part is drawn, wider: about a quarter with the whole person on a phone (some 11,000 triangles against the 6,000 aimed at, because fewer let the scalp through), and three in a hundred far away in place of a cap.
- Lashes and beard thin out from afar by rules of their own in `src/hair/far.ts`, all their hairs growing wider and fewer together. A beard may hardly widen up to a portrait: its locks would look like grains of rice. Stubble is always drawn whole: holes in it look like spots.
- The lashes learn the poses of the lids once (`blink`) and move with them.
- Seen from a lamp a ribbon keeps its own width. Widened to a pixel there, every lock would count as thin air and throw no shadow.
- Braids and locs come first in that list and are always drawn, at their own width: a lost lock closes up behind its neighbours, a lost braid leaves a bare row.
- Under long and tied hair the list starts with the locks that cover the head by themselves: each next one is the one furthest from all before it (`covering` in `geometry.ts`). Picked by chance, the quarter that is drawn from afar left black slits.
- Under short and medium hair the list starts with the locks that hide most of it (`hiding.ts`).
  The head is parted into cells of some 4 mm as seen from its middle, and each next lock is the one that hides most skin that still shows, for the triangles it takes.
  Three tenths of the triangles still go to locks as they come: without them the head was a smooth cap.
  All by chance, a person a few metres away had dark slits as long as a finger where the hair runs apart, behind the ear and at the temples.
  The furthest from all before it was no better under curls down to the neck: they parted at the back of the head.
  Only the order changes, so close up every lock is the same.
- Locks that hang over an ear are moved to where any start of the list hides as much of the ear as all of them do (`sheltered` in `shelter.ts`). Left to chance, the first of them could come after an eighth of the list, and on a screen with one pixel to a point the start of the site draws no more than that: the ear stood out of a bob that covers it close up. Only the order changes, so close up every lock is the same.
- Long hair comes to lie on whatever is under it, skin or shirt. What grows in front, and the lower layers of the sides, goes before the shoulders; the upper layer goes down the back in the full width of the head and narrows to a V. A lock that would end on top of the shoulder is left out.
- A lock thins out over a set length before its tip (`ends` of a strand): one to three centimetres on a bob, whatever the length of the hair. Stretched with the lock, as the texture has it, that would be a third of the hair, and the end of a bob would be a grey comb.
- Brows have a rule of their own (`src/hair/far.ts`): their hairs are thinner than a pixel in a portrait, so fewer and wider ones are drawn from there on. All of them drawn faintly look like a pencil line.
- The light follows three paths through a hair, plus what has crossed many hairs. `tools/hair-render.ts` holds the same formulas for Node: change both together.
- Lamps, windows, curve and lens come from `src/render/light.ts`, on the page and in Node. `hairObject` takes the `Skull` of the head, or the lamp behind a person shines through it.
- A point that is seen has little hair before it, whatever the grid says. `before` takes most of that away, and without it the median of black hair is L* 2 to 4 and the head is a cut-out.
- Locks are rolled about their own axis (`ROLL`). Two ribbons that both face the camera would cross at a square cut; rolled, one comes out of the other along a wedge. Near the root they lie flat, or one edge sinks into the skin.
- `glossOf` and `floorOf` in `color.ts` say how much a part shines and how dark it may get. Brows, lashes and beard take the shadow of chin and fringe, the hair of the head shades itself.
- Long curls lie straight over the head and open into springs from the eyes down. The turns are painted, not modelled: two columns of the atlas hold a spring wound either way (`ringlet`, `mirrored`). Bent out of points, a spring showed corners unless it had eighteen a turn.
  `phase` says where the tip of a spring sits in its column. Neighbours take nearly the same one and so wind together; each at random, they hid one another's turns and looked like feathers. The narrower the spring, the tighter it winds (`spring` in `geometry.ts`), so its end is a small curl and not a blade.
- A lock seen along its length (`ALONG`) turns away from the hair instead of to the camera, or it would stand up as a card.
- Part of the shine takes the colour of the hair (`TINT`). White shine alone put a grey film on red and brown.
- The locks of a short cut seen from afar keep their own width at the ends and grow fainter there (`softEnds` in `far.ts`). Widened like the rest, a fringe turned into teeth.
- The locks of longer hair grow firmer as fewer of them are drawn (`firmAt` in `far.ts`). Of ten layers close by the last holes close up; of the two that are left from afar they lined up as bright dots before a pale shirt.
- A lock that hangs by itself before all others, with a slit of more than 25 mm behind it, is left out (`closed` in `grow.ts`). A smaller slit is filled by `mended`. While any millimetre counted, the whole front of the hair could go for it, and an ear lay bare on one side.
- No lock of long hair starts in front of the ear, where the hairline has its lowest corner (`whisker` in `scalp.ts`): the few that did stood off by themselves and left a step at the temple. A twist that ends alone over the forehead is left out too.
- Light takes the direction of a lock softened over two centimetres and laid along the surface of the hair (`SOFT`, `LIES` in `geometry.ts`), so the shine is one band and not a patch for each lock. Ends shine less than roots (`WORN`).
- Long hair hangs in two places at once, over the head and before the shoulders, and both have to look like one head of hair. The depth of a point is a straight line from its inner side to its outer one, and over the head most of that line is the skull: a sun from the side was told that 36 % of it arrives where 77 % does, while the locks before the shoulders were told 94 % for 87 %. `loose` in `geometry.ts` puts most of the fall (`SHELL`) on every side that looks out and leaves some hair before the outermost locks (`LEFT`), fitted to the shadow traced from the lamp. It changes numbers in the geometry and costs the graphics card nothing. Above the middle of the head (`TOP`) it is left out: the band of the shine runs there, and more contrast made single pixels blink as the head turns.
- The grid of distances that keeps long hair out of the body goes as far back as that body does. It used to end 24 cm behind the head, and on a back bent by age the hair fell through the shirt from there on.
- Such hair also loses its shine from the ear to the chin (`AGED` and `AGES` in `geometry.ts`), counted in centimetres from the root, so the short hair beside the parting keeps it. They lie on the chest at one slant, so all of a lock was in the band of the shine at once and turned grey.
- Locs and twists have a column each: a loc is felt with an uneven edge and no visible winding, a twist is two strands wound evenly. Both keep their width to a round tip (`blunt` in `geometry.ts`) and start thin at the skin. Under braids and long locs the scalp is tinted less, so the partings keep the tone of the skin.
- Fine hairs at the temple of hair that falls grow the way of the sideburn, down and a little back (`BURNS` in `grow.ts`), and the first of them are the finest. Combed with the rest they lay across the cheek like scratches. One that would end on bare skin is left out.
- The outer side of combed hair is square to the lock (`combed` in `geometry.ts`). Where many locks start, as at the whorl, the hair gets thinner along them, and turned that way they lay in a dark patch of their own.
- Long hair that slides off the shoulder to the back comes straight at someone behind it, so slits open there: `mended` lays locks between, and takes out one that folds over the shoulder.
- A longer beard is made of bunches of a few hairs that start and end at different heights, with skin between them (`whisker` in `atlas.ts`). The locks of the head are filled in, and each one of a beard was a leaf with a shade and a direction of its own. Neighbours turn aside together.
- The tone painted under a beard ends before its last hairs do. As wide as they are, it was a dark smear on the cheek.
- The tone of the scalp goes only as far as hair that really grew (`standing` in `skin.ts`): for each point it adds up the hair within 8 mm, and the tone is full where that would hide the skin twice over (`HIDES`). It used to follow the map of the hairline alone. On hair that is tied back it was full 7 to 9 mm behind the line, where hair hid 7 to 40 % of the skin, and began 5 mm before it: a smear on the forehead with an edge of its own. Over the ear of a short cut the hairs are thin and many and count up to four times (`clipped`), as those of a sideburn and of the nape do: without that a V of bare skin opened there. Shaved and bald heads and the skin between cornrows keep the map, because there the tone stands for the stubble itself.
- Between the first single hairs of tied hair and its first locks lie more single hairs (`hair.between` in `grow.ts`), closer and thicker on the way in, so the line dissolves in hairs and not in a shade.
- So does the tone beside a bare crown. It comes up over some five centimetres, by how full the hair stands around each point (`amid` in `skin.ts`). Taken from the point alone it rose within one triangle of the head, and the edge was a line with teeth.
- The parting is made of patches of cut hair whose picture has the roots scattered over its first third. Each has to start at the start of the picture: cut off inside it, a patch begins as a straight edge, and together they were steps. They also start narrow.
- A parting closes over its last three centimetres towards the forehead, or towards the bangs (`shut` in `scalp.ts`). It used to keep its width up to its end, and from the front that end was a spot of bare skin the size of a nail. The hair that closes it is laid last and with a draw of its own (`shutting` in `grow.ts`, and the last roots of `growRopes`): drawn with the rest, it moved the locks at the side of the face, and an ear lay bare. The distance is counted along the line, because on top of the head `inside` falls once more.
- What the gaps between that hair show is painted in the tone of the hair round them as it is lit (`lit` in `skin.ts`). In the shade of the hair, as everywhere else beneath it, they were dark patches 16 L* deep on the line, and left bare they were spots of skin. Lit, it takes the colour of the hair again, for the evened tone was a cold grey on it; black hair, bangs parted like a curtain and curls get less of that light (`lift`), because the hair over the line is dark there. Hair too short to be laid over the line (`closes` in `grow.ts`: side partings and curtains) leaves it open up to the forehead, where paint alone was a smudge, and only the gaps between the locks beside it are lit like that.
- Behind those three centimetres the skin used to stay bare for a centimetre to both sides of the line, and it shone through the thin hair there. From the front one saw a short, wide piece of it, like a bald spot. In straight and wavy hair with a draw for each lock the line is now closed a little more than half way in paint all along (`LINED` in `skin.ts`). At 0.45 the wide piece could still be made out, and at 0.75 the line itself began to go. No lock moves. Older files keep the paint they had.
- Long locs and braids get the same, and more of them wherever the skin beside the parting is not covered. That costs 5 % more triangles on braids and 8 % on locs, the mean of four heads each. No light stripe is painted along their parting any more.
- What they are laid on has the collar as it is drawn (`collar` of `Ground`): the band lies 3 mm over the cloth, and left out, ropes ran inside it and came out of the shirt further down. Loose hair still falls over the plain cloth. In the grid the band led every long lock another way: tips behind the shoulder, holes beside the ear, a loose lock on the neck. The grid of distances has cells of 8 mm and cannot tell the gap between neck and collar, so each long rope is laid on the triangles themselves at the end (`closeTo` in `surface.ts`, `draped` in `grow.ts`): what would enter the cloth is lifted out of it and carries the rest along, and a rope that has fallen in behind the collar, or is wedged where the collar stands on the shoulder, ends there. So does one that would turn by more than 40° within 16 mm (`unhooked`), which lay on the shoulder like a hook. That takes about 40 ms for a head of ropes and nothing for other hair.
- On a shaved head `shavedShare` gives both the stubs and the tint of the skin, by the true distance to the hairline.
- Under white hair the skin is painted lighter than white where the hair covers it well. White hairs hand light on to each other, which the lamps of the scene do not know; without it every gap was a brown hole.
- The blue of both pigments is weaker than published. The curve takes blue away first, and pale hair went olive.
- Hair drawn up from the nape loses up to 0.7 of its shine there (`NAPE` in `build.ts`). It lies at one slant, all of it in the band of the shine at once, and from the side of the lamp brown hair looked nearly white. It is a number in the geometry, as for loose hair, and costs the graphics card nothing. What hangs from the tie keeps its shine.

## Bytes on the graphics card

A point of hair takes 56 bytes. With 32 bits for every number it would take 100.
`src/render/ribboned.ts` writes the lists and has the few lines of shader that read them back. `src/hair` still makes full numbers, and what is worked out on the CPU goes on with those.

| List | Bytes | How it lies |
| --- | --- | --- |
| position | 12 | 32 bits: hair that lies on skin or on a shirt is moved by the CPU |
| way of the hair | 8 | 16 bits; the lashes keep 32 (12 bytes), because the CPU turns them with every blink |
| way out, random number | 8 | 16 bits |
| half width, column, place, share of the length | 8 | 16 bits, with a scale of its own for each mesh |
| hair crossed, shine lost | 8 | 16 bits, with a scale for each mesh, and the rest of the random number |
| bones and shares | 12 | `boned`, as for skin and clothes |

- Half a hair is 0.06 mm wide on a brow and 10 mm on a lock that is tied up, and a spring winds through its picture up to 26 times. One scale for all would be too coarse for a brow, so each mesh has its own. It is a value of the material and no other shader.
- A hair draws its roll, its white and its grain from the last digits of its random number (times 43.7, 7.31 and 97.31). In 16 bits alone, 319 of 945,001 hairs on 85 heads would change their roll and 655 their grain. What rounding leaves lies in the fourth place of `depth`, which is free otherwise, and none changes.
- The way of the hair is three wide in the shader for every part. Four wide, a beard could not share the vertex shader of the lashes, and the page would compile one more.
- `node tools/hair-lists.ts` tells the range of every number on those 85 heads and how far it lies from the full one: a five hundredth of a degree, 0.16 thousandths of a millimetre in width, and a fifth of a row of the picture at most.
- `node tools/bones/card.ts <folder> <commit>` counts bytes and programs on the card and takes the pictures (`locks`, `coils`, `faces`), in WebGPU and in WebGL 2.

## Measured in the page

One run just before `hair-3`, WebGPU, a head 390 by 440 points at two pixels a point, on a Mac loaded with other work.
Triangles count brows, lashes and beard. Memory is from when every number had 32 bits. Flicker is the error against the finer picture that changes from one frame to the next, as a share of full white; motion is what truly changes between two finer pictures.

| | Triangles | Memory | Growth, median (least) | Drawing, with hair / bald | Flicker / motion | Pixels that jump by more than 0.15 |
| --- | --- | --- | --- | --- | --- | --- |
| Man, short | 48,700 | 7.2 MB | 315 (275) ms | 0.6 / 0.4 ms | 0.035 / 0.033 | 3.4 % |
| Woman, long | 56,900 | 6.5 MB | 263 (221) ms | 0.9 / 0.5 ms | 0.030 / 0.038 | 2.6 % |
| Coils, short | 42,400 | 5.7 MB | 96 (94) ms | 0.7 / 0.5 ms | 0.041 / 0.035 | 4.1 % |

Three aims are missed. Triangles are over the 40,000 aimed at for a head close by. They grew by 2,000 to 7,000 since the run before it, probably by the point where the ends of a lock begin, more fine hairs at the hairline, and lashes that keep every point to follow the lids; the shares were not measured.
Growth is over 100 ms but for coils, though it runs in a worker and the load makes the number too high by an unknown amount.
Flicker is not gone: it is as large as the true motion.
A trial in Node on the long hair, two samples each way against six, laid part of it to the grain, which has been halved since.
Wider ribbons and softer texture levels changed almost nothing. What is left comes from having four samples a pixel.

Counted in Node for `hair-13`: short grey curls (`s=106&sx=1&a=51`) 43,800 triangles with brows and lashes, short brown curls (`s=101&sx=0&a=22`) 42,200. Both stay over the 40,000: with fewer points the outline of the curls had corners. With the lining of `hair-16` a shoulder cut has 42,000, a bob 37,600; an afro has 39,500.

## What was filmed for `hair-34`

A dot is a pixel of hair that stands out from the finer picture, as a share of full white; a blink is a dot that is there in one frame of the turn only.
The limit is 0.20, and 0.25 for grey hair.
All films are 1440 by 900 at one pixel a point.

| Cut | WebGPU, standing | WebGPU, turning | WebGL 2, standing | WebGL 2, turning |
| --- | --- | --- | --- | --- |
| box braids | 877e676 | 877e676, no blink above 0.20 | 1fe8f37 | 1fe8f37, no blink above 0.20 |
| locs | 877e676 | 877e676, no blink above 0.20 | 1fe8f37 | not filmed |
| straight, long | 877e676 | 877e676, no blink above 0.20 | 1fe8f37 | not filmed |
| ponytail, bun, rounded | 877e676 | 877e676, no blink above 0.20 | not filmed | not filmed |
| grey afro | 1fe8f37 | 1fe8f37, one blink of 0.206 | 1fe8f37 | 1fe8f37, one blink of 0.225 |
| grey curls, twists | 1fe8f37 | not filmed | 1fe8f37 | not filmed |

Known limit: the grey afro blinks once in a full turn in either mode, accepted under the limit for grey hair.
Dots that stay for more than one frame reach 0.313 on the grey afro, 0.254 on the bun and 0.223 on the box braids.
Every other cut was not filmed for this tag.

## How the edge is checked

`src/hair/edge.test.ts` paints fifteen heads with an even skin and looks at points all over forehead, temples, crown and nape, between the points of the net too.
None may be darker by 4 % or more beyond 4 mm of a hair, and where the tone takes more than 30 % of the light, hair has to hide at least a quarter of the skin within 6 mm.
Distance is taken to the whole strand and not to its root alone: pulled hair starts at the line and covers skin a hand further back.
Of a parting it measures the skin that is seen across it, in the middle and at both ends.

`node tools/hair/partings.ts` counts two more things on people nobody chose, drawn in Node with their clothes on: dark patches on the front of a parting, and ropes that go through the shirt.
A patch is 12 mm2 or more that are 7 L* darker than all that surrounds them and than the bare skin; a gap between two locks beside the line counts too.
The count also tells partings whose front end lies open, so that one fault is not traded for the other.
Behind the closed front it tells how many mm across look more like skin than like hair.
Forty seeds with every rope and a third of the cuts take about a minute, `--every` puts all cuts on them, and `--query` measures one person.
`tools/hair/partings.test.ts` holds eight people to the same measure.

`node tools/hair/ears.ts` counts how far bare skin reaches up past the hairline over the ear, on men and women in the short and medium cuts; from 10 mm on it looks like a gap in the hair.
`tools/hair/ears.test.ts` holds two people to it.

## Movement

Hair follows the head, and what hangs below the chin follows neck and chest.
Hair that swings is not built. Its place is ready: `hair.w` is the share of the length from root to tip, 0 at the skin and 1 at the end, on every vertex.

## Tools

- `node tools/hair-preview.ts --query "s=4&sx=0&hr.length=long" --views head:0,crown:180` draws in Node in a few seconds.
- `node tools/hair/cracks.ts --seeds 72` counts dark slits in short and medium hair in about a minute, on people nobody chose, from six sides, at the size a person has on a page.
  With `--whole` it draws every lock at that size, which tells the slits that come from leaving locks out from all others.
- `node tools/hair-shots.ts twelve` takes a sheet in the page; the sheets are listed in `tools/hair-sets.ts`. Add `--gl` for WebGL2.
- `node tools/hair-shots.ts numbers` measures growth, drawing and flicker: the camera turns 0.5 degrees a frame for 60 frames, and each frame is compared with itself drawn three times finer.
