/** Somebody who moves as measured people do. The curves of walk, run, first steps and stops are fetched when somebody first moves,
 *  those of stairs, and what is done standing, when somebody first does it. */
import type { Person } from '../../person/person.ts'
import type { Rig } from '../solver.ts'
import { drawOf, type Curves } from './gait.ts'
import { Known, type Run, type Stairs } from './known.ts'
import { People } from './people.ts'
import type { Library } from './piece.ts'

export type Mobile = (rig: Rig, person: Person) => People
export const mobile = (known: Known): Mobile => (rig, person) => new People(rig, person, known, drawOf(person.seed))

// without `with { type: 'json' }`: Vite hands a page a script, and a browser told to expect JSON refuses it
const fetch = {
  stairs: () => import('./data/stairs.json').then((m) => m.default as Stairs),
  acts: () => Promise.all([import('./data/acts.json'), import('./doing.ts')]).then(([lib, { Doing }]) => ({ lib: lib.default as Library, Doing })),
}
let asked: Promise<Mobile> | undefined
export const recorded = () => (asked ??= Promise.all([import('./data/gait.json'), import('./data/run.json'), import('./data/steps.json')]).then(([gait, run, steps]) => mobile(new Known(gait.default as Curves, run.default as Run, steps.default as Library, fetch))))
