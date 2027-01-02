# Several people and distance

Add several people with one call each:

```ts
const seeds = [1, 2, 3]
for (const [i, seed] of seeds.entries()) {
  people.add({ seed }, { id: `guest-${seed}`, at: [i - 1, 0, -1] }).catch(console.error)
}
```

They are made one after the other, and this code shows each as soon as it is ready.
With `await Promise.all(...)` you wait until everybody is there.

Give each a different `seed`.
Two people with the same options look the same and also breathe and blink in the same rhythm.

## Find somebody

`people.humans` is a `Map` with everybody who is in the scene, by `id`:

```ts
await people.add({ seed: 4 }, { id: 'host', at: [1, 0, 0] })
people.humans.get('host')?.do('turn', { to: 0 })

for (const human of people.humans.values()) human.look(null)
```

Without an `id` of your own they are called `human-1`, `human-2` and so on.
An `id` that is taken throws an error.

## A loading screen, and people made ahead

`prepare` makes people without showing them, so that they stand there at once when you ask for them.
Here `scene` is yours, or `studio.scene`:

```ts
await people.prepare([{ seed: 7 }], { scene })
const first = await people.add({ seed: 7 })

people.prepare([{ seed: 8 }, { seed: 9 }], { scene }).catch(console.error)
```

Wait for the first person alone, and show the page.
The other two are made in the worker while somebody already uses it.
Give each a `seed`, and later the same options to `add`.
If you will add them with `clothes`, name the same `clothes` in `prepare`: otherwise they are made again.

To put a prepared person in the place of somebody who is there, pass the whole person to `change`, because its options take no seed:

```ts
const next = createPerson({ seed: 8 })
await people.prepare([next], { scene, clothes: ana.clothes })
await people.change(ana, next)
```

The new person keeps the requested outfit, including pieces, patterns and color overrides.
Pass `ana.clothes` to `prepare` so the same outfit is ready for `change`.

With `scene`, the graphics card is prepared too, and nothing stops for a moment when they appear.
The last three are kept, or as many as you ask for in one call, and each is used once.

`progress` says how far a call is, from 0 to 1.
`People.create` takes one too, so both fit in one bar:

```ts
const bar = document.querySelector('progress')!
const people = await People.create({ renderer, camera, progress: ({ share }) => (bar.value = share / 2) })
await people.prepare([{ seed: 7 }], { scene, progress: ({ share }) => (bar.value = 0.5 + share / 2) })
await people.add({ seed: 7 })
bar.remove()
```

## Show the first person sooner

Two steps shorten the wait for the first person of a page.
`early` starts the workers and gets the data files while three.js is still loading, so call it in the first script of the page:

```ts
import { early } from 'humanbuilder3d/early'

early()
```

The next `People.create` goes on from what `early` began.
If you give `People.create` a `base` or a `worker`, give `early` the same ones.
`worker` has to be the same function, so keep it in a file that both import.

With `sooner`, `prepare` does not wait until the clothes and the eyelids have learnt to move:

```ts
await people.prepare([{ seed: 7 }], { scene, sooner: true })
const ana = await people.add({ seed: 7 })

await ana.ready
ana.do('walk', { heading: 0 })
```

Until `ana.ready` they stand, breathe and look round, but do not blink.
What comes later changes nothing in the picture of somebody who stands.
Wait for `ready` before they walk: before that the clothes are fitted again in every picture, which is slow.

## Change your mind

Pass a `signal` when somebody may no longer be wanted before they are ready:

```ts
const waiting = new AbortController()
people.add({ seed: 5 }, { signal: waiting.signal }).catch((error) => {
  if (error.name !== 'AbortError') throw error
})
waiting.abort()
```

The promise rejects, and the worker goes on with the next person.
Once somebody is in the scene, the signal does nothing.

## Take somebody out

```ts
const guest = await people.add({ seed: 6 }, { at: [1, 0, 0] })
people.remove(guest)
```

