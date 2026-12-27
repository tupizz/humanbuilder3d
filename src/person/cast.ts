/** The three people in every sheet of every session: the seed, and what each has other than the seed gives. */
import { createPerson, type Person, type PersonPatch } from './person.ts'

const person = (seed: number, patch: PersonPatch = {}): { seed: number; patch: PersonPatch; person: Person } => ({ seed, patch, person: createPerson(seed, patch) })

export const CAST = {
  woman: person(125),
  /** 102 kg at 1.80 m */
  heavyMan: person(108, { fat: 0.35136, muscle: 20.488 }),
  /** 62 kg at 1.69 m */
  leanMan: person(100, { fat: 0.12954, muscle: 18.829 }),
}
