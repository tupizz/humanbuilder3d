import { MOVES } from '../character/lists.ts'
import { changePerson, characterSchema, createCharacter, describe, personOf, readCharacter, weightLimits, type Character, type CharacterMood, type CharacterMove, type Range } from '../index.ts'

export const parts = ['body', 'face', 'hair', 'clothes', 'mood', 'move'] as const
export type Part = typeof parts[number]

// Character menus share the schema with the engine. MOVES supplies option units directly.
interface Field {
  properties: Record<string, Field>
  required: string[]
  anyOf: Field[]
  const: string
  enum: string[]
  maxLength: number
}
const schema = (characterSchema() as unknown as Field).properties
const fields = describe().person
type Place = keyof Character['clothes']
const names = (key: string) => schema.person.properties.hair.properties[key].enum
export const catalog = {
  places: Object.entries(schema.clothes.properties).map(([key, field]) => ({
    name: key as Place, pieces: field.anyOf.map((v) => v.properties.piece.const), optional: !schema.clothes.required.includes(key),
  })),
  moves: Object.entries(MOVES).map(([name, move]) => ({
    name: name as CharacterMove['name'],
    options: Object.entries(move.options).map(([name, { range: [min, max], unit }]) => ({ name, min, max, unit })),
  })),
  moods: schema.mood.properties.name.enum as CharacterMood['name'][],
  hair: { style: names('style'), type: names('type'), color: names('color'), beard: names('beard'), loss: names('loss') },
  proportions: fields.map((f) => f.name).filter((name) => name.startsWith('proportions.')),
  skin: fields.map((f) => f.name).filter((name) => name.startsWith('skin.') && name !== 'skin.freckles'),
  nameLength: schema.name.maxLength,
}

export function rangeOf(character: Character, key: string): Range {
  if (key === 'weight') return weightLimits(personOf(character))
  const { female, male } = fields.find((f) => f.name === key)!
  const limit = (i: number) => {
    const value = female![i] + character.person.sex * (male![i] - female![i])
    return key === 'height' ? Math.round(value * 1000) / 1000 : value
  }
  return [limit(0), limit(1)]
}

export function editBody(character: Character, key: string, value: number): Character {
  const { person } = character
  // Keep everything outside the dependent measurements, including a custom posture and the exact hair record.
  if (key === 'sex' || key === 'weight') {
    const { sex, fat, muscle, fatPattern, height } = changePerson(personOf(character), { [key]: value })
    return { ...character, person: { ...person, sex, fat, muscle, fatPattern, height } }
  }
  const [group, field] = key.split('.')
  if (group === 'skin' || group === 'proportions') return { ...character, person: { ...person, [group]: { ...person[group], [field]: value } } }
  return { ...character, person: { ...person, [key]: value } }
}

export const palette = ['#f2ece0', '#d79966', '#b34e53', '#336b65', '#5278ab', '#25282e']
const another = <T>(values: T[], old?: T) => {
  const rest = values.filter((value) => value !== old)
  return rest.length ? rest[Math.floor(Math.random() * rest.length)] : values[0]
}
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]

/** Only a whole new person gets a new seed. A restricted editor never rolls a hidden part. */
export function randomize(before: Character, chosen: readonly Part[]): Character {
  const all = parts.every((p) => chosen.includes(p))
  const drawn = createCharacter({ person: { seed: seed() } }), next = structuredClone(all ? drawn : before)
  const { hair, origins, skin, seed: _seed, ...body } = drawn.person
  if (chosen.includes('body')) Object.assign(next.person, body)
  if (chosen.includes('face')) Object.assign(next.person, { origins, skin })
  if (chosen.includes('hair')) {
    if (!all) next.person.hair = createCharacter({ person: { seed: seed(), sex: next.person.sex, age: next.person.age, skin: next.person.skin } }).person.hair
    if (!all && next.person.hair.style !== 'bald') next.person.hair.loss = 'none'
    if (next.person.hair.style === before.person.hair.style) next.person.hair.color = another(catalog.hair.color, before.person.hair.color) as typeof hair.color
  }
  if (chosen.includes('clothes')) for (const { name, pieces, optional } of catalog.places) {
    const worn = before.clothes[name], piece = another(optional ? ['', ...pieces] : pieces, worn?.piece)
    if (piece) Object.assign(next.clothes, { [name]: { piece, color: another(palette, worn?.color) } })
    else delete next.clothes[name]
  }
  if (chosen.includes('mood')) next.mood = { name: another(catalog.moods, before.mood?.name), strength: 0.8 }
  if (chosen.includes('move')) next.move = { name: another(catalog.moves.map((m) => m.name), before.move?.name) }
  return next
}

/** One input gesture is one step. Validation happens before either stack changes. */
export function historyOf(first: Character) {
  const past: Character[] = [], future: Character[] = []
  let current = readCharacter(first), gesture: string | undefined
  const same = (a: Character, b: Character) => JSON.stringify(a) === JSON.stringify(b)
  const end = () => {
    if (gesture && past.length && same(current, past.at(-1)!)) past.pop()
    gesture = undefined
  }
  return {
    get current() { return current },
    get canUndo() { return past.length > 0 },
    get canRedo() { return future.length > 0 },
    set(value: Character, group?: string) {
      const next = readCharacter(value)
      if (same(current, next)) return false
      if (!group || group !== gesture) {
        end()
        past.push(current)
        if (past.length > 80) past.shift()
      }
      gesture = group
      future.length = 0
      current = next
      return true
    },
    end,
    undo() { end(); if (past.length) { future.push(current); current = past.pop()! } },
    redo() { end(); if (future.length) { past.push(current); current = future.pop()! } },
  }
}
