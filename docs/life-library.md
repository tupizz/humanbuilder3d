# Waiting, from the library

A proposal, nothing of it is open yet.
People are made with `people.add` and moved by `people.update`, as today.

```ts
const ana = await people.add({ seed: 7 }, { at: [-0.7, 0, 0.1], facing: 0.4 })
const rui = await people.add({ seed: 8 }, { at: [0.6, 0, 0.2], facing: -0.3 })
const group = await people.idle([ana, rui], { watch: ball }) // ball: an Object3D of yours
```

They stand, shift their weight and put a hand on the hip or at the chin; when `ball` moves, each notices in their own time, looks, and turns if it goes behind them.
`idle` resolves once everybody's hands are fitted to their body and clothes.

| Option | What it is | Left out |
| --- | --- | --- |
| `watch` | what `look` takes: `[x, y, z]`, something with `at`, an `Object3D`; or a list of these | they watch only each other |
| `attention` | a number from 0 to 1: how soon they notice | drawn from each seed |
| `signal` | an `AbortSignal` that stops the group | |

- `group` is a `Group`: `action`, `status`, `done`, `stop()`, `humans`. `done` resolves with `'interrupted'`, after `stop()` or when the last person leaves.
- `ana.do`, `place`, `change`, `remove` and `stop` take Ana out: `humans` gets shorter and the others go on, even one alone. A `do` with a wrong option throws first, and she stays.
- `ana.look(x)` changes only what her eyes and head follow, and `look(null)` gives them back to the group. Her feet may still turn to the ball.
- In a second `idle`, somebody leaves the old group for the new one. Whoever walks or crouches stops first.
- Whoever is told something else while hands are fitted stays out. After `people.dispose()` the promise rejects.
- The same seeds, places, movements of the object and sequence of steps give the same waiting again.

## Clear errors

Everything is checked before any hand is fitted.

| Call | Error |
| --- | --- |
| nobody, or somebody twice | `TypeError`: `idle needs at least one person.`, `"ana" is in the list twice.` |
| somebody from other `People`, or removed | `Error`: `"ana" is not one of these people.`, `"ana" was removed. Add them again with people.add.` |
| two people nearer than 0.6 m at the call | `RangeError`: `"ana" and "rui" stand 0.4 m apart. Waiting needs 0.6.` |
| `watch` without a place | ``TypeError: watch needs [x, y, z] in meters, somebody with an `at`, an Object3D, or a list of these.`` |
| `attention: 2` | `RangeError`: `attention must be a number from 0 to 1, not 2.` |
| an unknown option | `TypeError`: `"idle" does not take "x". It takes watch, attention, signal.` |

An object that leaves the scene is no error: they go back to waiting.

## Not in it now

Speaking, sitting, pointing, walking to the object, a glance at the camera, choosing a rest, joining a group that already waits, uneven floor, clothes other than shirt and trousers, and more than three people, which nobody looked at closely.

## What has to change first

- `Waiting` knows one ball. It has to take a list of places, in the space of `people.object`, and tell their speed over several ticks.
- A group has to step once a tick inside `people.step`, in place of its members, with the mover each already has.
- Leaving needs a soft way out, since the wait lies over the engine's pose. First test: `ana.do('walk')` with a hand at the chin.
- 0.6 m is a guess: the groups that were measured stand 0.8 m apart or more.
