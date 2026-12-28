# Waiting, from the library

A proposal, nothing of it is open yet.
It follows `People` and `Human` as the library already has them: people are made with `people.add`, told what to do in one call, and moved by `people.update`.

```ts
const ana = await people.add({ seed: 7 }, { at: [-0.7, 0, 0.1], facing: 0.4 })
const rui = await people.add({ seed: 8 }, { at: [0.6, 0, 0.2], facing: -0.3 })
const group = await people.wait([ana, rui], { watch: ball }) // ball: any Object3D of yours
```

They stand, shift their weight, fold their arms and look about.
When `ball` starts to move each of them notices in their own time, looks, and turns if it goes behind them.
You move the object; nobody has to be told.
`wait` resolves once the hands of everybody have been fitted to their body and clothes.

| Option | What it is | Left out |
| --- | --- | --- |
| `watch` | an `Object3D`, a `Human`, or anything with `at`; one, or a list | they watch only each other |
| `attention` | 0 to 1: how soon they notice; one number, or a function of the human | drawn from each seed |

`group` is a `Job`, as `do` gives: `status`, `done`, `stop()`, and also `humans`.
`ana.do(...)` takes Ana out of the group and the others go on; `ana.look(...)` only takes her eyes and head.
The same seeds, places and movements of the object give the same waiting again.

## Not in it now

- Speaking, sitting, pointing, picking something up, or walking over to the object.
- Choosing a pose: which hold comes when is drawn from recordings of people waiting. `do('stand', { arms })` would be another entry.
- Joining a group that already waits. Stop it and start another.
- Uneven floor and stairs, clothes other than shirt and trousers, and crowds: up to three people were looked at closely.

## Clear errors

| Call | Error |
| --- | --- |
| `wait([])`, or somebody removed or from other `People` | `TypeError`: `"ana" is not one of these people.` |
| somebody twice | `TypeError`: `"ana" is in the list twice.` |
| somebody who waits already | `Error`: `"ana" already waits in another group. Stop it first.` |
| two people nearer than 0.6 m | `RangeError`: `"ana" and "rui" stand 0.4 m apart. Waiting needs 0.6.` |
| `watch` without a place | `TypeError`: `watch needs an Object3D, a Human, or something with an at.` |
| `attention` outside 0 to 1, or an unknown option | `RangeError` with the range, or `TypeError` with the names it takes |

An object that leaves the scene is no error: they go back to waiting.

## What has to change first

- `Waiting` knows one ball. It has to take any list of places and tell from them who moved, since when and how fast.
- It keeps its own clock and movers; `People` has both, so a group has to be stepped by `people.step`.
- The hands take a thread a person for one to two seconds, and the recordings add 0.1 MB.
- 0.6 m is a guess. The groups that were measured stand 0.8 m apart or more.
