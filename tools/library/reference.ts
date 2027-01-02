/** node tools/library/reference.ts : writes docs/api.md, docs/parameters.md and docs/character.md from the code. docs.test.ts fails when they are out of date. */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe as fields, type Field } from '../../src/index.ts'
import { BEARDS, CURLS, CUTS, LOSS_NAMES, SHADE_NAMES } from '../../src/hair/spec.ts'
import { STYLE_NAMES } from '../../src/hair/styles.ts'
import { ORIGIN_KEYS, PROPORTION_KEYS, SKIN_KEYS } from '../../src/person/person.ts'
import { FACE_TRAITS, HAIR_TRAITS, SIDE_TRAITS } from '../../src/person/traits.ts'
import { MOVES, PATTERNS, PIECES } from '../../src/character/lists.ts'
import { FACE, FORMAT, VERSION, VERSIONS } from '../../src/character/shape.ts'
import { characterPage } from './character.ts'

const root = join(import.meta.dirname, '../..')
const NOTE = '<!-- Written by tools/library/reference.ts from the code. Change the comments in src and run it again. -->'

// ---- every option of a person
const show = (v: number) => String(Math.round(v * 1000) / 1000)
const range = (r?: readonly [number, number]) => (r ? `${show(r[0])} to ${show(r[1])}` : '')
const options = (f: Field) => f.values ? f.values.map((v) => `\`${v}\``).join(', ') : f.female && f.male && range(f.female) !== range(f.male) ? `women ${range(f.female)}, men ${range(f.male)}` : range(f.female)

