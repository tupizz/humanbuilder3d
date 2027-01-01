# Characters

<!-- Written by tools/library/reference.ts from the code. Change the comments in src and run it again. -->

A character is a person with a name, clothes, a mood and something to do, in one small JSON file.
The page of the demo, the package and your own program all read the same file and show the same person.

```ts
const marta = createCharacter({
  name: 'Marta',
  person: { seed: 7, sex: 'female', age: 46, height: 1.63 },
  clothes: { top: { color: '#c26b3f' } },
  mood: { name: 'smile', strength: 0.5 },
  move: { name: 'walk' },
})
const human = await people.add(marta, { at: [1, 0, 0] })
```

`person` takes the [options of a person](parameters.md), or the record of somebody.
`createCharacter` works out the rest and writes every value into the character.
`people.add` dresses them, puts their mood on their face and starts what they do.

## The cast

Eight characters come with the library, in an entry of their own:

```ts
import { cast } from 'humanbuilder3d/cast'
import { createStudio, People } from 'humanbuilder3d/three'

const studio = await createStudio(document.querySelector('canvas')!)
const people = await People.create({ renderer: studio.renderer, camera: studio.camera })
studio.scene.add(people.object)
studio.onFrame((ms) => people.update(ms))

const { character, color, text } = cast.find(({ id }) => id === 'iris')!
const iris = await people.add({ ...character, move: undefined })
Object.assign(document.body.style, { background: color, color: text })
```

| Name | Age | Height | Hair | Mood | `color` |
| --- | --- | --- | --- | --- | --- |
| Lila (`lila`) | 19 | 1.58 m | `afro` | `grin` | `#f5b52e` |
| Oscar (`oscar`) | 64 | 1.84 m | `crop` | `laugh` | `#2a62ad` |
| Iris (`iris`) | 45 | 1.78 m | `ponytail` | `attention` | `#14635a` |
| Dario (`dario`) | 51 | 1.66 m | `slickback` | `attention` | `#ee7a3c` |
| Alma (`alma`) | 80 | 1.50 m | `bun` | `calm` | `#a98fe0` |
| Hugo (`hugo`) | 24 | 1.95 m | `quiff` | `worry` | `#a6c34a` |
| Clara (`clara`) | 34 | 1.65 m | `lob` | `smile` | `#b3264f` |
| Nilo (`nilo`) | 37 | 1.73 m | `locs` | `doubt` | `#ead9b6` |

Each file also gives the person a walk or a run, which soon takes them out of the picture. `move: undefined` keeps them where you put them.
`color` is for the page around them, and `text` is dark or light, whichever reads well on it.
The files are in the package too, such as `humanbuilder3d/cast/iris.json`, to begin a character of your own from.

## Save and open

```ts
const text = writeCharacter(ana.character)
localStorage.setItem('ana', text)

const again = await people.add(readCharacter(localStorage.getItem('ana')!), { at: [2, 0, 0] })
```

`human.character` is the character as it is now, after every change, `feel` and `do`.
Where somebody stands, a walk to a place and what they hold belong to your scene, so a character does not have them.

`createCharacter`, `readCharacter` and the other functions on this page also come from `humanbuilder3d`, which needs no three.js and runs in a worker and in Node.

To change something, make another one from it:

```ts
const before = ana.character
const after = createCharacter({ ...before, person: changePerson(personOf(before), { height: 1.7 }) })
await people.change(ana, personOf(after), clothesOf(after))
```

## Send a link

