/** A whole character as the text of a web address: its values one after the other, in an order that only ever grows. */
import { MOODS } from '../head/moods.ts'
import type { CharacterMood } from './character.ts'
import { CharacterError, checked, type Problem } from './check.ts'
import { MOVES, type MoveName } from './lists.ts'
import { FORMAT, VERSION, type Version } from './shape.ts'

/** Which value stands where. A new one goes to the end, whatever it belongs to: links that are out there are read by this order. */
const ORDER = `name person.seed person.sex person.age person.height person.fat person.muscle person.fatPattern
  person.proportions.legs person.proportions.arms person.proportions.shoulders person.proportions.hips person.proportions.neck person.proportions.hands person.proportions.feet person.proportions.head
  person.posture.back person.posture.pelvis person.posture.head person.skin.melanin person.skin.blood person.skin.tan person.skin.freckles
  person.origins.europe person.origins.africa person.origins.americas person.origins.eastAsia person.origins.westAsia
  person.hair.type person.hair.style person.hair.color person.hair.beard person.hair.loss
  clothes.top.piece clothes.top.color clothes.over.piece clothes.over.color clothes.bottom.piece clothes.bottom.color clothes.socks.piece clothes.socks.color clothes.shoes.piece clothes.shoes.color
  mood.name mood.strength move.name move.speed move.depth
  person.face.width person.face.jaw person.face.cheeks person.face.forehead person.face.noseWidth person.face.noseProfile person.face.eyes person.face.mouth
  move.width
  clothes.top.pattern clothes.over.pattern clothes.bottom.pattern clothes.socks.pattern clothes.shoes.pattern
  person.face.brows person.face.browArch person.face.eyeSpacing person.face.noseBridge person.face.noseTip person.face.lips person.face.chin
  person.hair.part person.hair.partAngle person.hair.waveSize person.hair.waveRate person.hair.volumeTop person.hair.volumeSides person.hair.volumeBack
  person.hair.fall person.hair.layering person.hair.taper person.hair.tips person.hair.clumps
  person.sides.brows person.sides.lids person.sides.smile
  person.hair.draw`.split(/\s+/)
const PLACES = new Map(ORDER.map((path, i) => [path, i]))
const NAME = 'character', LONGEST = 2000
const isColor = (path: string) => path.startsWith('clothes.') && path.endsWith('.color')

/** Letters, digits, dots and dashes as they are, and the rest as `*` and two digits for each byte, which no address changes any further. */
const escaped = (text: string) => [...new TextEncoder().encode(text)].map((byte) => { const letter = String.fromCharCode(byte); return /[A-Za-z0-9.-]/.test(letter) ? letter : `*${byte.toString(16).padStart(2, '0')}` }).join('')
function unescaped(text: string): string | undefined {
  if (!/^([A-Za-z0-9.-]|\*[0-9a-f]{2})*$/.test(text)) return undefined
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Uint8Array.from(text.match(/\*..|./g) ?? [], (one) => (one[0] === '*' ? Number.parseInt(one.slice(1), 16) : one.charCodeAt(0))))
  } catch {
    return undefined
  }
}

export function linkOf(character: { version: Version }): string {
  const values = ORDER.map(() => '')
  const walk = (value: unknown, path: string) => {
    if (typeof value === 'object' && value) return Object.entries(value).forEach(([key, one]) => walk(one, path ? `${path}.${key}` : key))
    if (path === 'format' || path === 'version') return
    const at = PLACES.get(path)
    if (at === undefined) throw new Error(`${path} has no place in a link: add it to the end of ORDER in src/character/link.ts`)
    values[at] = path === 'name' ? escaped(value as string) : isColor(path) ? (value as string).slice(1) : String(value).replace(/^(-?)0\./, '$1.')
  }
  walk(character, '')
  while (!values.at(-1)) values.pop()
  return `${NAME}=${[character.version, ...values].join('_')}`
}

/** What a new link says, or undefined where the address has none. */
export function characterIn(query: URLSearchParams) {
  const text = query.get(NAME)
  if (text === null) return undefined
  const no = (why: string) => { throw new CharacterError([{ path: NAME, got: text.slice(0, 60), message: `The ${NAME} in this link ${why}` }]) }
  if (!text) no('is empty.')
  if (text.length > LONGEST) no(`is too long: ${text.length} letters, and at most ${LONGEST}.`)
  const [version, ...values] = text.split('_')
  if (!/^\d{1,9}$/.test(version)) no('does not begin with its version.')
  if (+version <= VERSION && values.length > ORDER.length) no(`has more in it than this ${FORMAT} knows. Update ${FORMAT}, or copy the link again.`)
  const whole: Record<string, unknown> = { format: FORMAT, version: +version }, problems: Problem[] = []
  if (+version <= VERSION) for (const [i, one] of values.entries()) {
    if (!one) continue
    const path = ORDER[i], keys = path.split('.'), last = keys.pop()!, value = path === 'name' ? unescaped(one) : isColor(path) ? `#${one}` : /^-?(\d+(\.\d*)?|\.\d+)(e-?\d+)?$/.test(one) ? Number(one) : one
    if (value === undefined) {
      problems.push({ path, got: one.slice(0, 60), message: `${path} is broken in this link.` })
      continue
    }
    let at = whole
    for (const key of keys) at = (at[key] ??= {}) as Record<string, unknown>
    at[last] = value
  }
  return checked(whole, problems)
}

/** The mood and the move in the older addresses of the demo: ?mood=laugh&force=0.5&do=walk. Whatever they do not understand they leave out, as they always did. */
export function habitsIn(query: URLSearchParams): { mood?: CharacterMood; move?: { name: MoveName } } {
  const mood = query.get('mood') ?? '', force = Number(query.get('force') ?? 1), move = query.get('do') ?? ''
  return {
    ...(Object.hasOwn(MOODS, mood) && { mood: { name: mood as CharacterMood['name'], strength: Number.isNaN(force) ? 1 : Math.min(1, Math.max(0, force)) } }),
    ...(Object.hasOwn(MOVES, move) && { move: { name: move as MoveName } }),
  }
}
