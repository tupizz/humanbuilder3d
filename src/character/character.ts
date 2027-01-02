/** A character: a person with a name, clothes, a mood and something to do, as one small file that the library, the builder and a game all read. Nothing here draws. */
import { coloursOf, SHOES } from '../clothes/colors.ts'
import { hairSpec } from '../hair/spec.ts'
import type { MoodName } from '../head/moods.ts'
import { createPerson, hairNamed, hairTold, isPerson, type HairOptions, type PersonOptions } from '../human/fields.ts'
import type { Origins, Person, Posture, Proportions, Skin } from '../person/person.ts'
import { fromQuery } from '../person/url.ts'
import { HAIR_TRAITS, type FaceTrait, type HairTrait, type SideTrait, type Traits } from '../person/traits.ts'
import { checked, CharacterError, parsed, type Problem } from './check.ts'
import { characterIn, habitsIn, linkOf } from './link.ts'
import { MOVES, PIECES, type MoveName, type PatternName, type Place } from './lists.ts'
import { schema } from './schema.ts'
import { FACE, FORMAT, type Version } from './shape.ts'

export { CharacterError, type Problem }

/** One garment, its color as `#rrggbb` and an optional pattern. */
export type Garment<At extends Place = Place> = { [P in At]: keyof (typeof PIECES)[P] extends never ? never : { piece: keyof (typeof PIECES)[P]; color: string; pattern?: PatternName } }[At]
/** One garment for each place of the body. Trunk, legs and feet are always dressed. */
export interface CharacterClothes { top: Garment<'top'>; over?: Garment<'over'>; bottom: Garment<'bottom'>; socks?: Garment<'socks'>; shoes: Garment<'shoes'> }
/** What a face shows, and how strongly, from 0 to 1. */
export interface CharacterMood { name: MoodName; strength: number }
/** What somebody goes on doing, such as `{ name: 'walk', speed: 1.3 }`. */
export type CharacterMove = { [Name in MoveName]: { name: Name } & { [Option in keyof (typeof MOVES)[Name]['options']]?: number } }[MoveName]
/** The hair of a character. `bald` is a style here, and nothing but `loss` may be left to the seed. The numbers belong to version 2, which has them all. */
export interface CharacterHair extends Partial<Record<HairTrait, number>> { type: NonNullable<HairOptions['type']>; style: NonNullable<HairOptions['style']> | 'bald'; color: NonNullable<HairOptions['color']>; beard: NonNullable<HairOptions['beard']>; loss?: HairOptions['loss'] }
/** The person of a character, with every value written out. docs/character.md has the ranges. */
export interface CharacterPerson {
  seed: number; sex: number; age: number; height: number; fat: number; muscle: number; fatPattern: number
  proportions: Proportions; posture: Posture; skin: Skin; origins: Origins; hair: CharacterHair
  /** Single features of the face. Version 2 has them all; in version 1 they are what was once set by hand, kept and not drawn. */
  face?: Partial<Record<FaceTrait, number>>
  /** One side of the face against the other. Version 2 has it, and version 1 does not know it. */
  sides?: Record<SideTrait, number>
}
/** A character as its file holds it. Make one with `createCharacter`, or read one with `readCharacter`. */
export interface Character { format: typeof FORMAT; /** 2 for whoever is made now. Somebody saved as 1 stays 1 and looks the same. */ version: Version; name?: string; person: CharacterPerson; clothes: CharacterClothes; mood?: CharacterMood; move?: CharacterMove }
/** What `createCharacter` takes: a person and what is known about the rest. */
export interface CharacterOptions {
  name?: string
  /** options as `people.add` takes them, the record of somebody, or the person of another character */
  person: PersonOptions | Person | CharacterPerson
  /** What you leave out, a garment or only its color, is as the seed draws it. */
  clothes?: { [At in Place]?: Partial<Garment<At>> }
  /** `strength` is 1 when left out. */
  mood?: { name: MoodName; strength?: number }
  move?: CharacterMove
}

