/** docs/character.md: what a character holds, from the same table that reads one. reference.ts writes it. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CharacterError, readCharacter, toLink, writeCharacter } from '../../src/index.ts'
import { cast } from '../../src/character/cast/index.ts'
import { LONGEST } from '../../src/character/check.ts'
import { COVERED, MOVES, PATTERNS, PIECES } from '../../src/character/lists.ts'
import { glbPieces } from '../../src/export/pieces.ts'
import { limits } from '../../src/person/person.ts'
import { LONGEST_NAME, SHAPE, VERSION, type Fields, type Rule } from '../../src/character/shape.ts'

const sample = readCharacter(readFileSync(join(import.meta.dirname, '../../src/character/samples/character-2.json'), 'utf8'))
const show = (v: number) => String(Math.round(v * 1000) / 1000), between = ([least, most]: readonly [number, number]) => `${show(least)} to ${show(most)}`, code = (names: readonly string[]) => names.map((n) => `\`${n}\``).join(', ')

function takes(rule: Rule): string {
  switch (rule.is) {
    case 'number': return rule.of ? `women ${between(limits(30, 0)[rule.of])}, men ${between(limits(30, 1)[rule.of])}` : rule.range[1] > 1e5 ? `${rule.whole ? 'a whole number, ' : ''}0 or more` : between(rule.range)
    case 'name': return code(rule.names)
    case 'color': return '`#rrggbb`'
    case 'text': return `up to ${rule.most} letters`
    case 'just': return `\`${JSON.stringify(rule.value)}\``
    default: return ''
  }
}
/** One row for each value, with its whole path. */
const rows = ({ fields, free }: Fields, path: string): string[] => Object.entries(fields).flatMap(([key, rule]) => {
  const name = `${path}${key}`
  if (rule.is === 'fields') return rows(free.includes(key) ? { ...rule, free: Object.keys(rule.fields) } : rule, `${name}.`)
  if (rule.is === 'kinds') return []
  return [`| \`${name}\` | ${rule.about} | ${takes(rule)} | ${'unit' in rule && rule.unit ? rule.unit : ''} | ${free.includes(key) ? 'yes' : ''} |`]
})
const table = (rule: Fields, path: string) => `| Value | What it is | Takes | Unit | May be left out |\n| --- | --- | --- | --- | --- |\n${rows(rule, path).join('\n')}`

/** What the library really says about a file with three mistakes in it. */
const said = (() => {
  const broken = structuredClone(sample) as unknown as { person: { age: number; hair: { style: string } }; clothes: { top: { piece: string } } }
  Object.assign(broken.person, { age: 12 })
  broken.person.hair.style = 'bobb'
  broken.clothes.top.piece = 'jacket'
  try { readCharacter(broken) } catch (why) { if (why instanceof CharacterError) return why.message }
  throw new Error('docs/character.md shows three mistakes, and nobody found them')
})()

export function characterPage(note: string): string {
  const { person, clothes: _, mood, move: __, ...own } = SHAPE.fields
  const pieces = Object.entries(PIECES).map(([place, names]) => {
    const glb = glbPieces.get(place)
    return `| \`${place}\` | ${Object.entries(names).map(([name, about]) => `\`${name}\`: ${about}`).join(' ') || 'none yet'} | ${(COVERED as readonly string[]).includes(place) ? '' : 'yes'} | ${glb ? code(glb) : 'none'} |`
  })
  const moves = Object.entries(MOVES).map(([name, { about, options }]) => `| \`${name}\` | ${about} | ${Object.entries(options).map(([key, { range, unit, about }]) => `\`${key}\`: ${show(range[0])} to ${show(range[1])}${unit && ` ${unit}`}. ${about}`).join(' ')} |`)
  return `# Characters

${note}

A character is a person with a name, clothes, a mood and something to do, in one small JSON file.
The page of the demo, the package and your own program all read the same file and show the same person.