`remove` frees what they used on the graphics card.
Taking `guest.object` out of the scene does not.
A removed human cannot come back, but `people.add(guest.person)` makes the same person again.

When the scene ends, end the worker too:

```ts
people.dispose()
studio.dispose()
```

`dispose` removes everybody.
Whoever is still being made then rejects with an error.

Make one `People` for a scene and add everybody to it, because each one starts workers of its own and loads the data.

## What it costs

These numbers were measured on a Mac that was busy with other work.
Nothing has been measured on a phone.

| What | Cost |
| --- | --- |
| The data, once | about 6 MB, and 1.3 MB for the worker |
| Making one person | 1.7 to 1.9 seconds, mostly in the worker, so the page goes on |
| Hair, brows, lashes and beard of one head seen close | 42,400 to 56,900 triangles and 5.7 to 7.2 MB, for three heads with an earlier version of the hair |
| Moving and drawing one whole person, for each picture | not measured |
| The number of people a scene can hold | not measured |

Try your own scene on the slowest device that you want to support.
This shows how long it takes to move everybody:

```ts
const from = performance.now()
people.step(1 / 60)
console.log(`${(performance.now() - from).toFixed(1)} ms for ${people.humans.size}`)
```

It leaves out the graphics card, so watch the frame rate as well.
It also leaves out whoever comes back into the picture, because their skin and clothes are worked out while that picture is drawn.
When a cut brings many people close to the camera at once, that one picture takes longer than the ones after it.

## Distance

Whoever is small in the picture is drawn in fewer triangles, and there is nothing to turn on.
Here four people come nearer in a scene of your own, because the background of the studio would hide them:

```ts
for (const [i, seed] of [11, 12, 13, 14].entries()) {
  const guest = await people.add({ seed }, { at: [i - 1.5, 0, -12 * i] })
  guest.do('walk', { heading: 0 })
}
```

The further away they stand, the lighter the version, until they come closer.

| Version | Height of the person on the screen | Triangles of skin, clothes and shoes |
| --- | --- | --- |
| Near | above 560 pixels | about 52,000 |
| Reduced | 125 to 560 pixels | about 10,600 |
| Far | below 125 pixels | about 3,100 |

These are pixels of the screen, not of CSS.
On the way back the change comes a little later, at 145 and 620 pixels, so nobody flickers between two versions.
With several cameras the one that sees them tallest decides, and somebody who gets smaller changes only after a second or two.
Shadows do not count, whatever lamp casts them.
All three are the same person, with the same bones and the same clothes, so they go on walking through the change.
The clothes and the folds of the skin of somebody small are worked out again only when they would be half a pixel off.

A lighter version saves work in every picture, but no memory and no download.
With an `OrthographicCamera` everybody stays in the near version.

## Out of the picture

Whoever no camera sees goes on as before: they walk, arrive, carry things and take stairs, their promises end at the same moment, and `at`, `has` and the bones are up to date.
What waits is the costly part, which is the folds of the skin, the clothes, the eyelids and the hair that lies on them.
It is worked out in the first picture that shows them, before they are drawn, so they are right in that picture.

There is nothing to turn on, and these count as seen:

- anybody in the picture of any camera, also of a portrait, a mirror or an `OrthographicCamera`;
- anybody out of the picture whose shadow may fall into it.

Somebody with `human.object.visible = false` waits too, until you show them again.

People whom you take out of the scene, or whose scene you stop drawing, may go on costing as much as in the picture, because no camera asks for them any more: set `people.object.visible = false` too.
People in a `BundleGroup` are always worked out.

A shadow map that three.js keeps (`shadow.autoUpdate = false`) or shares between two pictures of one frame shows people outside the first picture as they were last seen.
Pictures share a map when the same camera object takes both, so use one for each. A mirror may share the map of the picture it is in.

If you read the geometry yourself, for example to export it, to aim a ray at them or to measure a precise box, somebody out of the picture still has the folds and clothes of the last time they were seen.
In a scene that was never drawn everybody is worked out in every step.

## A crowd

