# The far person, for a crowd

One command writes the far version of any number of people: two nets shared by everybody, one row of the same length for each person, and their movement.
Hair is part of the same net as the body, so a crowd at one distance is one draw call.

```
CROWD_ENGINE=. node tools/crowd/build.ts --seeds 0-199 --out <folder>
CROWD_ENGINE=. node tools/crowd/build.ts --street --out <folder>
node tools/crowd/sheet.ts <folder> <picture.png> 130 9
```

`--street` writes the twenty-four people of `tools/crowd/street.ts`.
`--workers 4` says how many processes share the work.
`--keep <folder>` puts each person there as soon as they are made, and the same command goes on from there after it was stopped.
Empty that folder when the code changed.
The clips need the movement engine: `CROWD_ENGINE` names a folder with a checkout of this repository, and `.` is this one.
The numbers further down were measured with an earlier version of the engine.
Without `CROWD_ENGINE` everybody gets a single clip, `pose`, of one frame.

## What it is good for

- The first net is made for a person up to about 140 pixels tall. Above that, use the reduced version of the person, which has about 11,900 triangles and its hair apart.
- The second net may take over where a person of 1.70 m is 54 pixels tall or less. There 99 of 100 points of the outline are within a pixel of the first net.
- Pixels are those that the screen really has, not the points of CSS.
- The people have no fingers: the hands are half closed, with a thumb and one blunt piece for the other four.
- Somebody who crouches or lifts may be shown as tall as somebody who walks. The front of the shirt hangs in a point between the thighs there, and behind it ends level.
- They are adults of 18 to 90.
- Nobody sits. The movement engine has no sitting yet.
- No phone was measured.

## The files

| File | What it holds |
| --- | --- |
| `crowd.json` | the counts, the names of bones, zones and paints, and a line for each person with their clips |
| `net.bin` | what everybody shares: triangles, zones, bones and their shares |
| `people.bin` | one row of the same length for each person |
| `moves.bin` | the frames of the clips of each person |
| `mhr.txt`, `gnm-head.txt`, `data.txt`, `LICENSE-CMU.txt` | the notices, see below |

`src/crowd/format.ts` reads and writes all of them and does not need three.js.
All numbers are little-endian.

### `net.bin`

The nets stand one after the other, in the order of `nets` in `crowd.json`, from the finest to the simplest.
Each has points of its own.
For a net of `n` points and `t` triangles, with `carry` bones to a point:

1. `t * 3` numbers of 16 bits: the corners of the triangles, seen from outside against the clock.
2. `n` bytes: the zone of each point.
3. `n * carry` bytes: the bones of each point, as places in the list `bones`.
4. `n * carry` bytes: the share of each of those bones, out of 255.
5. One empty byte where the length would be odd.

### A row of `people.bin`

A row is `row` bytes long, a multiple of four.
First come the points of each net, in the same order.
For a net of `n` points:

1. `n` times 8 bytes: x, y and z as signed 16-bit numbers in steps of 1/4096 m, one byte of tone and one byte of room.
2. `n` times 2 bytes: the way the surface faces, folded onto a square. `unfold` in `src/crowd/format.ts` opens it.
3. Empty bytes up to a multiple of four.

Then, once for the person:

1. For each bone its resting place: x, y and z, in the same steps of 1/4096 m.
2. Three bytes of sRGB for each entry of `paints`: skin, shirt, trousers, shoe, sole, hair, lips, eyes, brows.

A tone of 128 is the color of the zone itself; the tone multiplies the linear color.
Room is in steps of 2 mm.
On cloth it says how far the cloth stands off the skin, so that a bare shin can be drawn in: move the point by that much against the way it faces.
On hair it says how far the point stands from the skull along the line from the center of the skull.

The way a surface faces is taken from the person seen from close by, not from the triangles of the net.
Turn it with the bones as you turn the points, without the shift, and do not work it out again from the triangles: that brings back creases which nobody has.

### Zones

| Number | Zone | Paint |
| --- | --- | --- |
| 0 | skin | skin |
| 1 | shirt | shirt |
| 2 | trousers | trousers |
| 3 | shoe | shoe |
| 4 | sole | sole |
| 5 | hair | hair |
| 6 | forearm, from the hem of a short sleeve to the wrist | skin, or the shirt for long sleeves |
| 7 | shin, from just above the knee to the shoe | the trousers, or skin for shorts |
| 8 | lips | lips |
| 9 | eyes | eyes |
| 10 | brows | brows |

No triangle has two zones: points on a border are doubled.
The second net has no lips, eyes or brows.
Where nobody has hair its points lie inside the head, and on a bald head all of them stand at one point.
Draw the material from both sides, because long hair is seen from inside too.

### Helmets

`skull` gives the center and the three radii of the skull in meters, in the resting frame of the head bone.
At rest the axes of every bone are those of the world, so the frame is only moved to the joint: x to the left of the person, y up, z ahead.
To wear a helmet, take each point of the hair above its rim and move it towards the center of the skull until its room is 5 mm.
Let that fade out over the 45 mm below the rim, going no nearer to the skull than 18 mm at the lower end, or a bob comes out over the brim.
A dome 16 mm wider than the skull all round covered the hair of all twenty-four people of the street that way.
`hair.helmet` and `hair.cap` say for each person whether the hair still looks right after that.

