# Three versions of a person

Whoever is small in the picture is drawn in fewer triangles.
All three versions use the same points, skin, cloth, bones and hair, so there is nothing to fit together again when one takes over from the other.
Only the list of triangles changes.

| Version | Height in the picture | Triangles of skin, clothes and shoes | Folds and cloth are worked out again |
| --- | --- | --- | --- |
| Near | above 560 pixels | about 52,000 | in every frame |
| Reduced | 125 to 560 pixels | about 11,800 | when they would be half a pixel off |
| Far | below 125 pixels | about 3,400 | when they would be half a pixel off |

The way back happens at 620 and at 145 pixels, so nobody flickers between two versions.
The pixels are those of the screen, not of CSS.
`src/render/levels.ts` has these numbers, and `src/viewer/person/figure.ts` chooses the version, for the page and for the package.
The hair thins out by itself, by `src/hair/far.ts`.

Folds and cloth of whoever is small wait until some point would lie half a pixel from where it belongs, at the size the person has in that picture; until then the bones carry them as they are.
For cloth that is asked of the shapes it learned, and for skin of the joint that turned most.
Everybody has a turn once in four frames, in which they already go at three quarters of that, so that people in step do not all need it in the same frame.
Whoever grows in the picture never jumps, because half a pixel is what they may be off at every size.
In poses the cloth never learned, such as a turn on the spot or a crouch, it is fitted, which takes many times as long.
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

## Look and measure

```sh
node tools/levels/look.ts out/look.png 560 20,180 31,32        # clay, dressed for the pose, without a browser: near, reduced, far
node tools/levels/film.ts change out/change                    # both changes of twelve people from four sides
node tools/levels/film.ts away out/away.mp4 0                  # one of the twelve walks away
node tools/levels/film.ts time out/time.json                   # 1, 10 and 50 people
```