export function parameters(): string {
  const { person, finishedStyles } = fields(), experimental = STYLE_NAMES.filter((s) => !finishedStyles.includes(s)), rows = person.map((f) => `| \`${f.name}\` | ${f.about} | ${options(f) || (f.unit === '0 or more' ? '0 or more' : 'see below')} | ${f.unit && f.unit !== '0 or more' ? f.unit.replace(/, range from the height$/, '') : ''} | ${f.name === 'seed' ? '1, or the next number in `people.add`' : 'from the seed'} |`)
  return `# Options of a person

${NOTE}

These are the options of \`createPerson\`, \`people.add\` and \`people.change\`.
All of them are optional.
What you leave out is drawn from the \`seed\`, with values that go together, so the same options always give the same person.

\`describe()\` returns this table as plain data, for example to build sliders.

| Option | What it is | Range or values | Unit | Default |
| --- | --- | --- | --- | --- |
${rows.join('\n')}

A name with a dot is an object inside the options: \`skin.melanin\` is \`{ skin: { melanin: 0.6 } }\`.

## Weight, fat and muscle

These three depend on each other, so give two of them at most.
The range of the weight follows from the height and the sex, and \`weightLimits(person)\` returns it in kilograms.

## Origins

An origin leans the shape of the face and the default skin tone.
Only the proportion between the numbers counts.
\`eastAsia\` and \`americas\` use the same face shape.
The faces of two people of the same origin usually differ more than the typical faces of two origins.
To choose the skin tone, use \`skin.melanin\`.

## Hair styles

These cuts look finished: ${finishedStyles.map((s) => `\`${s}\``).join(', ')}.
These are experimental, they work and still look rough: ${experimental.map((s) => `\`${s}\``).join(', ')}.
`
}

/** What a character holds, and how to keep, send and read one. */
export const character = () => characterPage(NOTE)

// ---- the public entry, from the types that the package ships
interface Part { name: string; kind: string; about: string; code: string; members: { about: string; code: string }[] }

const words = (comment: string) => comment.replace(/^\s*\/\*\*|\*\/\s*$/g, '').split('\n').map((l) => l.replace(/^\s*\* ?/, '')).join('\n').trim()
/** Splits a comment into its sentences and its example. */
const told = (about: string) => { const [text, example] = about.split('@example'); return { text: text.trim(), example: example?.trim() } }

/** Reads what \`tsc\` writes, which has one statement or member after the other, each after its comment. */
function parts(file: string): Part[] {
  const out: Part[] = [], lines = readFileSync(file, 'utf8').split('\n')
  let comment = ''
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.trimStart().startsWith('/**')) {
      const from = i
      while (!lines[i].includes('*/')) i++
      comment = words(lines.slice(from, i + 1).join('\n'))
      continue
    }
    const found = line.match(/^export (?:declare )?(class|interface|type|const|function) (\w+)/)
    if (!found) { if (line.trim()) comment = ''; continue }
    const part: Part = { kind: found[1], name: found[2], about: comment, code: '', members: [] }, from = i
    comment = ''
    if (/\{\s*$/.test(line)) while (!/^\}(.*;)?$/.test(lines[i])) i++
    else while (!lines[i].endsWith(';')) i++
    const body = lines.slice(from, i + 1)
    part.code = body.join('\n').replace(/^export (declare )?/, '')
    if (part.kind === 'class' || part.kind === 'interface') {
      let about = ''
      for (let k = 1; k < body.length - 1; k++) {
        if (body[k].trimStart().startsWith('/**')) {
          const start = k
          while (!body[k].includes('*/')) k++
          about = words(body.slice(start, k + 1).join('\n'))
          continue
        }
        const start = k
        let depth = 0
        for (;;) { depth += (body[k].match(/[{(]/g)?.length ?? 0) - (body[k].match(/[})]/g)?.length ?? 0); if (depth <= 0 && body[k].trimEnd().endsWith(';')) break; k++ }
        const code = body.slice(start, k + 1).map((l) => l.slice(4)).join('\n')
        if (!/^private\b/.test(code)) part.members.push({ about, code })
        about = ''
      }
    }
    out.push(part)
  }
  return out
}

/** Follows the `export { ... } from` lines of an entry. */
function entry(types: string, file: string): Part[] {
  const text = readFileSync(join(types, file), 'utf8'), out: Part[] = []
  for (const [, names, from] of text.matchAll(/export (?:type )?\{([^}]+)\} from '([^']+)'/g)) {
    const all = parts(join(types, dirname(file), from.replace(/\.(ts|js)$/, '.d.ts')))
    for (const name of names.split(',').map((n) => n.trim().replace(/^type /, ''))) {
      const part = all.find((p) => p.name === name)
      if (!part) throw new Error(`${name} of ${file} is not in ${from}: mend tools/library/reference.ts`)
      out.push(part)
    }
  }
  return out
}

/** What an entry says itself, and what it hands on by name. */
const whole = (types: string, file: string) => [...parts(join(types, file)), ...entry(types, file)]

const fence = (code: string, how = 'signature') => `\`\`\`ts${how ? ` ${how}` : ''}\n${code}\n\`\`\``
const plain = (code: string) => spelled(code).replace(/\/\*\*[^]*?\*\/\n?/g, '').replace(/\n\s*\n/g, '\n').replace(/^ {4}/gm, '  ').replace(/\n\s+$/g, '\n')
/** Names the code keeps in lists; the page spells them out, or sends the reader to the table where there are many. */
const LISTS: Record<string, readonly (string | number)[]> = { VERSIONS, FACE_TRAITS, HAIR_TRAITS, SIDE_TRAITS, ORIGIN_KEYS, PROPORTION_KEYS, SKIN_KEYS, CURLS, CUTS, BEARDS, LOSS_NAMES, SHADE_NAMES, STYLE_NAMES, FACE }
const oneOf = (names: readonly (string | number)[]) => names.map((n) => (typeof n === 'number' ? n : `'${n}'`)).join(' | '), valuesOf = (name: string) => fields().person.find((f) => f.name === name)!.values!
const spelled = (code: string) => code.replace(/\(typeof (\w+)\)\[number\]/g, (_, list: string) => oneOf(LISTS[list])).replace('typeof FORMAT', `'${FORMAT}'`).replace('typeof VERSION', String(VERSION)).replace(/style\?: StyleName/, `style?: string`).replace(/color\?: Color;/, `color?: ${oneOf(valuesOf('hair.color'))};`).replace(/beard\?: Beard;/, `beard?: ${oneOf(valuesOf('hair.beard'))};`)
/** Types that the code works out from its lists, as a reader would write them. */
const WORKED_OUT: Record<string, string> = {
  Garment: `type Garment<Place> =${Object.entries(PIECES).filter(([, pieces]) => Object.keys(pieces).length).map(([place, pieces]) => `\n  // ${place}\n  | ${Object.keys(pieces).map((piece) => `{ piece: '${piece}'; color: string; pattern?: ${oneOf(PATTERNS)} }`).join(' | ')}`).join('')};`,
  CharacterMove: `type CharacterMove =${Object.entries(MOVES).map(([name, { options }]) => `\n  | { name: '${name}'; ${Object.keys(options).map((key) => `${key}?: number`).join('; ')} }`).join('')};`,
}
const title = ({ code }: { code: string }) => code.match(/^(?:static |readonly |get )*(\w+)/)![1]

