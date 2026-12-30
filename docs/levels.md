# Three versions of a person

Whoever is small in the picture is drawn in fewer triangles.
All three versions use the same points, skin, cloth, bones and hair, so there is nothing to fit together again when one takes over from the other.
Only the list of triangles changes.

| Version | Height in the picture | Triangles of skin, clothes and shoes | Folds and cloth are worked out again |
| --- | --- | --- | --- |
| Near | above 560 pixels | about 52,000 | in every frame |
| Reduced | 125 to 560 pixels | about 11,900 | when they would be half a pixel off |
| Far | below 125 pixels | about 3,300 | when they would be half a pixel off |

The way back happens at 620 and at 145 pixels, so nobody flickers between two versions.
The pixels are those of the screen, not of CSS.
Three.js asks for the version before each camera draws, so it is right in that very picture, also after a cut or while everybody is paused.
Two screens of different heights that show the same stage give one wrong picture when a camera cuts: only the mesh of the head is told which screen it is drawn on, and by then the version is chosen.
Only folds, clothes and lids are worked out for such a picture, so a bone that a game turned by itself stays as it is.
Whoever is seen taller goes over at once. Whoever is seen smaller goes over once no camera has seen them near for a second or two: a portrait or a second screen may be drawn that rarely.
`src/render/levels.ts` has these numbers, and `src/viewer/person/figure.ts` chooses the version, for the page and for the package.
The hair thins out by itself, by `src/hair/far.ts`.

Folds and cloth of whoever is small wait until some point would lie half a pixel from where it belongs, at the size the person has in that picture; until then the bones carry them as they are.
For cloth that is asked of the shapes it learned, and for skin of the joint that turned most.
Everybody has a turn once in four frames, in which they already go at three quarters of that, so that people in step do not all need it in the same frame.
Whoever grows in the picture never jumps, because half a pixel is what they may be off at every size.
In poses the cloth never learned, such as a turn on the spot or a crouch, it is fitted, which takes many times as long.
When their turn comes, two things are cheaper than close by:

- The skin folds in larger steps, eight times as large in the reduced version and 32 times in the far one. That is a fifth of a pixel at most, for half of the additions. `GRAIN` in `src/render/levels.ts` has the steps.
- Clothes get normals only at the points that a triangle of this version uses, exactly those they would have close by. All points of the cloth still go where they belong, because long hair lies on them. In Node that takes a quarter off the time of the clothes in the reduced version and nearly half in the far one.

## Who is in no picture

Somebody whom no camera sees only moves: orders, gait, arrival, gaze and bones go on in every step.
The folds, the clothes, the lids and the hair on them wait.
`src/render/sighted.ts` says who is seen, and `src/viewer/person/figure.ts` does what has waited.

- **A camera** is heard where the version is chosen, before it draws. A ball round the hips, 0.85 body heights wide to each side, is held against what the camera has in its picture. Whoever is in it is worked out at once, so nobody comes back in an old pose. Every camera is heard, also one whose layers leave them out, because their shadow may still be in its picture.
- **A shadow** is found when a lamp draws somebody into its map, because three.js does not ask for the version there. The ball is carried along the light to the end of the map, and if that may cross the picture of any camera since the last step they are worked out before their first mesh goes into it. All those cameras count, because a mirror or a portrait may look between the main camera and its map. The floor is not known, so a lamp with a shadow has more people worked out than shadows show, about two of eight in a ring around the camera, whether the sun is high or low.
- **The next step** goes by the last pictures: whoever was in one is worked out in the step, and the others wait. Without a new picture nothing changes.

Clothes that have just learnt how to move are the one exception.
They are worked out seen or not until they have gone over to it from the pose they were in: twice for somebody new, and in every step for a third of a second after `people.change`.

`node tools/levels/behind.ts` says what those behind the camera cost, and `node tools/levels/around.ts` films a whole turn of the camera.

## What the lighter versions leave out

