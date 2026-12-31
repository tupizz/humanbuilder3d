import { characterSchema, createCharacter, readCharacter, type Character, type PersonOptions } from '../src/index.ts'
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
  const next = merge(base, args)
  if (!base.mood && object(args.mood)) next.mood = { strength: 1, ...args.mood }
  for (const field of ['move', 'mood', 'name']) if (next[field] === null) delete next[field]
  return readCharacter(next)
}

export function create(args: Args): Character {
  const given = args.person === undefined ? {} : args.person
  if (!object(given)) throw new RequestError('person takes an object, for example {"seed":7}.')
  // Draw defaults with the actual body options. Posture, face and bald belong
  // to the sheet, not to PersonOptions. The final read checks those fields too.
  const options = { ...given }
  delete options.posture
  delete options.face
  if (object(options.hair) && options.hair.style === 'bald') options.hair = { ...options.hair, style: undefined }
  const base = createCharacter({ person: options as PersonOptions })
  return edit(base, { ...args, person: { ...given, sex: base.person.sex } })
}

export function choices() {
  const { properties } = characterSchema() as { properties: Args }
  const { person, clothes, mood, move, name } = properties
  return { name, person, clothes, mood, move }
}
