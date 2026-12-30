/** Who the tests of this folder ask, and how their bodies are made. */
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import { FIVE } from '../scenarios.ts'
import { createRig } from '../solver.ts'

export const FPS = 60
export const body = (patch: PersonPatch, seed = 1) => { const person = createPerson(seed, patch); return { person, rig: createRig(measure(person)) } }
/** the five of all tests, and four who run in a way of their own */
export const RUNNERS: readonly (readonly [string, PersonPatch, number])[] = [
  ...Object.entries(FIVE).map(([name, patch]) => [name, patch, 1] as const),
  ['short woman of 25', { sex: 0, age: 25, fat: 0.2, height: 1.5 }, 12], ['heavier woman of 68', { sex: 0, age: 68, fat: 0.33, height: 1.6 }, 3], ['heavy man of 45', { sex: 1, age: 45, fat: 0.42, height: 1.72 }, 14], ['man of 75', { sex: 1, age: 75, fat: 0.28, height: 1.7 }, 8],
]