## The skeleton

Meters, y up, the person faces +z and their left is +x; the origin is on the floor between the ankles.
Resting pose: arms held out at about 45 degrees, as the learned body rests, with the hands half closed.
At rest every bone has no turn, whatever way it points.

There are 24 bones, always in the order of `bones` in `crowd.json`: `root`, `pelvis`, `spine_01`, `spine_02`, `spine_03`, `neck_01`, `neck_02`, `head`, and on each side `clavicle`, `upperarm`, `lowerarm`, `hand`, `thigh`, `calf`, `foot`, `ball`, with `_l` or `_r` after the name.
`parents` says for each the place of the bone it hangs from.
The root stays on the floor and carries nothing.

## Movement

Each person brings clips of their own, made on their own body.
Clip `moves[i]` of a person starts at byte `at` of `moves.bin` and has `frames` frames of 24 bones.
A frame holds for each bone 7 signed 16-bit numbers: the turn of the bone in the world as x, y, z, w in steps of 1/32767, and the place of its joint in the world in steps of 1/4096 m.
A point `p` at rest goes to `turn * (p - joint at rest) + place`.

Clips are on the spot, with the sway of the body kept.
Between two frames mix both turns and places and make the turn one long again; turn the sign of one of them first when their product is negative.

- `loops`: after the last frame comes the first again, so frame `i` is at `i / frames * seconds`. In the other clips the last frame is at `seconds`.
- `metres`: ground covered in one turn of the clip.
- `gone`: meters covered at each frame, for the first steps and the stops. In the other clips the ground goes by evenly.
- `left`, `right`: from and to in seconds, when that foot is on the floor.
- `rise`: meters up or down in one turn, on stairs. A turn is two stairs.
- `edge`: meters ahead of the person, at the first frame, where the stair begins on which the left foot lands.
- `box`: what is lifted, with the place of its middle at each frame, seen from the spot of the person.

| Clip | What it is | Comes after | Goes on into |
| --- | --- | --- | --- |
| `stand` | weight on both legs, arms at the sides | itself | itself, `to-other`, `start-left`, `start-right`, `crouch-down`, `lift` |
| `to-other`, `stand-other`, `from-other` | weight on one leg, hands before the body | `stand` | `stand` |
| `walk-slow`, `walk`, `walk-fast`, `run` | gaits | itself | itself |
| `start-left`, `start-right` | first step with that foot | `stand` | `walk` |
| `stop`, `stop-run` | from the gait to standing | `walk`, `run` | `stand` |
| `crouch-down`, `crouch`, `crouch-up` | down, staying there, up | `stand` | `stand` |
| `lift` | a box from the floor | `stand` | its last frame |
| `put-down` | the same backwards | the last frame of `lift` | `stand` |
| `stairs-up`, `stairs-down` | stairs of 17 cm by 29 cm | itself | itself |

After `put-down` the box is yours: it belongs to no clip any more, so keep drawing it where the last frame left it.
Before `lift` the box is yours too: put the person so that `box.places[0]` of their own clip falls on it.
`Player.box` in `src/crowd/play.ts` gives the box in the world at any moment, before, during and after the clips.

Change clips where a loop begins.
All gaits begin as the left foot comes down, so one gait can also be mixed into another at the same share of a turn.
Standing and crouching have 10 frames a second, the others 30.
At 15 frames a second the clips take half the bytes, but on the person measured a planted foot slid 6.0 to 6.8 mm in walking, first steps and stops, where 5 mm is the limit, and a toe sank 8 mm into a stair.

## Adding a clip

A clip is a list of frames in `moves.bin` and one line in `crowd.json`; any program can append one.
The easy way starts from a frame that stands well and turns bones in it.
`turned` in `src/crowd/clip.ts` turns one bone around its joint and takes along all that hangs from it, so the feet stay where they are as long as only arms, back or head turn.

```ts
import { turned } from '../src/crowd/clip.ts'
import { readFrame, writeFrames } from '../src/crowd/format.ts'

const still = readFrame(file, moves, stand, 0)
const bone = (name: string) => file.bones.indexOf(name)
// raises the right arm by 80 degrees: around the axis that points to the right of the person
const raised = turned(still, file.parents, bone('upperarm_r'), [-1, 0, 0], 1.4)
```

- An angle is in radians and an axis is a direction of the world: `[1, 0, 0]` points to the left of the person, `[0, 1, 0]` up and `[0, 0, 1]` ahead.
- A positive angle turns against the clock for whoever the axis points at. Around `[-1, 0, 0]` what hangs down goes ahead and up.
- Turn from the trunk outwards: first the back, then the upper arm, then the lower arm.
- A loop has to come back to where it began, in place and in speed. Write the frames `0` to `frames - 1` and leave out the one that would repeat the first.
- People differ in size. Make the clip for each of them from their own `stand`, as the example does.

