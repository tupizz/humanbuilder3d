import { changePerson, characterSchema, createCharacter, createPerson, personOf, readCharacter, type Character, type PersonOptions } from '../src/index.ts'
import { SOCK_COLOR } from '../src/character/character.ts'
import { withShape } from '../src/human/fields.ts'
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
  const person = args.person
  // A character of version 1 has no numbers for single features. Asked for one it gets them all at rest first, and looks as it did.
  const shapes = object(person) && (object(person.face) || object(person.sides) || (object(person.hair) && Object.values(person.hair).some((v) => typeof v === 'number')))
  const base = { ...(current.version === 1 && shapes ? createCharacter({ ...current, person: withShape(personOf(current)) }) : current) }
  if (object(args.move) && args.move.name !== undefined && args.move.name !== base.move?.name) delete base.move
  if (object(person) && (person.weight !== undefined || (person.sex !== undefined && person.sex !== current.person.sex))) {
    // Let the library adapt body composition to the new sex or weight.
    // Only values in this request constrain the calculation.
    const { weight, ...patch } = person
    const constraints = Object.fromEntries(Object.entries(patch).filter(([key]) => ['sex', 'height', 'fat', 'muscle'].includes(key)))
    const { fat, muscle, fatPattern } = changePerson(personOf(current), { ...constraints, weight } as PersonOptions)
    args = { ...args, person: { fatPattern, ...patch, fat, muscle } }
  }
  const next = merge(base, args)
  if (object(args.clothes) && object(next.clothes)) {
    const clothes = next.clothes
    if (clothes.socks === null) delete clothes.socks
    else if (object(clothes.socks) && clothes.socks.color === undefined) clothes.socks = { ...clothes.socks, color: SOCK_COLOR }
    for (const place of Object.keys(args.clothes)) {
      const garment = clothes[place]
      if (object(garment) && garment.pattern === null) {
        const { pattern, ...plain } = garment
        clothes[place] = plain
      }
    }
  }
  if (!base.mood && object(args.mood)) next.mood = { strength: 1, ...args.mood }
  for (const field of ['move', 'mood', 'name']) if (next[field] === null) delete next[field]
  return readCharacter(next)
}

function draw(options: PersonOptions, nextSeed: () => number): Character {
  if (options.seed !== undefined) return createCharacter({ person: options })
  let first: RangeError | undefined
  for (let attempt = 0; attempt <= 50; attempt++) {
    const person = { ...options, seed: nextSeed() }
    try {
      return createCharacter({ person })
    } catch (why) {
      if (!(why instanceof RangeError) || options.weight === undefined || options.height !== undefined) throw why
      if (!first) {
        // Only retry if the same draw works without the weight.
        createPerson({ ...person, weight: undefined })
        first = why
      }
    }
  }
  throw first
}

export function create(args: Args, nextSeed: () => number): Character {
  const given = args.person === undefined ? {} : args.person
  if (!object(given)) throw new RequestError('person takes an object, for example {"seed":7}.')
  // Draw defaults with the actual body options. Posture, face and bald belong
  // to the sheet, not to PersonOptions. The final read checks those fields too.
  const options = { ...given }
  delete options.posture
  delete options.face
  if (object(options.hair) && options.hair.style === 'bald') options.hair = { ...options.hair, style: undefined }
  const base = draw(options as PersonOptions, nextSeed)
  const { weight, ...patch } = given
  return edit(base, { ...args, person: { ...patch, sex: base.person.sex } })
}

export function choices() {
  const { properties } = characterSchema() as { properties: Args & { person: { properties: Args } } }
  const { person, clothes, mood, move, name } = properties
  person.properties.weight = { type: 'number', description: 'Kilograms. Give at most two of weight, fat and muscle. The sheet stores fat and muscle.' }
  return { name, person, clothes, mood, move }
}