\`\`\`ts
const marta = createCharacter({
  name: 'Marta',
  person: { seed: 7, sex: 'female', age: 46, height: 1.63 },
  clothes: { top: { color: '#c26b3f' } },
  mood: { name: 'smile', strength: 0.5 },
  move: { name: 'walk' },
})
const human = await people.add(marta, { at: [1, 0, 0] })
\`\`\`

\`person\` takes the [options of a person](parameters.md), or the record of somebody.
\`createCharacter\` works out the rest and writes every value into the character.
\`people.add\` dresses them, puts their mood on their face and starts what they do.

## The cast

Eight characters come with the library, in an entry of their own:

\`\`\`ts
import { cast } from 'humanbuilder3d/cast'
import { createStudio, People } from 'humanbuilder3d/three'

const studio = await createStudio(document.querySelector('canvas')!)
const people = await People.create({ renderer: studio.renderer, camera: studio.camera })
studio.scene.add(people.object)
studio.onFrame((ms) => people.update(ms))

const { character, color, text } = cast.find(({ id }) => id === 'iris')!
const iris = await people.add({ ...character, move: undefined })
Object.assign(document.body.style, { background: color, color: text })
\`\`\`

| Name | Age | Height | Hair | Mood | \`color\` |
| --- | --- | --- | --- | --- | --- |
${cast.map(({ id, color, character: { name, person, mood } }) => `| ${name} (\`${id}\`) | ${person.age} | ${person.height.toFixed(2)} m | \`${person.hair.style}\` | \`${mood!.name}\` | \`${color}\` |`).join('\n')}

