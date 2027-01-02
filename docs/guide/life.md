# Life and gaze

Call `people.update` in every picture, and people live without being told anything:

```ts
renderer.setAnimationLoop((ms) => {
  people.update(ms)
  renderer.render(scene, camera)
})
```

They breathe 12 to 16 times a minute, blink, move their weight from one leg to the other and look around.
The seed gives each person their own rhythm.
Two people with the same seed share that rhythm, so give each a seed of their own.

Right after they appear, the eyelids stay open: how they close is worked out in the worker once everybody who waits has been made.
Somebody made ahead with [`prepare`](many.md) blinks from the start.

They do not gesture by themselves: ask for [a wave, a point or a conversation](movement.md#wave-point-and-talk) with `do`.
There is no speech, neither a sound nor lips that follow one.

## Show a feeling

```ts
ana.feel('laugh', 0.8)
```

There are eight: `calm`, `smile`, `grin`, `laugh`, `attention`, `doubt`, `worry` and `tired`.
The number says how strong it is, from 0 to 1.
The face goes over into the next one by itself: the brow and the eye begin, the mouth follows, and its two sides do not arrive together.
`null` gives the face back its rest:

```ts
ana.feel(null)
```

The first time she is near, her mouth is fitted for it in the worker, which takes about a second.
Below 560 pixels of the screen, from head to feet, a person rests their face, and above 620 they take the feeling up again.
What the picture cuts off counts as well, so a portrait is always near enough.
On a screen with two pixels to each CSS pixel that is 280 and 310 CSS pixels.
If a smile does not show, bring the camera closer: `studio.look([0, 1.15, 0], 1.3)` shows her from the waist up.

## The camera

Give the camera to `People.create`, and people look at it as they would at somebody who watches them:

```ts
const people = await People.create({ renderer, camera })
```

They look at it for a few seconds, then somewhere else for a moment, and come back.
This only happens while the camera is roughly in front of the head, within 40 degrees to either side.
Leave the camera out if nobody should notice the viewer.

## Look at something

```ts
const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1), new THREE.MeshStandardNodeMaterial({ color: '#7a2e2e' }))
ball.position.set(1, 1.2, 1.5)
scene.add(ball)

ana.look(ball)
```

Eyes and head follow the ball, also while it moves and while she walks.
A target can be a place, an object of three.js, or anything with an `at`.

Three things to know:

- Only eyes and head turn. For something behind her, tell her to `turn` as well.
- Nobody stares forever. When the target rests, she looks away for about a second now and then, and comes back.
- A target stays until you give another one.

Give her eyes back to herself with `null`:

```ts
ana.look(null)
```

## Look at somebody

The `at` of a human is on the floor between the feet, so `ana.look(leo)` makes her look at his feet.
Give the height of his eyes instead:

```ts
const leo = await people.add({ seed: 12, sex: 'male', height: 1.82 }, { at: [1, 0, 1] })
ana.look({ get at(): Vec3 { return [leo.at[0], leo.person.height - 0.12, leo.at[2]] } })
```

TypeScript needs the type here: `import type { Vec3 } from 'humanbuilder3d/three'`.
The 0.12 m from the top of the head to the eyes is an estimate, and good enough here.

## `update` or `step`

`people.update(ms)` takes the clock of the page and works out how much time has passed.
It never moves people on by more than about a twelfth of a second at once.
After a pause they go on from where they were, and on a page that draws fewer than 12 pictures a second they move slower than the clock.

`people.step(seconds)` takes the time that you want to pass.
Use it when your game has its own clock, or for slow motion:

```ts
let last = performance.now()
renderer.setAnimationLoop((ms) => {
  people.step(Math.min((ms - last) / 1000, 0.1) * 0.5)
  last = ms
  renderer.render(scene, camera)
})
```

`step` works through all the time you give it, so limit it yourself, as `Math.min` does here.
Use one of the two, never both.

## Pause

To pause, stop calling `update` and go on rendering:

```ts
let paused = false
addEventListener('keydown', (event) => { if (event.key === 'p') paused = !paused })

renderer.setAnimationLoop((ms) => {
  if (!paused) people.update(ms)
  renderer.render(scene, camera)
})
```

Everybody holds still, and a `done` that you wait for does not resolve until they go on.
The same happens in a hidden tab, where the browser stops asking for pictures.
