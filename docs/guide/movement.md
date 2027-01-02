# Movement

Tell somebody what to do with `do`:

```ts
const job = ana.do('walk', { to: [0, 0, 1.5] })
```

The order starts at once and takes the place of the one before.
It only goes on while `people.update` or `people.step` runs.

## Places and directions

A place is `[x, y, z]` in meters.
The camera of the studio stands at +Z, a little to the side, so for the visitor +X is on the right and +Z comes closer.
A direction is an angle in radians: 0 faces along +Z, and `Math.PI / 2` faces along +X.
From one place to another, the angle is `Math.atan2(x2 - x1, z2 - z1)`.

Leave `people.object` at the middle of your scene, without turning it.
Then these places are the same as those of your scene.

## Walk

Walk to a place, or in a direction:

```ts
ana.do('walk', { to: [1, 0, 1] })
ana.do('walk', { heading: Math.PI / 2, speed: 1.2 })
ana.do('walk')
```

- With `to` they walk there, slow down and stop. Expect them to end up to 0.4 m from the exact place.
- With `heading` they walk that way until you tell them something else.
- With neither they walk the way they face.

`to` and `heading` together throw an error.

`speed` is in meters a second, from 0.2 to 2.5.
Left out, each person has a pace of their own.
Below 0.45 they walk at about 0.45, and from somewhat above 2 on, depending on the length of the legs, they run.

`to` can also be another human, or any object with an `at`.
The place is read again as it moves, and the order ends once it stands still and they are there:

```ts
const leo = await people.add({ seed: 12, sex: 'male' }, { at: [2, 0, 0] })
leo.do('walk', { to: [2, 0, 1] })
ana.do('walk', { to: { get at(): Vec3 { return [leo.at[0] - 0.8, 0, leo.at[2]] } } })
```

This walks to a place 0.8 m beside Leo.
Keep at least that distance, because the last step may end up to 0.4 m from the place, and start further away than that.
TypeScript needs the type here, and it comes from the same package: `import type { Vec3 } from 'humanbuilder3d/three'`.
With `to: leo` Ana would walk into him, because people do not see each other, or walls and furniture.
For a path around something, give them one place after the other.

## Wave, point and talk

To wave on the way to a place, give the walking order first.

```ts
ana.do('walk', { to: [0, 0, 4] })
const greeting = ana.do('wave', { side: 'left', width: 0.6 })
```

Ana stops walking at the destination and keeps waving.
During a `run`, a wave without a speed cancels the run and brings Ana to a stop, even if she is walking the last few steps.
The walk job ends as `'interrupted'` when the wave takes over.
Call `greeting.stop()` to end the wave.
Width ranges from 0 for a small wave to 1 for a broad one.
You can also start a walk with `ana.do('wave', { speed: 1.3 })`.

```ts
const marker = { at: [2, 1.4, 3] as Vec3 }
ana.do('point', { to: marker })
```

Move the marker by changing `marker.at`.
Ana looks at the marker, raises one arm and turns her feet when it moves out of reach.
While she points, the marker takes priority over `ana.look`.
After a valid first position, a missing or non-finite coordinate leaves the previous position in effect until the target recovers.

Use `ana.do('talk')` for an independent speaker.
For a conversation, start both speakers together.

```ts
const rui = await people.add({ seed: 19 }, { at: [0, 0, 2], facing: Math.PI })
ana.do('talk', { turn: 0 })
rui.do('talk', { turn: 1 })
```

If either person changes, stop both conversation jobs and give both orders again on the same tick.
A wave, a point and a conversation all continue until you stop or replace them.
Their `done` promises stay pending while the gestures repeat or the person holds a point.

Use `await people.bring('gesture')` to load all three gestures ahead of time.
For just one, pass `'wave'`, `'point'` or `'talk'` to `people.bring`.

## Turn

`turn` takes a place or a direction, and they turn on the spot:

```ts
await ana.do('turn', { to: [2, 0, 2] }).done
await ana.do('turn', { to: 0 }).done
```

## Wait for the end

`do` returns a job.
`job.done` resolves with `'done'` or `'interrupted'` and never rejects:

