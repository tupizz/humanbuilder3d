# Create people

Call `people.add` with what you know about somebody, and leave the rest out:

```ts
const leo = await people.add({ seed: 12, sex: 'male', age: 52, height: 1.82, weight: 90 }, { at: [1, 0, 0] })
```

The first object says who they are.
The second says where they stand, and can also hold `facing`, `clothes`, `id` and `signal`.

The code here goes on from [Start in five minutes](start.md), where `people` and `ana` were made.
The functions it uses, such as `describe`, `weightLimits` and `toQuery`, come from `humanbuilder3d/three` like `People`.

Everybody is an adult, from 18 to 90 years old.
[Options of a person](../parameters.md) lists every option with its range, and a value outside the range throws an error that names it.

## The seed

The seed is a whole number, and everything you leave out is drawn from it: face, skin, hair, proportions, clothes, and also sex, age and height.
The same options with the same seed give the same person every time, within one version of the library.
A later version may draw somebody else from a seed alone.
To keep a person, save their [character](../character.md), as a file or a link: it holds what was drawn.
The short address of [`toQuery`](#save-somebody-in-an-address) holds only the seed and what differs from it.

If you leave out the seed as well, `people.add` counts: the first person gets 1, the second 2, and so on.
A page that adds people in the same order shows the same people after a reload.
For somebody else each time, draw the number yourself:

```ts
const stranger = await people.add({ seed: Math.floor(Math.random() * 2 ** 32) }, { at: [-1, 0, 0] })
```

Say the `sex` when you give a height or a weight.
The ranges for women and men differ, and otherwise the seed decides which one applies.

## Weight, fat and muscle

These three describe one body, so give two of them at most.
The third is worked out, and all three together throw an error.

| You give | What happens |
| --- | --- |
| `weight` | Fat and muscle follow, as they usually go with that weight |
| `weight` and `fat` | Muscle is what is left |
| `weight` and `muscle` | Fat is what is left |
| `fat`, `muscle` or both | The weight follows |

`fat` is a share of the weight, so 0.3 means 30%.
`muscle` is the fat-free mass index: the weight without the fat, in kilograms, divided by the square of the height in meters.

The weights that are possible depend on height and sex:

```ts
const [lightest, heaviest] = weightLimits(ana.person)
console.log(`${weigh(ana.person).toFixed(1)} kg, from ${lightest.toFixed(1)} to ${heaviest.toFixed(1)}`)
```

If you also give `fat` or `muscle`, fewer weights are possible, and the error names them.

## Change somebody

`people.change` takes the same options, except the seed, because another seed is another person:

```ts
await people.change(ana, { height: 1.75 })
await people.change(ana, { weight: 72 }, { shirt: '#54677f' })
```

What you do not name stays.
Two consequences are easy to miss:

- When you change the height, fat and muscle stay, so the weight changes with it.
- `origins` replaces the whole blend, while `skin`, `proportions` and `hair` change only the names you give.

A change makes the body again and ends what the person was doing.
They stand in the same place afterwards, so tell them to walk again if they should go on.
What they look at stays.
If only the colors of the clothes change, the body stays and the person goes on with what they were doing.

Pass a whole person instead of options, and somebody else stands there: `people.change(ana, createPerson({ seed: 8 }))`.

## Build sliders

`describe()` returns the options as plain data, with name, range and unit:

```ts
const { person: fields } = describe()

for (const name of ['age', 'height', 'fat', 'muscle'] as const) {
  const field = fields.find((f) => f.name === name)!
  const [min, max] = (ana.person.sex < 0.5 ? field.female : field.male)!
  const slider = document.createElement('input')
  Object.assign(slider, { type: 'range', min, max, step: 'any', title: field.about })
  slider.value = String(ana.person[name])
  slider.addEventListener('change', () => people.change(ana, { [name]: slider.valueAsNumber }).catch(console.error))
  document.body.append(slider)
}
```

If your canvas fills the window, give the sliders `position: fixed`, or they stand below it.

`weight` has no range in this data, because it depends on the height. Take it from `weightLimits` and read it again after each change:

```ts
const weight = document.createElement('input')
const range = () => {
  const [min, max] = weightLimits(ana.person)
  Object.assign(weight, { type: 'range', min: Math.ceil(min), max: Math.floor(max), step: 1 })
  weight.value = String(Math.round(weigh(ana.person)))
}
range()
weight.addEventListener('change', () => people.change(ana, { weight: weight.valueAsNumber }).then(range, console.error))
document.body.append(weight)
```

The example listens to `change`, which comes when the slider is let go.
Each change makes a whole person. Of several in a row only the last one shows, and the promises of the earlier ones resolve all the same.

To have the body follow the finger, call `hold` once and listen to `input`:

```ts
const slider = document.querySelector<HTMLInputElement>('#weight')!
people.hold(ana)
slider.addEventListener('input', () => people.change(ana, { weight: slider.valueAsNumber }).catch(console.error))
```

While the finger moves you see about how they will look, in the hair and clothes they have. The exact body comes once it rests.
`hold` starts one more worker, and one human at a time can follow.
That worker needs about half a second to open its files. If somebody may touch the slider as soon as the person is there, say `People.create({ renderer, camera, hold: true })`, and it opens them while the first person is made.
It also makes their clothes for other weights. They are made with the first touch, or once nobody waits for anything else. Until those are there, about a second, the clothes can be a little too wide or too narrow after a big change of weight.

## Save somebody in an address

`toQuery` writes a person as a short text, with the seed and what differs from it:

```ts
const url = new URL(location.href)
url.searchParams.set('person', toQuery(ana.person))
history.replaceState(null, '', url)
```

`fromQuery` makes the person again:

```ts
const saved = new URLSearchParams(location.search).get('person')
const human = await people.add(saved ? fromQuery(saved) : { seed: 7 })
```

The text holds the person and not the colors of the clothes, the place or what they were doing.
To keep the clothes, a name, the mood and what they do as well, save a [character](../character.md), as a file or a link.

`fromQuery` leaves out what it does not understand, and keeps age, height, fat and muscle inside their ranges.
It does not check the numbers for the skin and the proportions.

An address that the demo wrote before version 0.1.0, such as `?s=7`, still gives who it gave then.
For that person write `fromQuery('s=7')`, because `{ seed: 7 }` is who the seed gives today.

## The whole record

`ana.person` is a plain object with every value filled in, also those that were drawn.
You can turn it into JSON, store it, and pass it to `people.add` in place of the options:

```ts
const text = JSON.stringify(ana.person)
const twin = await people.add(JSON.parse(text) as typeof ana.person, { at: [1, 0, 0] })
```

`createPerson` and `changePerson` make such a record without a scene, also in Node, when you import them from `humanbuilder3d`:

```ts
import { changePerson, createPerson, weigh } from 'humanbuilder3d'

const before = createPerson({ seed: 7, sex: 'female', height: 1.68, weight: 64 })
const after = changePerson(before, { weight: 72 })
console.log(weigh(before), weigh(after))
```

`people.add` does not check a record as it checks options.
Change it with `changePerson` and not by hand.
