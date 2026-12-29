/** Twenty-four people as a street would have them: the first ones of the game and of every sheet. */
import { createPerson, type Person, type PersonPatch } from '../../src/person/person.ts'

const one = (seed: number, sex: number, age: number, height: number, fat: number, melanin: number, style: string, type: string, more: PersonPatch = {}): Person =>
  createPerson(seed, { sex, age, height, fat, ...more, skin: { melanin, ...more.skin }, hair: { style, type, ...more.hair } })
const bald = (seed: number, age: number, height: number, fat: number, melanin: number) => createPerson(seed, { sex: 1, age, height, fat, skin: { melanin }, hair: { length: 'bald' } })

export const STREET: Person[] = [
  one(101, 1, 34, 1.76, 0.2, 0.42, 'crewcut', 'straight'), one(102, 0, 27, 1.62, 0.27, 0.3, 'lob', 'wavy'), one(103, 1, 52, 1.7, 0.33, 0.78, 'buzz', 'coily'), one(104, 0, 45, 1.58, 0.4, 0.55, 'bob', 'straight'),
  one(105, 0, 22, 1.7, 0.22, 0.88, 'afro', 'coily'), one(106, 1, 19, 1.82, 0.12, 0.6, 'curlytop', 'curly'), one(107, 1, 68, 1.66, 0.27, 0.2, 'sidepart', 'straight'), one(108, 0, 73, 1.52, 0.36, 0.35, 'pixie', 'wavy'),
  bald(109, 58, 1.79, 0.31, 0.66), one(110, 0, 31, 1.66, 0.3, 0.72, 'cornrows', 'coily'), one(111, 1, 41, 1.9, 0.24, 0.12, 'brushed', 'wavy'), one(112, 0, 38, 1.55, 0.33, 0.48, 'ponytail', 'straight'),
  one(113, 1, 27, 1.68, 0.16, 0.93, 'coilfade', 'coily'), one(114, 0, 59, 1.63, 0.43, 0.8, 'coils', 'coily'), one(115, 1, 47, 1.73, 0.39, 0.38, 'crop', 'straight'), one(116, 0, 18, 1.74, 0.19, 0.18, 'shag', 'wavy'),
  one(117, 1, 85, 1.61, 0.22, 0.3, 'crewcut', 'straight', { hair: { colour: 'grey' } }), one(118, 0, 81, 1.49, 0.31, 0.62, 'curlycrop', 'curly', { hair: { colour: 'grey' } }), one(119, 1, 36, 1.63, 0.27, 0.52, 'quiff', 'wavy', { hair: { beard: 'short' } }), one(120, 0, 34, 1.78, 0.25, 0.94, 'puff', 'coily'),
  one(121, 1, 24, 1.75, 0.14, 0.33, 'slickback', 'straight'), one(122, 0, 50, 1.6, 0.29, 0.25, 'frenchbob', 'straight', { hair: { colour: 'blond' } }), one(123, 1, 63, 1.84, 0.36, 0.85, 'buzz', 'coily', { hair: { beard: 'stubble' } }), one(124, 0, 29, 1.57, 0.24, 0.45, 'layers', 'straight'),
]
