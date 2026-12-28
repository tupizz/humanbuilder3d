/** What must hold in every movement, for the people at the ends of the range: the floor, the force, no jumps. */
import { describe, expect, test } from 'vitest'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import { groundForce, intrusion, record, slide } from './analyse.ts'
import { PEOPLE, SCENARIOS, type PersonName } from './scenarios.ts'
import { createRig } from './solver.ts'

const EXTREMES: PersonName[] = ['small', 'tall', 'lean', 'heavy', 'young', 'old']

describe.each(EXTREMES)('%s adult', (name) => {
  const person = createPerson(1, PEOPLE[name])
  const rig = createRig(measure(person))
  describe.each(Object.entries(SCENARIOS))('%s', (_, { script, seconds }) => {
    const moments = record(rig, person, script, seconds)
    const ground = (x: number, z: number) => moments.mover.ground(x, z)

    test('a planted foot stays put and nothing goes into the floor', () => {
      expect(slide(moments, ground)).toBeLessThan(0.005)
      expect(Math.min(...moments.flatMap((m) => [m.clearance.l, m.clearance.r]))).toBeGreaterThan(-0.003)
    })

    test('the floor only pushes, and from under the feet', () => {
      const on = groundForce(rig, moments).filter((f) => f.contact)
      expect(Math.min(...on.map((f) => f.up))).toBeGreaterThan(0)
      // where the force is small its line cannot be told apart from the filter
      expect(Math.max(...on.filter((f) => f.up > 0.5).map((f) => f.outside))).toBeLessThan(0.05)
    })

    test('speed carries over from one moment to the next', () => {
      let worst = 0
      for (let i = 2; i < moments.length; i++) {
        const [a, b, c] = [moments[i - 2], moments[i - 1], moments[i]].map((m) => m.frame.com)
        worst = Math.max(worst, Math.hypot(...[0, 1, 2].map((k) => (c[k] - 2 * b[k] + a[k]) * 60)))
      }
      // 0.5 m/s in one sixtieth of a second is three times the weight, about the hardest landing of a run
      expect(worst).toBeLessThan(0.5)
    })

    test('limbs do not pass through the body', () => {
      let worst = { depth: 0, where: '' }
      for (const m of moments) {
        const found = intrusion(rig, m.frame)
        if (found.depth > worst.depth) worst = found
      }
      expect(worst.depth, worst.where).toBeLessThan(0.02)
    })
  })
})

test('the same commands give the same poses', () => {
  const person = createPerson(1, PEOPLE.average)
  const rig = createRig(measure(person))
  const once = () => record(rig, person, SCENARIOS.chain.script, 9).map((m) => m.frame.pose)
  expect(once()).toEqual(once())
})