Each file also gives the person a walk or a run, which soon takes them out of the picture. \`move: undefined\` keeps them where you put them.
\`color\` is for the page around them, and \`text\` is dark or light, whichever reads well on it.
The files are in the package too, such as \`humanbuilder3d/cast/iris.json\`, to begin a character of your own from.

## Save and open

\`\`\`ts
const text = writeCharacter(ana.character)
localStorage.setItem('ana', text)

const again = await people.add(readCharacter(localStorage.getItem('ana')!), { at: [2, 0, 0] })
\`\`\`

\`human.character\` is the character as it is now, after every change, \`feel\` and \`do\`.
Where somebody stands, a walk to a place and what they hold belong to your scene, so a character does not have them.

\`createCharacter\`, \`readCharacter\` and the other functions on this page also come from \`humanbuilder3d\`, which needs no three.js and runs in a worker and in Node.

To change something, make another one from it:

\`\`\`ts
const before = ana.character
const after = createCharacter({ ...before, person: changePerson(personOf(before), { height: 1.7 }) })
await people.change(ana, personOf(after), clothesOf(after))
\`\`\`

## Send a link

\`\`\`ts
const address = \`https://example.com/play?\${toLink(ana.character)}\`
const { name, person } = fromLink(address)
\`\`\`

The link holds the whole character, and this one takes ${toLink(sample).length} letters.
\`fromLink\` also reads the older links of the demo, such as \`?s=7&hr.style=bob\`.

## What a file holds

${table({ is: 'fields', fields: own, free: SHAPE.free }, '')}

\`clothes\` is always there. \`mood\` and \`move\` may be left out: the face rests, and the person stands.

This is a whole file:

\`\`\`json
${writeCharacter(sample).trim()}
\`\`\`

### The person

${table(person as Fields, 'person.')}

### The clothes

Each slot takes one garment with a \`piece\` and a \`color\`.
For a print, set \`pattern\` to one of ${code(PATTERNS)}.
Omit it for a solid color.

[GLB export](export.md) includes the pieces in the last column, with their colors and prints.
A sock covered by a boot has no separate mesh.

| Place | Garments | May be left out | GLB |
| --- | --- | --- | --- |
${pieces.join('\n')}

### The mood

${table(mood as Fields, 'mood.')}

### The move

| \`move.name\` | What it is | Options |
| --- | --- | --- |
${moves.join('\n')}

A move is something that a person can go on doing alone, anywhere.
A character saves the width of a wave.
Choose the waving hand and walking speed in your scene, along with each speaker's turn in a conversation.
Pointing at a place, taking a thing and climbing stairs need something from your scene. Ask for them with \`human.do\`.

## What the seed still decides

Whatever has a name or a number is in the file. These come from \`person.seed\`:

- the shape of the face, within the blend of \`origins\`, and its moles
- the color of the eyes
- where each hair grows, how long the locks are within a cut, and how much of the hair is gray at this age
- how much hair is lost, when \`loss\` is left out
- small differences of the body, the breath and the pace of their walk

These draws do not change, so a saved character keeps their face.
The seed alone is not enough for that: \`createCharacter({ person: { seed: 7 } })\` also draws the numbers of face and hair, and a later version may draw others.
An address that the demo wrote before 0.1.0, such as \`?s=7\`, still gives the person of its day, through \`fromLink\` or \`fromQuery\`.

## Files of version 1

The numbers of a single feature of the face, of one side of it and of the hair within its cut came with version 2.
A file or link of version 1 opens as before, looks as before and is written as version 1 again.
Its numbers under \`face\` were never drawn, and they still are not.
Once you set one of the new numbers, the character becomes version 2: every other number starts at rest, and the posture, the body and the rest of the face stay as they were.
The first number of the hair may also lay the locks anew within the same cut, because hair that is closed along the forehead and at its ends is laid another way. Moving the parting alone does not.

## Numbers of the face and the hair

A number is what it says, whoever the seed gives: 0 adds nothing, and does not bring back what the seed drew.
One that the cut cannot show stays in the file for another cut and changes nothing in this one.

\`person.hair.draw\` is 2 in every character made now.
Each lock then has a draw of its own, so a number moves only what it is about.
Files of version 2 that the demo wrote before 0.1.0 have no \`draw\`. They are read and written without it, and each lock grows where it did: do not add it to such a file by hand, or the locks fall in other places.

## When something is wrong

A character that cannot be read throws a \`CharacterError\`, with everything that is wrong at once:

\`\`\`ts
try {
  readCharacter('{ "format": "humanbuilder3d" }')
} catch (why) {
  if (why instanceof CharacterError) for (const { path, message } of why.problems) console.log(path, message)
}
\`\`\`

For a file with three mistakes, \`message\` is:

\`\`\`text
${said}
\`\`\`

Each problem has \`path\`, \`got\`, \`message\` and, where there is a list of names, \`accepts\` and \`nearest\`.

## Files from strangers

The reader takes at most ${LONGEST.toLocaleString('en-US')} letters, a name of at most ${LONGEST_NAME} letters, colors as \`#rrggbb\`, and no key that it does not know.
A file cannot name an address or a picture, so opening one fetches nothing.

A name and the messages above repeat what somebody wrote. Put them on a page as text:

\`\`\`ts
document.querySelector('h1')!.textContent = ana.character.name ?? 'Ana'
\`\`\`

Never use \`innerHTML\` for them.

## Write one by hand

A JSON Schema lets an editor complete the names and mark mistakes.
Name it in the first line of the file:

\`\`\`json
{ "$schema": "./node_modules/humanbuilder3d/schema/character-${VERSION}.json" }
\`\`\`

The site has the same file at \`/schema/character-${VERSION}.json\`, and \`characterSchema()\` returns it.
The library never opens the address that stands there.
The schema cannot say that the range of the height depends on the sex, so \`readCharacter\` has the last word.
For a file with \`version: 1\`, such as those of the cast, name \`character-1.json\`.

## Versions

Before 1.0 a new minor version of the library may rename or change functions, and the release notes say so.
A file or a link of a character that any released version wrote opens in every later one, as the same person.

\`version\` of a file goes up only when something in it comes to mean something else, or when a new value must be there.
New garments, moves and values that may be left out come without a new version.
An older library that meets one of those says that a newer one may know it.
`
}
