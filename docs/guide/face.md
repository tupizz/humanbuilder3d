# Face, skin, hair and clothes

The seed draws all of these.
Name only what you want to decide:

```ts
const maria = await people.add(
  {
    seed: 21,
    sex: 'female',
    age: 38,
    origins: { africa: 2, europe: 1 },
    skin: { melanin: 0.6 },
    hair: { type: 'coily', style: 'afro', color: 'black' },
  },
  { at: [1, 0, 0], clothes: { shirt: '#c4b69e', trousers: '#38445a' } },
)
```

## Face

`origins` leans the shape of the face and the default skin tone toward `europe`, `africa`, `americas`, `eastAsia` or `westAsia`.
Only the proportion between the numbers counts, so `{ africa: 2, europe: 1 }` is two parts to one.
Regions you do not name weigh nothing.
`eastAsia` and `americas` use the same face shape.
To choose the skin tone, use `skin.melanin`.

The faces of two people of the same origin usually differ more than the typical faces of two origins.
Age, sex and weight show in the face too.

### One feature at a time

To find a face, try other seeds.
To change one feature of the face you have, name it in `face`:

```ts
await people.change(ana, { face: { noseTip: 1.2, chin: -0.8 } })
```

| Name | Plus |
| --- | --- |
| `width`, `jaw`, `cheeks` | Wider face, jaw and cheekbones |
| `forehead` | A forehead that stands out more |
| `chin` | A chin further forward |
| `noseWidth`, `noseBridge`, `noseTip`, `noseProfile` | Wider nostrils, a higher bridge, a tip that turns up, a nose that stands out more |
| `eyes`, `eyeSpacing` | Eyes wider open, eyes further apart |
| `brows`, `browArch` | Higher brows, more arched brows |
| `mouth`, `lips` | A wider mouth, fuller lips |

The numbers count standard deviations, from -2.5 to 2.5.
The seed draws one for each feature, and you read them in `human.character.person.face`.
What you write replaces the number of the seed: 0 is a feature with nothing added, and not the one the person came with.
To get that one back, keep the number before you change it.
One number leaves the other features where they are.
`brows`, `browArch` and `forehead` share the skin over the eyelid: one alone goes all the way, and all three at their lowest go down a little less than their sum.

`sides` makes the left side of the face differ from the right: `brows` by height, `lids` by how far the eyes open and `smile` by which corner of the mouth goes first.
It goes from -1 to 1, where plus favors the person's left side and 0 makes both alike.
Strong expressions and a blink even it out.

There is no option for the color of the eyes.

## Skin

| Option | From 0 to 1 |
| --- | --- |
| `melanin` | How dark the skin is |
| `blood` | How red it is |
| `tan` | How much sun it had, a slight change |

There is also `freckles`, from 0 to 1. It is kept with the person, but the skin does not show freckles yet.

In `people.add`, the origins lean the tone toward lighter or darker when you do not give `melanin`.
In `people.change` they do not: the person keeps their skin, and you change `skin` yourself.

## Hair

`style` names a cut, and `type` says how the hair grows.
Give both.
If you name only the cut, the seed still draws the type, and an afro may come out of straight hair.

These cuts look finished, with the types that each was made for:

| Type | Cuts |
| --- | --- |
| `straight`, `wavy` | `crop`, `brushed`, `sidepart`, `slickback`, `quiff`, `pixie`, `bob`, `lob`, `long` |
| `straight`, `wavy`, `curly` | `crewcut`, `ponytail`, `bun` |
| `curly` | `curlytop`, `curlycrop`, `rounded` |
| `coily` | `coilfade`, `coils`, `afro`, `boxbraids`, `cornrows`, `locs` |

The [other cuts](../parameters.md#hair-styles) are experimental: they work and still look rough.
If you name neither a cut nor a length, the seed only draws finished ones.
`describe().finishedStyles` has the list for your own menu.

`length` asks for any finished cut of that length, for example `short` or `bald`.
Where hair of that type has none, you get the finished cut nearest in length: `long` on coily hair gives `afro`.
`shaved` always gives `buzz`, the only cut there is, though it is still experimental.
A `style` wins over a `length`, also when the style was set earlier.
Take it back to change by length:

```ts
await people.change(ana, { hair: { style: 'bob' } })
await people.change(ana, { hair: { style: undefined, length: 'bald' } })
```

### Within a cut

Two people with the same cut do not get the same hair.
These numbers, also in `hair`, vary it without changing the cut:

| Name | Range | What it changes |
| --- | --- | --- |
| `part`, `partAngle` | -1 to 1 | Where the parting lies, from the person's right to their left, and where it runs to: -1 slants over the head, 1 goes straight back |
| `waveSize`, `waveRate` | -1 to 1 | How wide the waves and curls are, and how close together |
| `volumeTop`, `volumeSides`, `volumeBack` | -1 to 1 | How far the hair stands off the head in each place |
| `fall` | -1 to 1 | Lighter hair stands off, heavier hair hangs close |
| `layering` | 0 to 1 | How much shorter some groups of locks are |
| `taper` | -1 to 1 | Blunt or pointed locks |
| `tips` | 0 to 1 | How unevenly the locks end |
| `clumps` | -1 to 1 | How strongly neighboring locks hold together |

```ts
await people.change(ana, { hair: { part: -0.6, volumeTop: 0.5 } })
```

A number that a cut cannot show is kept for the next cut and changes nothing in this one: a shaved head has no parting, straight hair has no waves, and braids only take the parting.
Changing the cut keeps the face and the numbers.
In a slider, most locks stay where they are from one step to the next. Some change length or come to lie on another side, above all when you move the parting.

`color` takes a name such as `darkbrown`, `blond` or `gray`.
`gray` is a whole head of gray hair.
With the other colors, some people get gray hairs as they grow older, and the seed says who.

## Beard

`beard` works for men, which here means a `sex` of 0.5 or more.
Women get none, without an error.
The seed draws no beard, stubble or a short one.
`full`, `mustache` and `goatee` have to be asked for, because they do not look finished yet.

```ts
const joao = await people.add({ seed: 12, sex: 'male', hair: { type: 'wavy', style: 'sidepart', beard: 'short' } }, { at: [-1, 0, 0] })
```

## Clothes

The default outfit is a T-shirt, trousers and closed shoes.
Choose pieces, colors and patterns in the [character file](../character.md).

```ts
const outfit = createCharacter({
  person: ana.person,
  clothes: {
    top: { piece: 'turtleneck', color: '#136766', pattern: 'stripes' },
    bottom: { piece: 'shorts', color: '#334260', pattern: 'plaid' },
    socks: { piece: 'knee', color: '#f1dfb6' },
    shoes: { piece: 'boots', color: '#8e482b' },
  },
})
await people.change(ana, {}, clothesOf(outfit))
```

To change just one color, set `shirt`, `trousers` or `shoes` to any color three.js accepts.

In `people.add` the colors go into the second object, as `clothes`.
In `people.change` they are the third argument:

```ts
await people.change(ana, {}, { shirt: 'navy' })
```

This keeps the person and changes only the shirt, in the next picture.
People in different colors share their shaders, so a new color compiles nothing.
`ana.clothes` keeps the outfit you requested, including the pieces, patterns and any color overrides.
Read `ana.character.clothes` for the full outfit with the seed's default colors filled in.
