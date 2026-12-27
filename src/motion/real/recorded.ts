/** Somebody who walks, runs, sets off and stops as measured people do. The curves are fetched when somebody first moves. */
import type { Person } from '../../person/person.ts'
import type { Rig } from '../solver.ts'
import { drawOf, type Curves } from './gait.ts'
import { People } from './people.ts'
import type { Library } from './piece.ts'

export type Mobile = (rig: Rig, person: Person) => People

export const mobile = (gait: unknown, steps: unknown): Mobile => (rig, person) => new People(rig, person, gait as Curves, steps as Library, drawOf(person.seed))

// without `with { type: 'json' }`: Vite hands a page a script, and a browser told to expect JSON refuses it
let asked: Promise<Mobile> | undefined
export const recorded = () => (asked ??= Promise.all([import('./data/gait.json'), import('./data/steps.json')]).then(([gait, steps]) => mobile(gait.default, steps.default)))
