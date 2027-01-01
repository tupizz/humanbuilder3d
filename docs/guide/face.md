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
There is no option for a single feature, such as the nose or the color of the eyes.
To find a face, keep the other options and try other seeds.

Age, sex and weight show in the face too.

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