`tools/crowd/hammer.ts` is the whole of it for hammering.
It gives everybody in a folder a clip `hammer`, and `sheet.ts` draws it:

```
node tools/crowd/hammer.ts <folder>
node tools/crowd/sheet.ts <folder> <picture.png> 200 6 1 0,60 0,1 far hammer 8
```

`node tools/crowd/judge.ts 1,14` holds the clips of two people of the street against the rules of the near engine: planted feet, jolts, knees, trembling, repeated poses, and the seams between clips.
With `--spoiled` it spoils a clip for each rule and says whether the rule found it.

## Two bones a point

Each point goes with two bones at most.
With four, 99 of 100 points of the first net would lie less than 8 mm elsewhere in walking, 9 mm in running and on stairs, 13 mm in lifting and 16 mm in crouching, on three people.
A person 140 pixels tall has 12 mm to a pixel.
`CARRY` in `tools/crowd/build.ts` sets the number, and `carry` in `crowd.json` tells it to the reader.

## Numbers

All of this was measured on one Mac that other work kept busy, with the twenty-four people of `--street`.

| What | Plain | Brotli |
| --- | --- | --- |
| Both nets, once for everybody | 23.7 KB | 11.8 KB |
| One person, shape and colors | 16.6 KB | 12.1 KB |
| The clips of one person | 371 KB | 220 KB |
| `crowd.json`, for each person | 8.2 KB | 1.5 KB |

Making a person takes about 6 seconds of one core: 1.5 for the near person, 1 for the far one and 3.6 for the clips.
Before the first person a run takes about 15 seconds of one core more, for the nets that everybody shares.
On a Mac that has other work a person has taken 14 to 34 seconds by the clock, because every process waits for a core.
`--workers` is 4 unless told otherwise; on a Mac with nothing else to do it can be as many as there are cores.

`CROWD_ENGINE=. node tools/crowd/judge.ts 0,1` holds the clips of people in the street against the rules of the near engine, and `--spoiled` shows that each rule finds a fault put in on purpose.
With `--seeds` the numbers are seeds instead of places in the street.
Of 21,986 values of the two hundred people from seed 0 to 199, made with an earlier version of the engine, one is over its limit:

| Rule | Limit | Worst | Over it |
| --- | --- | --- | --- |
| A planted foot slides | 5 mm | 5.0 mm | nobody |
| A foot sinks into floor or stair | 3 mm | 1.8 mm | nobody |
| A joint jolts | 60 g | 22 g | nobody |
| A joint is faster than recorded people | 1.5 times | 1.45 times | nobody |
| A joint turns back for one frame | never | once | seed 80, as they lift the box |
| A pose is held for two frames | never | never | nobody |
| A knee bends forwards | 3 degrees | 0.5 degrees | nobody |
| A palm moves on the box | 30 mm | 20 mm | nobody |
| Fall in the air, off gravity | 0.3 g | 0.22 g | nobody |
| Speed gained in the air | 5 % | 3.0 % | nobody |
| Two clips meet, place | 5 mm | 4.2 mm | nobody |
| Two clips meet, speed | 0.1 m/s | 0.098 m/s | nobody |
| Two clips meet, turn | 1 degree | 0.97 degrees | nobody |
| Legs where a run or fast walk meets itself, place | 1 mm | 0.9 mm | nobody |
| The same, speed | 0.1 m/s | 0.08 m/s | nobody |
| The same, turn | 0.3 degrees | 0.25 degrees | nobody |

The one of seed 80 comes from the engine: the right wrist goes back for a sixtieth of a second on its way to the box.
`KNOWN` in `judge.ts` lets it pass for that person, that movement and that engine alone, and counts it again as soon as the engine changes.

A seam is measured by how much worse it is than any other moment of the same two clips.
The speed of the leg that lands there does not count, for the floor stops that foot at every step.
In a run and a fast walk, and where a run goes over into its stop, both legs are held against the film that the clip was cut from instead, with its planted feet held in the same way: there the same step has no seam.

## How fast it draws

`node tools/crowd/film.ts time <folder> out/time.json` draws the street as fast as it can and takes the time from one frame to the next.
These numbers are from one Mac that had much other work, in Chrome with WebGPU at 780 by 1688 pixels; no phone was measured.

| People | Frame, median | 95 of 100 frames under | Triangles | Draw calls |
| --- | --- | --- | --- | --- |
| 100 | 1.1 ms | 1.6 ms | 292,000 | 6 |
| 500 | 3.2 ms | 3.6 ms | 608,000 | 6 |
| 1,000 | 5.4 ms | 6.2 ms | 1,003,000 | 6 |

## Notices

- `mhr.txt` and `gnm-head.txt` have to travel with the people: body and head were learned from those models.
- `LICENSE-CMU.txt` has to travel with the clips. The run, the first steps, the stops, crouching and lifting were learned from recordings of Carnegie Mellon University. They may be used in what is sold, but the data may not be sold by itself, even converted. The line they ask for: "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217."
- `data.txt` names the open data behind walking, stairs and the color of skin.
