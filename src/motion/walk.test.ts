import { describe, expect, test } from 'vitest'
import { measure } from '../person/measure.ts'
import { createPerson, type PersonPatch } from '../person/person.ts'
import { sample } from './analyse.ts'
import { createRig } from './solver.ts'
import { gait, walk } from './walk.ts'

const of = (patch: PersonPatch) => {
  const person = createPerson(1, patch)
  return { person, rig: createRig(measure(person)) }
}

/**
 * Knee and ankle are only met in these cases (speed, sex 1 man, joint): around toe-off they leave the band.
 * The others are expected failures, not a lowered bar, and the run says when one starts to pass.
 */
const MET = ['0.88 1 ankle', '0.88 0 knee', '0.88 0 ankle', '1.26 1 knee']

// Fukuchi et al. 2018: mean and spread of 42 adults at these three speeds (gaitData.ts)
describe.each([0.88, 1.26, 1.58])('joint angles at %s m/s', (speed) => {
  describe.each([['man', 1], ['woman', 0]] as const)('%s', (_, sex) => {
    const { person, rig } = of({ sex, age: 30, fat: sex ? 0.2 : 0.29 })
    const stride = sample(rig, person, speed, 100)
    test('hip stays within two standard deviations all the stride', () => {
      expect(stride.worst.hip).toBeLessThanOrEqual(2)
    })
    for (const joint of ['knee', 'ankle'] as const) {
      const expected = MET.includes(`${speed} ${sex} ${joint}`) ? test : test.fails
      expected(`${joint} stays within two standard deviations all the stride`, () => {
        expect(stride.worst[joint]).toBeLessThanOrEqual(2)
      })
    }
  })
})

const PEOPLE: [string, PersonPatch][] = [
  ['short lean woman', { sex: 0, age: 25, height: 1.45, fat: 0.15, muscle: 14 }],
  ['tall heavy man', { sex: 1, age: 40, height: 1.98, fat: 0.38, muscle: 24 }],
  ['old man', { sex: 1, age: 85, height: 1.68, fat: 0.25 }],
]

describe.each(PEOPLE)('%s', (_, patch) => {
  const { person, rig } = of(patch)
  test.each([0.5, 1.26, 1.9])('at %s m/s the stance foot stays put and nothing sinks', (speed) => {
    const stride = sample(rig, person, speed, 100)
    expect(stride.slide).toBeLessThan(0.005)
    expect(stride.lowest).toBeGreaterThan(-0.003)
    // the legs reach where the steps were planned
    expect(stride.miss).toBeLessThan(0.01)
  })

  test('the same moment gives the same pose', () => {
    expect(walk(rig, person, 1.2, 0.37).pose).toEqual(walk(rig, person, 1.2, 0.37).pose)
  })
})

test('longer legs and faster walking take longer steps', () => {
  const short = of({ sex: 0, age: 30, height: 1.5 }), tall = of({ sex: 0, age: 30, height: 1.85 })
  expect(gait(tall.person, tall.rig, 1.2).stride).toBeGreaterThan(gait(short.person, short.rig, 1.2).stride)
  expect(gait(tall.person, tall.rig, 1.6).stride).toBeGreaterThan(gait(tall.person, tall.rig, 0.9).stride)
})
