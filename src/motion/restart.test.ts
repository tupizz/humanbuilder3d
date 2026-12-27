/** Somebody who stopped walks off again, whichever foot closed the stop. */
import { expect, test } from 'vitest'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import { record } from './analyse.ts'
import { createRig } from './solver.ts'

const person = createPerson(1, { sex: 1, age: 30, fat: 0.2 })
const rig = createRig(measure(person))

test.each([2, 2.5, 3, 3.5])('walks again after stopping a walk of %s s', (walked) => {
  const moments = record(rig, person, [{ at: 0.2, command: { action: 'walk' } }, { at: walked, command: { action: 'stop' } }, { at: walked + 3, command: { action: 'walk' } }], walked + 6)
  const again = moments[Math.round((walked + 3) * 60)].frame.com
  expect(moments.at(-1)!.frame.com[2] - again[2]).toBeGreaterThan(1)
})
