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

The link holds the whole character, and this one takes 365 letters.
`fromLink` also reads the older links of the demo, such as `?s=7&hr.style=bob`.

## What a file holds

| Value | What it is | Takes | Unit | May be left out |
| --- | --- | --- | --- | --- |
| `format` | Says that this is one of our characters. | `"humanbuilder3d"` |  |  |
| `version` | Version of the format. | `2` |  |  |
| `name` | What they are called. | up to 40 letters |  | yes |

`clothes` is always there. `mood` and `move` may be left out: the face rests, and the person stands.

This is a whole file:

```json
{
  "format": "humanbuilder3d",
  "version": 2,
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
      "back": -0.27,
      "pelvis": 0.02,
      "head": 0.89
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
      "loss": "none",
      "part": 0.1,
      "partAngle": -0.6,
      "waveSize": 0.68,
      "waveRate": 0.13,
      "volumeTop": 0.7,
      "volumeSides": 0.18,
      "volumeBack": 0.46,
      "fall": 0.24,
      "layering": 0.23,
      "taper": 0.19,
      "tips": 0.56,
      "clumps": -0.05
    },
    "face": {
      "width": -0.29,
      "jaw": -0.55,
      "cheeks": -0.55,
      "forehead": -0.89,
      "noseWidth": 1.6,
      "noseProfile": -0.82,
      "eyes": -0.46,
      "mouth": 1.3,
      "brows": -1.35,
      "browArch": 0.57,
      "eyeSpacing": -0.97,
      "noseBridge": 0.49,
      "noseTip": -0.18,
      "lips": 0.37,
      "chin": -0.22
    },
    "sides": {
      "brows": -0.44,
      "lids": -0.1,
      "smile": 0.75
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
| `person.hair.part` | Side and place of the parting, in cuts that have one: -1 right, 1 left of the person. | -1 to 1 |  |  |
| `person.hair.partAngle` | Where the parting runs to: -1 slanting over the head, 1 straight back. | -1 to 1 |  |  |
| `person.hair.waveSize` | How wide waves, curls and coils are. | -1 to 1 |  |  |
| `person.hair.waveRate` | How closely waves and curls follow each other. | -1 to 1 |  |  |
| `person.hair.volumeTop` | How full the hair is on top. | -1 to 1 |  |  |
| `person.hair.volumeSides` | How full it is at the sides. | -1 to 1 |  |  |
| `person.hair.volumeBack` | How full it is at the back. | -1 to 1 |  |  |
| `person.hair.fall` | From light hair that stands off to heavy hair that hangs close. | -1 to 1 |  |  |
| `person.hair.layering` | How much shorter some groups of locks are than others. | 0 to 1 |  |  |
| `person.hair.taper` | From locks that end bluntly to locks that run to a point. | -1 to 1 |  |  |
| `person.hair.tips` | How uneven the ends are. | 0 to 1 |  |  |
| `person.hair.clumps` | How much neighboring locks hold together. | -1 to 1 |  |  |
| `person.hair.draw` | How chance lays the locks. With 2 each has a draw of its own, and a number moves only what it is about. Left out, they share one, as in every file from before this field: those keep each lock where it was. | `2` |  | yes |
| `person.face.width` | Width of the face at the cheekbones. | -2.5 to 2.5 | standard deviations |  |
| `person.face.jaw` | Width of the jaw at its corners. | -2.5 to 2.5 | standard deviations |  |
| `person.face.cheeks` | How far the cheekbones stand out. | -2.5 to 2.5 | standard deviations |  |
| `person.face.forehead` | How far the forehead stands out. | -2.5 to 2.5 | standard deviations |  |
| `person.face.noseWidth` | Width of the nose at the nostrils. | -2.5 to 2.5 | standard deviations |  |
| `person.face.noseProfile` | How far the whole nose stands out. | -2.5 to 2.5 | standard deviations |  |
| `person.face.eyes` | How wide the eyes are open. | -2.5 to 2.5 | standard deviations |  |
| `person.face.mouth` | Width of the mouth. | -2.5 to 2.5 | standard deviations |  |
| `person.face.brows` | Height of the eyebrows. | -2.5 to 2.5 | standard deviations |  |
| `person.face.browArch` | How high the eyebrows arch. | -2.5 to 2.5 | standard deviations |  |
| `person.face.eyeSpacing` | Distance between the eyes. | -2.5 to 2.5 | standard deviations |  |
| `person.face.noseBridge` | How high the bridge of the nose is. | -2.5 to 2.5 | standard deviations |  |
| `person.face.noseTip` | How far the tip of the nose turns up. | -2.5 to 2.5 | standard deviations |  |
| `person.face.lips` | How full the lips are. | -2.5 to 2.5 | standard deviations |  |
| `person.face.chin` | How far the chin stands out. | -2.5 to 2.5 | standard deviations |  |
| `person.sides.brows` | Which eyebrow sits higher: 1 the left one of the person. | -1 to 1 |  |  |
| `person.sides.lids` | Which eye is open wider. | -1 to 1 |  |  |
| `person.sides.smile` | Which corner of the mouth smiles first and more. | -1 to 1 |  |  |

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

These draws do not change, so a saved character keeps their face.
The seed alone is not enough for that: `createCharacter({ person: { seed: 7 } })` also draws the numbers of face and hair, and a later version may draw others.
An address that the demo wrote before 0.1.0, such as `?s=7`, still gives the person of its day, through `fromLink` or `fromQuery`.

## Files of version 1

The numbers of a single feature of the face, of one side of it and of the hair within its cut came with version 2.
A file or link of version 1 opens as before, looks as before and is written as version 1 again.
Its numbers under `face` were never drawn, and they still are not.
Once you set one of the new numbers, the character becomes version 2: every other number starts at rest, and the posture, the body and the rest of the face stay as they were.
The first number of the hair may also lay the locks anew within the same cut, because hair that is closed along the forehead and at its ends is laid another way. Moving the parting alone does not.

## Numbers of the face and the hair

A number is what it says, whoever the seed gives: 0 adds nothing, and does not bring back what the seed drew.
One that the cut cannot show stays in the file for another cut and changes nothing in this one.

`person.hair.draw` is 2 in every character made now.
Each lock then has a draw of its own, so a number moves only what it is about.
Files of version 2 that the demo wrote before 0.1.0 have no `draw`. They are read and written without it, and each lock grows where it did: do not add it to such a file by hand, or the locks fall in other places.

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
{ "$schema": "./node_modules/humanbuilder3d/schema/character-2.json" }
```

The site has the same file at `/schema/character-2.json`, and `characterSchema()` returns it.
The library never opens the address that stands there.
The schema cannot say that the range of the height depends on the sex, so `readCharacter` has the last word.
For a file with `version: 1`, such as those of the cast, name `character-1.json`.

## Versions

Before 1.0 a new minor version of the library may rename or change functions, and the release notes say so.
A file or a link of a character that any released version wrote opens in every later one, as the same person.

`version` of a file goes up only when something in it comes to mean something else, or when a new value must be there.
New garments, moves and values that may be left out come without a new version.
An older library that meets one of those says that a newer one may know it.
