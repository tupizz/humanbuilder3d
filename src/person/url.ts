import { createPerson, ORIGIN_KEYS, POSTURE_KEYS, PROPORTION_KEYS, SKIN_KEYS, type Person, type PersonPatch } from './person.ts'

const NUMBERS = [['sex', 'sx'], ['age', 'a'], ['height', 'h'], ['fat', 'f'], ['muscle', 'm'], ['fatPattern', 'fp']] as const
const GROUPS = [['face', 'fc.'], ['hair', 'hr.'], ['eyes', 'ey.']] as const

/** A person as the short text of a web address: the seed, and only what differs from what the seed would give. */
export function toQuery(person: Person): string {
  const query = new URLSearchParams({ s: String(person.seed) })
  // Sex, age and height change what the other defaults are, so they are compared first and held.
  const held: PersonPatch = {}
  for (const [key, short] of NUMBERS) {
    if (person[key] !== createPerson(person.seed, held)[key]) {
      query.set(short, String(person[key]))
      held[key] = person[key]
    }
  }
  // The skin follows the origins, so they are held as well.
  const own = createPerson(person.seed, held)
  const base = createPerson(person.seed, { ...held, origins: person.origins })
  for (const key of PROPORTION_KEYS) if (person.proportions[key] !== base.proportions[key]) query.set(`p.${key}`, String(person.proportions[key]))
  for (const key of POSTURE_KEYS) if (person.posture[key] !== base.posture[key]) query.set(`o.${key}`, String(person.posture[key]))
  for (const key of SKIN_KEYS) if (person.skin[key] !== base.skin[key]) query.set(`k.${key}`, String(person.skin[key]))
  if (ORIGIN_KEYS.some((key) => person.origins[key] !== own.origins[key])) query.set('o', ORIGIN_KEYS.map((key) => person.origins[key]).join('_'))
  for (const [group, prefix] of GROUPS) {
    for (const key of Object.keys(person[group]).sort()) query.set(prefix + key, String(person[group][key]))
  }
  return query.toString()
}

/** Makes the person again from what `toQuery` wrote. Whatever it does not understand it leaves out. */
export function fromQuery(text: string, fallbackSeed = 1): Person {
  const query = new URLSearchParams(text)
  const number = (name: string) => {
    const raw = query.get(name)
    const value = raw === null || raw === '' ? NaN : Number(raw)
    return Number.isFinite(value) ? value : undefined
  }
  const patch: PersonPatch = { proportions: {}, posture: {}, skin: {}, face: {}, hair: {}, eyes: {} }
  for (const [key, short] of NUMBERS) {
    const value = number(short)
    if (value !== undefined) patch[key] = value
  }
  for (const key of PROPORTION_KEYS) {
    const value = number(`p.${key}`)
    if (value !== undefined) patch.proportions![key] = value
  }
  for (const key of POSTURE_KEYS) {
    const value = number(`o.${key}`)
    if (value !== undefined) patch.posture![key] = value
  }
  for (const key of SKIN_KEYS) {
    const value = number(`k.${key}`)
    if (value !== undefined) patch.skin![key] = value
  }
  const origins = query.get('o')?.split('_').map(Number)
  if (origins?.length === ORIGIN_KEYS.length && origins.every((v) => v >= 0)) patch.origins = Object.fromEntries(ORIGIN_KEYS.map((key, i) => [key, origins[i]]))
  for (const [name, raw] of query) {
    if (name.startsWith('fc.') && Number.isFinite(Number(raw))) patch.face![name.slice(3)] = Number(raw)
    if (name.startsWith('hr.')) patch.hair![name.slice(3)] = raw
    if (name.startsWith('ey.')) patch.eyes![name.slice(3)] = raw
  }
  return createPerson(number('s') ?? fallbackSeed, patch)
}