```ts
const address = `https://example.com/play?${toLink(ana.character)}`
const { name, person } = fromLink(address)
```

The link holds the whole character, and this one takes 230 letters.
`fromLink` also reads the older links of the demo, such as `?s=7&hr.style=bob`.

## What a file holds

| Value | What it is | Takes | Unit | May be left out |
| --- | --- | --- | --- | --- |
| `format` | Says that this is one of our characters. | `"humanbuilder3d"` |  |  |
| `version` | Version of the format. | `1` |  |  |
| `name` | What they are called. | up to 40 letters |  | yes |

`clothes` is always there. `mood` and `move` may be left out: the face rests, and the person stands.

This is a whole file:

```json
{
  "format": "humanbuilder3d",
  "version": 1,
  "name": "Marta Luz",
  "person": {
    "seed": 2026,
    "sex": 0,
    "age": 46,
    "height": 1.63,
    "fat": 0.35,
    "muscle": 16.1,
    "fatPattern": 0.31,
    "proportions": {
      "legs": -0.42,
      "arms": 0.13,
      "shoulders": 0.2,
      "hips": 0.9,
      "neck": -0.31,
      "hands": 0.05,
      "feet": -0.77,
      "head": 0.4
    },
    "posture": {
      "back": 0.6,
      "pelvis": -0.2,
      "head": 1.1
    },
    "skin": {
      "melanin": 0.57,
      "blood": 0.44,
      "tan": 0.2,
      "freckles": 0.02
    },
    "origins": {
      "europe": 0.4,
      "africa": 0.45,
      "americas": 0.12,
      "eastAsia": 0,
      "westAsia": 0.03
    },
    "hair": {
      "type": "curly",
      "style": "rounded",
      "color": "darkbrown",
      "beard": "none",
      "loss": "none"
    },
    "face": {
      "jaw": 0.5
    }
  },
  "clothes": {
    "top": {
      "piece": "tshirt",
      "color": "#c26b3f"
    },
    "bottom": {
      "piece": "trousers",
      "color": "#2f3b52"
    },
    "shoes": {
      "piece": "shoes",
      "color": "#35322f"
    }
  },
  "mood": {
    "name": "grin",
    "strength": 0.35
  },
  "move": {
    "name": "walk",
    "speed": 1.1
  }
}
```

### The person

| Value | What it is | Takes | Unit | May be left out |
| --- | --- | --- | --- | --- |
| `person.seed` | What has no name or number here still comes from it, such as where each hair grows. | a whole number, 0 or more |  |  |
| `person.sex` | 0 is female, 1 is male, and anything between. | 0 to 1 |  |  |
| `person.age` | Age. Adults only. | 18 to 90 | years |  |
| `person.height` | Barefoot height. | women 1.4 to 1.92, men 1.5 to 2.08 | m |  |
| `person.fat` | Share of the weight that is fat. | women 0.16 to 0.48, men 0.08 to 0.42 |  |  |
| `person.muscle` | Fat-free mass index. | women 14 to 19.5, men 17 to 24 | kg/m2 |  |
| `person.fatPattern` | Where the fat goes: 0 hips and thighs, 1 belly. | 0 to 1 |  |  |
| `person.proportions.legs` | Larger or smaller legs than people of this size usually have. | -2.5 to 2.5 | standard deviations |  |
| `person.proportions.arms` | Larger or smaller arms than people of this size usually have. | -2.5 to 2.5 | standard deviations |  |
| `person.proportions.shoulders` | Larger or smaller shoulders than people of this size usually have. | -1.5 to 1.5 | standard deviations |  |
| `person.proportions.hips` | Larger or smaller hips than people of this size usually have. | -2.5 to 2.5 | standard deviations |  |
| `person.proportions.neck` | Larger or smaller neck than people of this size usually have. | -2.5 to 2.5 | standard deviations |  |
| `person.proportions.hands` | Larger or smaller hands than people of this size usually have. | -2.5 to 2.5 | standard deviations |  |
| `person.proportions.feet` | Larger or smaller feet than people of this size usually have. | -2.5 to 2.5 | standard deviations |  |
| `person.proportions.head` | Larger or smaller head than people of this size usually have. | -2.5 to 2.5 | standard deviations |  |
| `person.posture.back` | How round the upper back is. | -2.5 to 2.5 | standard deviations |  |
| `person.posture.pelvis` | How far the pelvis tips forward. | -2.5 to 2.5 | standard deviations |  |
| `person.posture.head` | How far ahead the head is carried. | -2.5 to 2.5 | standard deviations |  |
| `person.skin.melanin` | How dark the skin is. | 0 to 1 |  |  |
| `person.skin.blood` | How red it is. | 0 to 1 |  |  |
| `person.skin.tan` | How much sun it had. | 0 to 1 |  |  |
| `person.skin.freckles` | Kept with the person, but not drawn yet. | 0 to 1 |  |  |
| `person.origins.europe` | Weight of this group in the blend of face shapes. | 0 or more |  |  |
| `person.origins.africa` | Weight of this group in the blend of face shapes. | 0 or more |  |  |
| `person.origins.americas` | Weight of this group in the blend of face shapes. | 0 or more |  |  |
| `person.origins.eastAsia` | Weight of this group in the blend of face shapes. | 0 or more |  |  |
| `person.origins.westAsia` | Weight of this group in the blend of face shapes. | 0 or more |  |  |
| `person.hair.type` | How the hair grows. | `straight`, `wavy`, `curly`, `coily` |  |  |
| `person.hair.style` | The cut, or bald. | `bald`, `buzz`, `crewcut`, `crop`, `brushed`, `sidepart`, `slickback`, `quiff`, `curlytop`, `coilfade`, `pixie`, `bixie`, `curlycrop`, `coils`, `curtains`, `flow`, `bob`, `frenchbob`, `lob`, `shag`, `rounded`, `afro`, `bigafro`, `long`, `layers`, `longbangs`, `wolf`, `ponytail`, `hightail`, `bun`, `puff`, `boxbraids`, `cornrows`, `locs`, `twists` |  |  |
| `person.hair.color` | Color of the hair. | `black`, `darkbrown`, `brown`, `lightbrown`, `blond`, `red`, `gray` |  |  |
| `person.hair.beard` | The beard. Women have none, whatever stands here. | `none`, `stubble`, `short`, `full`, `mustache`, `goatee` |  |  |
| `person.hair.loss` | How much hair is lost. Left out, age and seed say it. | `none`, `temples`, `crown`, `ring` |  | yes |
| `person.face.width` | Kept, but not drawn yet. | -2.5 to 2.5 | standard deviations | yes |
| `person.face.jaw` | Kept, but not drawn yet. | -2.5 to 2.5 | standard deviations | yes |
| `person.face.cheeks` | Kept, but not drawn yet. | -2.5 to 2.5 | standard deviations | yes |
| `person.face.forehead` | Kept, but not drawn yet. | -2.5 to 2.5 | standard deviations | yes |
| `person.face.noseWidth` | Kept, but not drawn yet. | -2.5 to 2.5 | standard deviations | yes |
| `person.face.noseProfile` | Kept, but not drawn yet. | -2.5 to 2.5 | standard deviations | yes |
| `person.face.eyes` | Kept, but not drawn yet. | -2.5 to 2.5 | standard deviations | yes |
| `person.face.mouth` | Kept, but not drawn yet. | -2.5 to 2.5 | standard deviations | yes |

### The clothes

Each slot takes one garment with a `piece` and a `color`.
For a print, set `pattern` to one of `stripes`, `plaid`, `blocks`.
Omit it for a solid color.

[GLB export](export.md) includes the pieces in the last column, with their colors and prints.
A sock covered by a boot has no separate mesh.

| Place | Garments | May be left out | GLB |
| --- | --- | --- | --- |
| `top` | `tshirt`: A T-shirt. `turtleneck`: A folded collar and long sleeves. |  | `tshirt`, `turtleneck` |
| `over` | none yet | yes | none |
| `bottom` | `trousers`: Long trousers. `shorts`: Shorts ending above the knee. |  | `trousers`, `shorts` |
| `socks` | `ankle`: Ankle socks. `knee`: Socks ending below the knee. | yes | `ankle`, `knee` |
| `shoes` | `shoes`: Closed shoes. `sneakers`: Low lace-up sneakers. `boots`: Lace-up boots. |  | `shoes`, `sneakers`, `boots` |

### The mood

| Value | What it is | Takes | Unit | May be left out |
| --- | --- | --- | --- | --- |
| `mood.name` | The expression. | `calm`, `smile`, `grin`, `laugh`, `attention`, `doubt`, `worry`, `tired` |  |  |
| `mood.strength` | How strong it is. | 0 to 1 |  |  |

### The move

| `move.name` | What it is | Options |
| --- | --- | --- |
| `walk` | Walks ahead. | `speed`: 0.2 to 2.5 m/s. Left out, this person walks and runs at their own pace. |
| `run` | Runs ahead. | `speed`: 0.2 to 7 m/s. Left out, this person walks and runs at their own pace. |
| `wave` | Greets with one hand. | `width`: 0 to 1. From a small wave to a broad one. |
| `talk` | Gestures while speaking. |  |
| `crouch` | Goes down and stays there. | `depth`: 0 to 1. How far down. Left out, all the way. |

A move is something that a person can go on doing alone, anywhere.
A character saves the width of a wave.
Choose the waving hand and walking speed in your scene, along with each speaker's turn in a conversation.
Pointing at a place, taking a thing and climbing stairs need something from your scene. Ask for them with `human.do`.

## What the seed still decides

Whatever has a name or a number is in the file. These come from `person.seed`:

- the shape of the face, within the blend of `origins`, and its moles
- the color of the eyes
- where each hair grows, how long the locks are within a cut, and how much of the hair is gray at this age
- how much hair is lost, when `loss` is left out
- small differences of the body, the breath and the pace of their walk

These draws do not change for characters of version 1, so the seed goes on giving the same face.

## When something is wrong

A character that cannot be read throws a `CharacterError`, with everything that is wrong at once:

```ts
try {
  readCharacter('{ "format": "humanbuilder3d" }')
} catch (why) {
  if (why instanceof CharacterError) for (const { path, message } of why.problems) console.log(path, message)
}
```

For a file with three mistakes, `message` is:

```text
This character has 3 problems:
- person.age is 12, outside 18 to 90 years.
- person.hair.style is "bobb", and there is no such name. Did you mean "bob"? It takes bald, buzz, crewcut, crop, brushed, sidepart, slickback, quiff, curlytop, coilfade, pixie, bixie, curlycrop, coils, curtains, flow, bob, frenchbob, lob, shag, rounded, afro, bigafro, long, layers, longbangs, wolf, ponytail, hightail, bun, puff, boxbraids, cornrows, locs, twists.
- clothes.top.piece is "jacket", and there is no such piece. It takes tshirt, turtleneck. A newer humanbuilder3d may know more.
```

Each problem has `path`, `got`, `message` and, where there is a list of names, `accepts` and `nearest`.

## Files from strangers

The reader takes at most 16,384 letters, a name of at most 40 letters, colors as `#rrggbb`, and no key that it does not know.
A file cannot name an address or a picture, so opening one fetches nothing.

A name and the messages above repeat what somebody wrote. Put them on a page as text:

```ts
document.querySelector('h1')!.textContent = ana.character.name ?? 'Ana'
```

Never use `innerHTML` for them.

## Write one by hand

A JSON Schema lets an editor complete the names and mark mistakes.
Name it in the first line of the file:

```json
{ "$schema": "./node_modules/humanbuilder3d/schema/character-1.json" }
```

The site has the same file at `/schema/character-1.json`, and `characterSchema()` returns it.
The library never opens the address that stands there.
The schema cannot say that the range of the height depends on the sex, so `readCharacter` has the last word.

## Versions

`version` goes up only when something in a file comes to mean something else, or when a new value must be there.
New garments, moves and values that may be left out come without a new version.
An older library that meets one of those says that a newer one may know it.