`Crowd` draws a street full of people in two draw calls, whether they are twenty or a thousand, and in two more for a light with shadows.
They are simpler than the people of `People`.
There are 24 different ones, adults in T-shirts and long trousers, who stand, set off, walk and stop, and whose faces do not move.
They look right up to about 140 pixels of the screen tall.
Nearer than that, use `People`; the same scene can hold both.

The package does not bring these 24 people, because most pages do not need them.
Make their file once, in a copy of the repository:

```sh
git clone https://github.com/tupizz/humanbuilder3d
cd humanbuilder3d
npm install
CROWD_ENGINE=. node tools/crowd/build.ts --street --walking --out out/walking
node tools/crowd/pack.ts out/walking out/street
```

Put `street.bin` from `out/street` where your page finds it, here in the folder `public`.
It has 1.2 MB, or 0.7 MB with Brotli.
`mhr.txt`, `gnm-head.txt`, `data.txt` and `LICENSE-CMU.txt` have to go with it, because the people and their movement come from the work of others.

This is a whole program with 200 people:

```ts
import { Crowd } from 'humanbuilder3d/crowd'
import * as THREE from 'three/webgpu'

const renderer = new THREE.WebGPURenderer({ canvas: document.querySelector('canvas')!, antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.5, 300)
scene.background = new THREE.Color('#b9cbd6')
camera.position.set(0, 9, 0)
camera.lookAt(0, 0, -36)

const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: '#9b978f' }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
const sun = new THREE.DirectionalLight('#fff0dc', 3)
sun.position.set(-50, 90, -10)
sun.target.position.set(0, 0, -45)
sun.castShadow = true
sun.shadow.mapSize.set(4096, 4096)
Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, far: 220 })
scene.add(ground, sun, sun.target, new THREE.HemisphereLight('#dfeaf2', '#8d8272', 2))

const crowd = await Crowd.create({ renderer, camera, data: '/street.bin', most: 200 })
scene.add(crowd.object)
for (let i = 0; i < 200; i++) {
  const lane = i % 20
  crowd.add({ at: [lane * 1.5 - 14.25, 0, -20 - Math.floor(i / 20) * 6], facing: lane % 2 ? 0 : Math.PI, moves: [lane % 3 ? 'walk' : 'stand'], since: Math.random() * 4 })
}

let last = 0
renderer.setAnimationLoop((ms) => {
  crowd.step(Math.min(ms - last, 100) / 1000)
  last = ms
  renderer.render(scene, camera)
})
```

`most` is how many people there is room for, and `add` throws an error when it is full.
Without a `person`, each is the next of the 24.
`since` lets them begin at different moments, so that they do not step together.
With `camera`, whoever is less than 54 pixels tall is drawn in fewer triangles.

`crowd.step` moves everybody, and whoever came or went shows after it.
In Node, on a Linux machine that was busy with other work, it took 0.13 ms for 200 people and 0.67 ms for 1,000.

Tell somebody what to do with `play`:

```ts
const [one] = crowd.people
crowd.play(one, ['start-left', { clip: 'walk', turns: 4 }, 'stop', 'stand'])

setTimeout(() => crowd.remove(one), 10_000)
```

The clips of `street.bin` are `stand`, `walk-slow`, `walk`, `walk-fast`, `start-left`, `start-right` and `stop`.
Each begins when the one before it ends, and the last one goes on.
Begin a walk with `start-left` or `start-right` and end it with `stop`, or the legs jump.

Whoever walks goes on for ever.
This brings the people of the example back to the other end:

```ts
setInterval(() => {
  for (const one of crowd.people) {
    const [x, , z] = one.at
    if (z > -14) crowd.play(one, ['walk'], { at: [x, 0, -80], now: true })
    if (z < -80) crowd.play(one, ['walk'], { at: [x, 0, -14], now: true })
  }
}, 500)
```

`crowd.dispose()` frees everything the crowd used.
What `Crowd` is made of, and how to draw it with a renderer of your own, is in [crowd.md](../crowd.md).