From the reduced version on, teeth, gums and tongue are left out, because the mouth is shut; far away the lashes and the wet edge of the eye go too, and blinks stop.

The cloth turned in at the hems is only drawn near, and the band round the neck not from far away.
Thinned together with the outer cloth, the turned-in cloth came through as dark notches.

## The file

`src/levels/data/levels-1.bin`, 56 kB, says for every point which of its neighbors it goes over to.
It serves everybody, because everybody has the same net.
A change of age, weight or clothes needs no new file.

It carries a sign of the net it was made for: the triangles of body, head, shirt and trousers, and where their points lie at rest.
On another net it would tear the clothes, so then it is left out, everybody is drawn near at every distance, and the console says so.

Make it again when the net of the body, the head or the clothes changes:

```sh
node tools/levels/bake.ts
```

It takes about half a minute.
It works on four people unlike each other, at rest and bent, and every point that goes has to be cheap on all of them.

## What it does not do

The person is still made whole, so these versions save drawing and movement but no memory and no download.
For people who are never seen up close, [crowd.md](crowd.md) has bodies of 16 kB each.

## Why the graphics card does not do it alone

The bones could carry skin and clothes on the graphics card, with the folds of somebody who stands, and nothing would be left to work out.
On a busy Mac that took moving ten people from 29 to 58 ms down to 12 to 15 ms.
The picture does not hold, though:

- At 560 pixels a raised arm opens a hole in the armpit, skin comes through at the neckline and the hem of the shirt drops. In a crouch the shirt hangs between the thighs and stands out square behind.
- At 125 pixels standing and walking look the same. A raised arm and a crouch still show: they change the picture about three times as much as the change of version does today.

- It is the clothes that break. One man with bare arms and legs, his clothes only painted on the skin, crouched and with his arms raised, looked nearly the same at both sizes, knees and elbows too.

So folds and clothes stay on the processor in both versions.
Leaving only the skin to the bones, under clothes that are still worked out, was not tried.

## How long it takes

All of this was measured on one Mac that had much other work, in Chrome with WebGPU at 1170 by 2532 pixels; no phone was measured.
Ten people from 4 to 62 m away, two of them near, took 46 ms of the processor to move and 10 ms to draw, and 11 ms of the graphics card.
That was before the neck became six times as fast and before the two savings above.
The goal is 8 ms of the processor a frame for ten people who are all reduced or far, and `film.ts goal` says whether it is reached.
A machine without a graphics card cannot answer that.

For thirty people and more the way is the crowd, not the package: a hundred of its people take 1.1 ms a frame and a thousand 5.4 ms, on a Mac just as busy.
[crowd.md](crowd.md) has the table and what those people cannot do.

## Look and measure

```sh
node tools/levels/look.ts out/look.png 560 20,180 31,32        # clay, dressed for the pose, without a browser: near, reduced, far
node tools/levels/film.ts change out/change                    # both changes of twelve people from four sides
node tools/levels/film.ts builds out/builds                    # a man and a woman of each build at both changes, on their feet and in a crouch
node tools/levels/film.ts costs out/costs.json                 # triangles, draw calls and shader programs of those six
node tools/levels/film.ts street out/street.png                # ten people from 4 to 62 m away
node tools/levels/film.ts away out/away.mp4 0                  # one of the twelve walks away, and with `7.5 0 back` comes back
node tools/levels/film.ts time out/time.json                   # 1, 10 and 50 people
node tools/levels/film.ts goal                                 # ten reduced people against the goal of 8 ms
node tools/levels/behind.ts out/behind.json                    # five in the picture and five behind the camera, without a browser
node tools/levels/around.ts out/around 72 near                 # a camera that turns once in the middle of eight people, with their shadows
node tools/levels/cases.ts out/cases                           # a turned scene, a mirror, a bundle and other things that pages do; `gl` at the end draws with WebGL 2
node tools/levels/around.ts same out/before out/after          # how far apart the pictures of two versions of this repository are
```
