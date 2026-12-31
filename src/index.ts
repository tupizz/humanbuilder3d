/** The part of the library that draws nothing: a character and the record of a person. It runs in a browser, in a worker and in Node. */
export { changePerson, createPerson, describe, weigh, weightLimits, type Field, type HairOptions, type PersonOptions } from './human/fields.ts'
export { characterSchema, clothesOf, createCharacter, fromLink, personOf, readCharacter, toLink, writeCharacter } from './character/character.ts'
export type { Character, CharacterClothes, CharacterHair, CharacterMood, CharacterMove, CharacterOptions, CharacterPerson, Garment } from './character/character.ts'
export { CharacterError, type Problem } from './character/check.ts'
export { toQuery, fromQuery } from './person/url.ts'
export type { Origins, Person, Proportions, Range, Skin } from './person/person.ts'
export type { Action, Actions, Doing, Flight, Held, Job, Load, Spot, Target, Vec3 } from './human/act.ts'
