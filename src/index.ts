/** The part of the library that draws nothing: the record of a person. It runs in a browser, in a worker and in Node. */
export { changePerson, createPerson, describe, weigh, weightLimits, type Field, type HairOptions, type PersonOptions } from './human/fields.ts'
export { toQuery, fromQuery } from './person/url.ts'
export type { Origins, Person, Proportions, Range, Skin } from './person/person.ts'
export type { Action, Actions, Doing, Flight, Held, Job, Load, Spot, Target, Vec3 } from './human/act.ts'