```ts
const how = await ana.do('walk', { to: [0.5, 0, 0.5] }).done
if (how === 'done') ana.do('turn', { to: 0 })
```

An order is interrupted when another one begins, and also by `place`, `people.change` and `people.remove`.
Somebody with something in their hands puts it down before `place` and `people.change`: `place` throws until then, and `people.change` waits.
`job.status` says the same without waiting.

A walk with `heading` has no end of its own, so its `done` waits until something else begins.
Do not wait for it before you give the next order.

## Stop

```ts
const walk = ana.do('walk', { heading: 0 })
walk.stop()
await ana.stop().done
```

`walk.stop()` ends that order and does nothing if it is over already.
`ana.stop()` ends whatever she is doing, and its `done` resolves when she stands.
Nobody stops in one instant: they take the last steps first.

## Put somebody somewhere

`at` and `facing` say where they begin:

```ts
const maria = await people.add({ seed: 21 }, { at: [-1, 0, 0], facing: Math.PI / 2 })
maria.place({ at: [-1, 0, 1], facing: 0 })
```

`place` moves them at once, without walking, and they stand.

To know where somebody is, read the human:

```ts
console.log(ana.at, ana.facing, ana.speed, ana.doing)
```

Do not read `ana.object.position`: it stays at the place where she was put, while the body walks away from it.
To hang a label on her or follow her with the camera, copy `ana.center` in every picture: it is where the body in that picture is.
`ana.at` is where she is now, up to a sixtieth of a second ahead of the picture, and a camera that copies it makes a runner shake.

## Pick up, carry and put down

```ts
const crate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.28), new THREE.MeshStandardMaterial({ color: '#b8956a' }))
crate.visible = false
scene.add(crate)
studio.onFrame(() => {
  if (!ana.has) return
  crate.visible = true
  crate.position.set(...ana.has.at)
  crate.quaternion.set(...ana.has.turn)
})

await ana.do('take', { thing: { size: [0.34, 0.28, 0.28], mass: 8 } }).done
await ana.do('walk', { to: [0.6, 0, 0.6] }).done
await ana.do('put').done
```

`size` is in meters, across, up and deep, and `mass` in kilograms.
The thing lies on the floor just ahead of the feet, and you draw it: `ana.has` says where it is, from the moment she goes for it until it is on the floor again.
Before that and after it `ana.has` is undefined. The crate shows once she goes for it, and stays where she puts it.

`to` says how they carry it:

```ts
await ana.do('take', { thing: { size: [0.34, 0.28, 0.28], mass: 8 }, to: 'shoulder', side: 'left' }).done
await ana.do('put').done
await ana.do('take', { thing: { size: [0.08, 0.12, 0.08], mass: 1 }, to: 'hand' }).done
```

- `'belly'` is with both hands, before the belly. It is what happens when you leave `to` out.
- `'shoulder'` is on one shoulder, for a box 25 cm long or longer. Somebody who has a box before the belly takes it up with `do('take', { to: 'shoulder' })`.
- `'hand'` is for something small in one hand.

With both hands full nobody runs, crouches or takes stairs, and `speed` makes a walk no faster than people walk.
With something in one hand they run and take stairs, but do not crouch.
Nothing is taken or put down on stairs. After a flight, let them walk half a meter on before you ask.
What cannot be done ends as `'interrupted'`, and what they were doing goes on.
Only for the width and the depth of a box they stop first, because these depend on how they stand.
`job.error.message` says why, and for what is too heavy or too large how much would do.
The movements come with the files for crouching, so `people.bring('crouch')` gets them early.

## Running, crouching and stairs

```ts
ana.do('run', { heading: 0 })
ana.do('crouch')
await ana.do('stairs', { direction: 'up', count: 5 }).done
```

Like walking, they come from recordings of real people, fitted to the body of each person.
Running is here from the start.
The files for crouching and for stairs come with the first order, and the person stands until they are here.
Get them before that with `bring`:

```ts
await people.bring('crouch')
await people.bring('stairs')
```

The flight is not drawn for you: `ana.stairs` tells where its steps are.
Stairs are experimental. All the options are in [the reference](../api.md#actions).