export const SOCK_COLOR = '#edeae1'
const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`

/** Everything with a name that the seed draws for this person is written out: another version of the library may draw something else. */
function written(person: Person): CharacterPerson {
  const { curl, style, shade, beard } = hairSpec(person), { seed, sex, age, height, fat, muscle, fatPattern, proportions, posture, skin, origins, traits } = person
  const { type, color, beard: worn, loss } = hairTold({ type: curl, colour: shade, beard, ...(person.hair.loss && { loss: person.hair.loss }) }), face = Object.fromEntries(FACE.filter((key) => Object.hasOwn(person.face, key)).map((key) => [key, person.face[key]]))
  return {
    seed, sex, age, height, fat, muscle, fatPattern, proportions, posture, skin, origins,
    hair: { type: type!, style: style ?? 'bald', color: color!, beard: worn!, ...(loss && { loss }), ...traits?.hair },
    ...(traits ? { face: traits.face, sides: traits.sides } : Object.keys(face).length && { face }),
  }
}

/**
 * Makes a character. Whatever the seed draws is written out, so that this stays the same person in later versions of the library.
 * @example const ana = createCharacter({ name: 'Ana', person: { seed: 7, sex: 'female', height: 1.68 }, clothes: { top: { color: '#7a2e2e' } }, mood: { name: 'smile', strength: 0.6 } })
 */
export function createCharacter(options: CharacterOptions): Character {
  const { person: who = {}, clothes = {}, mood, ...rest } = options, person = isPerson(who) ? written(who) : 'posture' in who ? (who as CharacterPerson) : written(createPerson(who as PersonOptions))
  const { shirt, trousers } = coloursOf(person.seed), drawn: Partial<Record<Place, string>> = {
    top: hex(shirt), bottom: hex(trousers), shoes: hex(SHOES),
    ...(clothes.socks !== undefined && { socks: SOCK_COLOR }), ...(clothes.over !== undefined && { over: hex(shirt) }),
  }
  const dress = (place: string, color: string) => { const own = (clothes as Record<string, unknown>)[place]; return own !== null && typeof own === 'object' || own === undefined ? { piece: Object.keys(PIECES[place as Place])[0], color, ...own } : own }
  return checked({
    format: FORMAT, ...rest, version: person.sides ? 2 : 1, person,
    clothes: { ...clothes, ...Object.fromEntries(Object.entries(drawn).map(([place, color]) => [place, dress(place, color)])) },
    ...(mood && { mood: { strength: 1, ...mood } }),
  })
}

/**
 * Reads a character from the text of its file, or from an object that came from somewhere. It gives back a new object, and throws a `CharacterError` with every problem when something in it is not known.
 * @example const ana = readCharacter(await (await fetch('/ana.json')).text())
 */
export const readCharacter = (source: string | object): Character => (typeof source === 'string' ? parsed(source) : checked(source))

/** The text of the file of a character. */
export const writeCharacter = (character: Character): string => `${JSON.stringify(checked(character), null, 2)}\n`

/**
 * A whole character as the text of a web address, about 500 letters.
 * @example const address = `https://example.com/play?${toLink(createCharacter({ person: { seed: 7 } }))}`
 */
export const toLink = (character: Character): string => linkOf(checked(character))

/**
 * Reads the character in an address, in what `toLink` wrote or in an older link of the demo. The rest of the address does not matter.
 * @example const { name, person } = fromLink('?s=7&hr.style=bob')
 */
export function fromLink(address: string): Character {
  const query = new URLSearchParams(address.trim().replace(/#.*$/s, '').replace(/^[^?]*\?/, '')), character = characterIn(query)
  if (character) return character
  if (!query.has('s')) throw new CharacterError([{ path: 'character', message: 'There is no character in this link.' }])
  return createCharacter({ person: fromQuery(query.toString()), ...habitsIn(query) })
}

/**
 * The record of the person of a character, for whatever takes a `Person`.
 * @example const eva = createCharacter({ person: { seed: 8 } }), older = createCharacter({ ...eva, person: changePerson(personOf(eva), { age: 70 }) })
 */
export function personOf({ person }: Character): Person {
  const { hair: { style, ...grown }, face, sides, ...rest } = person, numbers = new Set<string>(HAIR_TRAITS), of = (own: boolean) => Object.fromEntries(Object.entries(grown).filter(([key]) => numbers.has(key) === own)), hair = of(false) as HairOptions, { type, colour, beard, loss } = hairNamed(hair)
  // Without the sides it is somebody of version 1, whose face holds numbers that nothing draws.
  const traits = sides && ({ face: { ...face }, hair: of(true), sides: { ...sides } } as unknown as Traits)
  return { ...structuredClone(rest), face: traits ? {} : { ...face }, hair: { type, ...(style === 'bald' ? { length: style } : { style }), colour, beard, ...(loss && { loss }) }, eyes: {}, ...(traits && { traits }) }
}

/** The clothes for `people.prepare` and `people.change`. The three colors can still be overridden separately. */
export function clothesOf({ clothes }: Character): { shirt: string; trousers: string; shoes: string; pieces?: CharacterClothes } {
  const { top, bottom, shoes } = clothes
  // Passing a whole outfit to change also takes off socks and patterns from the previous one.
  const plain = Object.values(clothes).every((g) => !g?.pattern) && !clothes.socks && !clothes.over &&
    top.piece === Object.keys(PIECES.top)[0] && bottom.piece === Object.keys(PIECES.bottom)[0] && shoes.piece === Object.keys(PIECES.shoes)[0]
  return { shirt: top.color, trousers: bottom.color, shoes: shoes.color, pieces: plain ? undefined : structuredClone(clothes) }
}

/** The JSON Schema of a character file, as it also lies in the package at `humanbuilder3d/schema/character-2.json`. Files of version 1 have one of their own beside it. */
export const characterSchema = (version?: 1 | 2): Record<string, unknown> => structuredClone(schema(version))
