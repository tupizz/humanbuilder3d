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

The new person keeps the clothes colors of the one they replace, so they are prepared with the same ones.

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
| Reduced | 125 to 560 pixels | about 11,900 |
| Far | below 125 pixels | about 3,300 |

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

Crowds are planned.
