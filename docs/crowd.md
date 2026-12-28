# The far person, for a crowd

One command writes the far version of any number of people: one net for everybody, one small row for each person, and their movement.
It is made for a person up to about 140 px tall on a screen drawn at 3x.
It has no mouth, no ears and no fingers.

```
node tools/crowd/build.ts --seeds 0-199 --out <folder>
node tools/crowd/build.ts --street --out <folder>
node tools/crowd/sheet.ts <folder> <picture.png> 130 9
```

`--street` writes the twenty-four people of `tools/crowd/street.ts`.
`--workers 4` says how many processes share the work.

## The files

| File | What it holds |
| --- | --- |
| `crowd.json` | the counts, the names of bones, zones and paints, and a line for each person |
| `net.bin` | what everybody shares: triangles, zones, bones and their shares |
| `people.bin` | one row of the same length for each person |
| `moves.bin` | the frames of the movements of each person |
| `mhr.txt`, `gnm-head.txt` | the notices that have to travel with the people |

`src/crowd/format.ts` reads and writes all of them and does not need three.js.
All numbers are little-endian.

### `net.bin`

`n` is `points` and `t` is `triangles` in `crowd.json`; `carry` is how many bones carry a point.

1. `t * 3` numbers of 16 bits: the corners of the triangles, seen from outside against the clock.
2. `simple * 3` numbers of 16 bits: the triangles of the simple net, which stands on some of the same points.
3. `n` numbers of 16 bits: the first point that stands at the same place. Points on a border between two zones are doubled, and the two share a normal through this list.
4. `n` bytes: the zone of each point.
5. `n * carry` bytes: the bones of each point, as places in the list `bones`.
6. `n * carry` bytes: the share of each of those bones, out of 255.

### A row of `people.bin`

A row is `row` bytes long, a multiple of four.

1. For each point 8 bytes: x, y and z as signed 16-bit numbers in steps of 1/4096 m, one byte of tone and one byte of room.
2. For each bone its resting place: x, y and z, in the same steps.
3. Three bytes of sRGB for each entry of `paints`: skin, shirt, trousers, shoe, sole, hair.

A tone of 128 is the colour of the zone itself; the tone multiplies the linear colour.
Room is in steps of 2 mm.
On cloth it says how far the cloth stands off the skin, so that a bare shin can be drawn in: move the point by that much against its normal.
On hair it says how far the point stands from the skull along the line from the centre of the skull.

### Zones

| Number | Zone | Colour |
| --- | --- | --- |
| 0 | skin | skin |
| 1 | shirt | shirt |
| 2 | trousers | trousers |
| 3 | shoe | shoe |
| 4 | sole | sole |
| 5 | hair | hair |
| 6 | forearm, from the hem of a short sleeve to the wrist | skin, or the shirt for long sleeves |
| 7 | shin, from just above the knee to the shoe | the trousers, or skin for shorts |

No triangle has two zones.

### Hair and helmets

The hair is part of the same net for everybody, so a crowd at one distance is one draw call.
Where nobody has hair its points lie inside the head, and on a bald head all of them stand at one point.
Draw the material from both sides, because long hair is seen from inside too.

`skull` gives the centre and the three radii of the skull in metres, in the resting frame of the head bone.
At rest the axes of every bone are those of the world, so the frame is only moved to the joint: x to the left of the person, y up, z ahead.
To wear a helmet, take each point of the hair above its rim and move it towards the centre of the skull until its room is 5 mm.

## The skeleton

Metres, y up, the person faces +z and their left is +x; the origin is on the floor between the ankles.
Resting pose: arms held out at about 45 degrees, as the learned body rests, with the hands half closed.
At rest every bone has no turn, whatever way it points.

There are 24 bones: `root`, `pelvis`, `spine_01`, `spine_02`, `spine_03`, `neck_01`, `neck_02`, `head`, and on each side `clavicle`, `upperarm`, `lowerarm`, `hand`, `thigh`, `calf`, `foot`, `ball`.

## Movement

Each person brings its own clips, made on its own body.
A frame holds for each bone 7 signed 16-bit numbers: the turn of the bone in the world as x, y, z, w in steps of 1/32767, and the place of its joint in the world in steps of 1/4096 m.
A point `p` at rest goes to `turn * (p - joint at rest) + place`.