/** What the examples call one of them. */
const CALLED: Record<string, string> = { People: 'people', Human: 'human', Crowd: 'crowd', CrowdLists: 'lists', Someone: 'one', CharacterError: 'why' }
function written(part: Part): string {
  const p = { ...part, code: WORKED_OUT[part.name] ?? part.code }
  const { text, example } = told(p.about), head = [`### ${p.name}`, text, example && fence(example, '')]
  if (p.kind !== 'class') return [...head, fence(plain(p.kind === 'interface' && p.members.some((m) => m.about) ? p.code.replace(/\/\*\*([^]*?)\*\//g, (_, c: string) => `// ${words(`/**${c}*/`).split('@example')[0].trim().replace(/\n/g, ' ')}`) : p.code))].filter(Boolean).join('\n\n')
  return [...head, ...p.members.filter((m) => !m.code.startsWith('constructor')).flatMap((m) => {
    const { text: about, example: shown } = told(m.about)
    return [`#### ${m.code.startsWith('static') ? p.name : CALLED[p.name]}.${title(m)}`, about, fence(m.code), shown && fence(shown, '')]
  })].filter(Boolean).join('\n\n')
}

const CROWD = ['Crowd', 'CrowdOptions', 'JoinOptions', 'Move', 'PlayOptions', 'Someone', 'Box'], LISTS_OF_IT = ['CrowdLists', 'ListsOptions', 'Eye', 'openStreet', 'openCrowd', 'CrowdData', 'CrowdNet', 'Table', 'GLSL']
const CHARACTER = ['createCharacter', 'readCharacter', 'writeCharacter', 'toLink', 'fromLink', 'personOf', 'clothesOf', 'characterSchema', 'CharacterError', 'Problem', 'Character', 'Version', 'CharacterOptions', 'CharacterPerson', 'CharacterHair', 'CharacterClothes', 'Garment', 'CharacterMood', 'CharacterMove']
const LATER = ['Actions', 'Action', 'Job', 'Doing', 'Spot', 'Target', 'Vec3', 'Flight', 'Load', 'Held']
export function api(types: string): string {
  const draws = entry(types, 'three/index.d.ts'), record = entry(types, 'index.d.ts'), start = entry(types, 'early.d.ts').filter((p) => p.name === 'early'), one = (name: string) => [...draws, ...record, ...start].find((p) => p.name === name)!
  const cast = whole(types, 'character/cast/index.d.ts'), crowd = [...whole(types, 'crowd/crowd.d.ts'), ...whole(types, 'crowd/lists.d.ts')], ofCrowd = (name: string) => crowd.find((p) => p.name === name)!
  const isThing = (p: Part) => p.kind === 'class' || p.kind === 'function' || p.kind === 'const', used = new Set<string>()
  const section = (name: string, list: Part[]) => { for (const p of list) used.add(p.name); return `## ${name}\n\n${list.map(written).join('\n\n')}` }
  const body = [
    section('People in a scene', ['People', 'Human', 'early', 'PeopleOptions', 'AddOptions', 'PrepareOptions', 'Progress', 'WorkshopOptions', 'Clothes', 'Look', 'Mood'].map(one)),
    section('A character', CHARACTER.map(one)),
    section('The cast', [...cast].sort((a, b) => +isThing(b) - +isThing(a))),
    section('What people do', LATER.map(one)),
    section('A studio', ['createStudio', 'StudioOptions', 'Studio', 'lamps', 'Lamps', 'room'].map(one)),
    section('A crowd', CROWD.map(ofCrowd)),
    section('The lists of a crowd', LISTS_OF_IT.map(ofCrowd)),
    section('The record of a person', record.filter((p) => ![...LATER, ...CHARACTER].includes(p.name)).sort((a, b) => +isThing(b) - +isThing(a))),
  ]
  const missing = [...draws, ...record, ...crowd, ...cast].filter((p) => !used.has(p.name))
  if (missing.length) throw new Error(`no place in docs/api.md for ${missing.map((p) => p.name).join(', ')}`)
  return `# API

${NOTE}

\`humanbuilder3d/three\` has everything on this page but \`early\`, the crowd and the cast.
\`humanbuilder3d/early\` has only that, and does not load three.js.
\`humanbuilder3d/crowd\` has the crowd and its lists, and \`humanbuilder3d/crowd/lists\` the lists alone, without three.js.
\`humanbuilder3d/cast\` has the cast, without three.js.
\`humanbuilder3d\` has only characters and the record of a person. It draws nothing and also runs in a worker or in Node.

The options of a person, with their ranges, are in [parameters.md](parameters.md), and what a character holds is in [character.md](character.md).

${body.join('\n\n')}
`
}

/** The types of the library, written to an empty folder. */
export function withTypes<T>(use: (types: string) => T): T {
  const types = mkdtempSync(join(tmpdir(), 'types-'))
  try {
    execFileSync(join(root, 'node_modules/.bin/tsc'), ['-p', join(root, 'tools/library/tsconfig.json'), '--outDir', types], { stdio: 'inherit' })
    return use(types)
  } finally {
    rmSync(types, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  writeFileSync(join(root, 'docs/parameters.md'), parameters())
  writeFileSync(join(root, 'docs/character.md'), character())
  writeFileSync(join(root, 'docs/api.md'), withTypes(api))
}
