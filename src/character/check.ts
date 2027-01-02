/** Reads what somebody hands in as a character, and says everything that is wrong with it at once. Nothing is mended or left out in silence. */
import { limits, type Range } from '../person/person.ts'
import type { Character, CharacterClothes } from './character.ts'
import { FORMAT, SHAPE, SHAPES, VERSION, VERSIONS, type Fields, type Rule, type Version } from './shape.ts'

/** One thing that is wrong with a character. */
export interface Problem {
  /** Where it is, such as `clothes.top.piece`; empty for the whole. */
  path: string
  /** What stands there, cut short; undefined when nothing does. */
  got?: string | number | boolean | null
  /** The names that are taken there, when there is a list of them. */
  accepts?: readonly string[]
  /** The name of that list which is written most alike, if one is near. */
  nearest?: string
  /** All of it in one sentence for people. It holds what was handed in, so a page shows it as text and never as HTML. */
  message: string
}

/** Says why a character cannot be read. `message` names every problem, and `problems` has them one by one. */
export class CharacterError extends Error {
  readonly problems: readonly Problem[]
  constructor(problems: readonly Problem[]) {
    const lines = problems.slice(0, SAID).map((p) => p.message), more = problems.length - lines.length
    super(lines.length === 1 ? lines[0] : `This character has ${problems.length} problems:\n${lines.map((line) => `- ${line}`).join('\n')}${more > 0 ? `\n- and ${more} more.` : ''}`)
    this.name = 'CharacterError'
    this.problems = problems
  }
}

/** Names and keys are added without another version of the format. */
const NEWER = ` A newer ${FORMAT} may know more.`
/** Problems that are written out, and letters of what came that are repeated. */
const SAID = 30, SHOWN = 60
/** Letters of a file; a whole character has about 1500. */
export const LONGEST = 16_384
/** Colors are written in one way, so that a file cannot name anything to be fetched. */
export const COLOR = /^#[0-9a-f]{6}$/i
/** No line breaks and the like, nothing that turns the direction of the text around, and no half of a letter. */
export const PLAIN = '^[^\\p{Cc}\\p{Cs}\\u2028\\u2029\\u202a-\\u202e\\u2066-\\u2069]+$'
const plain = new RegExp(PLAIN, 'u')

const cut = (text: string) => { const all = [...text.slice(0, SHOWN * 2)]; return all.length > SHOWN ? `${all.slice(0, SHOWN).join('')}...` : text }
const told = (value: unknown): Problem['got'] => (typeof value === 'string' ? cut(value) : value === undefined || value === null || typeof value === 'number' || typeof value === 'boolean' ? value : Array.isArray(value) ? 'a list' : 'an object')
const seen = (value: unknown) => (typeof value === 'string' ? JSON.stringify(cut(value)) : String(told(value)))
const list = (names: readonly string[]) => names.join(', ')
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Letters to add, drop or change to get from one name to the other. */
function apart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let k = 1; k <= b.length; k++) next[k] = Math.min(row[k] + 1, next[k - 1] + 1, row[k - 1] + +(a[i - 1] !== b[k - 1]))
    row = next
  }
  return row[b.length]
}
export function nearest(name: string, names: readonly string[]): string | undefined {
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, ''), own = plain(name.slice(0, SHOWN))
  const [best] = names.map((one) => ({ one, far: apart(own, plain(one)) })).sort((a, b) => a.far - b.far)
  return best && best.far <= Math.max(1, Math.floor(Math.min(own.length, best.one.length) / 3)) ? best.one : undefined
}

/** Is this field known in the newest version? `path` is where it stands, such as person.face.chin. */
const inNewest = (path: string) => !!path.split('.').reduce<Rule | undefined>((rule, key) => (rule?.is === 'fields' && Object.hasOwn(rule.fields, key) ? rule.fields[key] : undefined), SHAPE)

