import { changePerson, characterSchema, createCharacter, personOf, readCharacter, type Character, type PersonOptions } from '../src/index.ts'
import { RequestError } from './files.ts'

export type Args = Record<string, unknown>
const object = (value: unknown): value is Args => !!value && typeof value === 'object' && !Array.isArray(value)

// A patch can reach only as deep as the existing sheet. Unknown keys go to
// readCharacter for its spelling suggestions, never through an inherited field.
function merge(base: Args, patch: Args): Args {
  const changes = Object.entries(patch).map(([key, value]) => {
    const had = Object.hasOwn(base, key) ? base[key] : undefined
    return [key, object(had) && object(value) ? merge(had, value) : value]
  })
  return { ...base, ...Object.fromEntries(changes) }
}

export function edit(current: Character, args: Args): Character {
  const base = { ...current }
  if (object(args.move) && args.move.name !== undefined && args.move.name !== base.move?.name) delete base.move
  const person = args.person
  if (object(person) && (person.weight !== undefined || (person.sex !== undefined && person.sex !== current.person.sex))) {
    // Let the library adapt body composition to the new sex or weight.
    // Only values in this request constrain the calculation.
    const { weight, ...patch } = person
    const constraints = Object.fromEntries(Object.entries(patch).filter(([key]) => ['sex', 'height', 'fat', 'muscle'].includes(key)))
    const { fat, muscle, fatPattern } = changePerson(personOf(current), { ...constraints, weight } as PersonOptions)
    args = { ...args, person: { fatPattern, ...patch, fat, muscle } }
  }
  const next = merge(base, args)
  if (!base.mood && object(args.mood)) next.mood = { strength: 1, ...args.mood }
  for (const field of ['move', 'mood', 'name']) if (next[field] === null) delete next[field]
  return readCharacter(next)
}

export function create(args: Args, seed: number): Character {
  const given = args.person === undefined ? {} : args.person
  if (!object(given)) throw new RequestError('person takes an object, for example {"seed":7}.')
  // Draw defaults with the actual body options. Posture, face and bald belong
  // to the sheet, not to PersonOptions. The final read checks those fields too.
  const options: Args = { seed, ...given }
  delete options.posture
  delete options.face
  if (object(options.hair) && options.hair.style === 'bald') options.hair = { ...options.hair, style: undefined }
  const base = createCharacter({ person: options as PersonOptions })
  const { weight, ...patch } = given
  return edit(base, { ...args, person: { ...patch, sex: base.person.sex } })
}

export function choices() {
  const { properties } = characterSchema() as { properties: Args & { person: { properties: Args } } }
  const { person, clothes, mood, move, name } = properties
  person.properties.weight = { type: 'number', description: 'Kilograms. Give at most two of weight, fat and muscle. The sheet stores fat and muscle.' }
  return { name, person, clothes, mood, move }
}