function reader(source?: unknown) {
  const problems: Problem[] = [], wrong = (path: string, got: unknown, why: string, more: Partial<Problem> = {}) => void problems.push({ path, got: told(got), ...more, message: `${path ? `${path} ` : ''}${why}` })
  const named = (path: string, value: string, names: readonly string[], what: string) => {
    const near = nearest(value, names)
    wrong(path, value, `is ${seen(value)}, and there is no such ${what}.${near ? ` Did you mean "${near}"?` : ''} It takes ${list(names)}.${near ? '' : NEWER}`, { accepts: names, ...(near && { nearest: near }) })
  }
  /** the sex says how tall, fat and strong somebody can be */
  const given = isObject(source) && Object.hasOwn(source, 'person') && isObject(source.person) && Object.hasOwn(source.person, 'sex') ? source.person.sex : undefined
  const bodies = typeof given === 'number' && given >= 0 && given <= 1 ? limits(30, given) : undefined, whose = given === 0 ? ' for a woman' : given === 1 ? ' for a man' : ` for a sex of ${String(given)}`

  const object = (rule: Fields, value: Record<string, unknown>, path: string, by?: string): Record<string, unknown> => {
    const out: Record<string, unknown> = {}, under = (key: string) => (path ? `${path}.${key}` : key), known = [...(by ? [by] : []), ...Object.keys(rule.fields)]
    if (by) out[by] = value[by]
    for (const [key, one] of Object.entries(rule.fields)) {
      if (Object.hasOwn(value, key) && value[key] !== undefined) out[key] = read(one, value[key], under(key))
      else if (!rule.free.includes(key)) wrong(under(key), undefined, 'is missing.')
    }
    for (const key of Object.keys(value)) {
      if (known.includes(key) || value[key] === undefined) continue
      // editors look for the schema of a file here; it is never opened
      if (key === '$schema' && !path && typeof value[key] === 'string') continue
      if (isObject(source) && source.version !== VERSION && inNewest(under(key))) { wrong(under(key), value[key], `is a field of version ${VERSION}, and this character has "version": ${String(source.version)}.`, { accepts: known }); continue }
      const near = nearest(key, known), hint = rule.hints && Object.hasOwn(rule.hints, key) ? rule.hints[key] : undefined
      wrong(under(cut(key)), value[key], `is not known here. ${hint ?? `${near ? `Did you mean "${near}"? ` : ''}There is ${list(known)}.${near ? '' : NEWER}`}`, { accepts: known, ...(near && !hint && { nearest: near }) })
    }
    if (rule.some && Object.keys(rule.fields).every((key) => value[key] === 0)) wrong(path, value, 'needs at least one weight above 0.')
    return out
  }
  const read = (rule: Rule, value: unknown, path: string): unknown => {
    switch (rule.is) {
      case 'number': {
        const [least, most]: Range = (rule.of && bodies?.[rule.of]) ?? rule.range, unit = rule.unit ? ` ${rule.unit}` : ''
        if (typeof value !== 'number' || !Number.isFinite(value)) return wrong(path, value, `is ${seen(value)}, and must be a number from ${least} to ${most}${unit}.`)
        // what the ranges themselves round away is not worth an error
        if (value < least - 1e-6 || value > most + 1e-6) return wrong(path, value, `is ${value}, outside ${least} to ${most}${unit}${rule.of && bodies ? whose : ''}.`)
        if (rule.whole && !Number.isInteger(value)) return wrong(path, value, `is ${value}, and must be a whole number.`)
        // a file knows no 0 below 0
        return value + 0
      }
      case 'name':
        if (typeof value === 'string' && rule.names.includes(value)) return value
        return named(path, typeof value === 'string' ? value : String(told(value)), rule.names, 'name')
      case 'color':
        return typeof value === 'string' && COLOR.test(value) ? value.toLowerCase() : wrong(path, value, `is ${seen(value)}, and must be a color such as "#8a5b50": # and six digits.`)
      case 'text':
        if (typeof value !== 'string' || !value.trim()) return wrong(path, value, 'must be a text of at least one letter, or be left out.')
        // a letter may take two places
        if (value.length > rule.most * 2 || [...value].length > rule.most) return wrong(path, value, `is longer than ${rule.most} letters.`)
        return plain.test(value) ? value : wrong(path, value, 'has letters that cannot be shown, such as a line break.')
      case 'just':
        return value === rule.value ? value : wrong(path, value, `is ${seen(value)}, and must be ${JSON.stringify(rule.value)}.`)
      case 'fields':
        return isObject(value) ? object(rule, value, path) : wrong(path, value, `is ${seen(value)}, and must be an object with ${list(Object.keys(rule.fields))}.`)
      case 'kinds': {
        const names = Object.keys(rule.kinds), { by } = rule
        if (!isObject(value)) return wrong(path, value, `is ${seen(value)}, and must be an object with ${by}.`)
        const kind = Object.hasOwn(value, by) ? value[by] : undefined
        if (kind === undefined) return wrong(`${path}.${by}`, undefined, `is missing. It takes ${list(names)}.`, { accepts: names })
        if (typeof kind !== 'string' || !names.includes(kind)) return named(`${path}.${by}`, typeof kind === 'string' ? kind : String(told(kind)), names, by)
        return object(rule.kinds[kind], value, path, by)
      }
    }
  }
  return { read, wrong, problems }
}

/** Validate only the supplied garments. Body edits keep the already checked set. */
export function checkedClothes(source: unknown): CharacterClothes {
  const { read, problems } = reader()
  const pieces = read(SHAPE.fields.clothes, source, 'clothes')
  if (problems.length) throw new CharacterError(problems)
  return pieces as CharacterClothes
}

export function check(source: unknown): { character: Character; problems: Problem[] } {
  const { read, wrong, problems } = reader(source)
  if (!isObject(source)) wrong('', source, `A character is an object with ${list(Object.keys(SHAPE.fields))}, and this is ${source === undefined ? 'nothing' : seen(source)}.`)
  else if (Object.hasOwn(source, 'version') && Number.isInteger(source.version) && (source.version as number) > VERSION) wrong('version', source.version, `is ${String(source.version)}, and this ${FORMAT} reads up to ${VERSION}. Update ${FORMAT} to open this character.`)
  else if (!VERSIONS.includes(source.version as Version)) {
    // which fields there are is for the version to say: nothing else can be told of this file yet
    if (source.format !== FORMAT) read(SHAPE.fields.format, source.format, 'format')
    wrong('version', source.version, `${source.version === undefined ? 'is missing. It must' : `is ${seen(source.version)}, and must`} be the number ${VERSIONS.join(' or ')}.`)
  } else return { character: read(SHAPES[source.version as Version], source, '') as Character, problems }
  return { character: undefined as never, problems }
}

export function checked(source: unknown, before: readonly Problem[] = []): Character {
  const { character, problems } = check(source)
  if (before.length || problems.length) throw new CharacterError([...before, ...problems])
  return character
}

export function parsed(text: string): Character {
  if (text.length > LONGEST) throw new CharacterError([{ path: '', message: `This is too long for a character: ${text.length} letters, and at most ${LONGEST}.` }])
  let source: unknown
  try {
    source = JSON.parse(text.replace(/^\ufeff/, ''))
  } catch (why) {
    throw new CharacterError([{ path: '', message: `This is not JSON: ${cut((why as Error).message)}` }])
  }
  return checked(source)
}
