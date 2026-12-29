/** What must hold in every movement, for the people at the ends of the range: the floor, the force, no jumps. */
import { describe, expect, test } from 'vitest'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import { groundForce, intrusion, record, slide } from './analyse.ts'
import { PEOPLE, SCENARIOS, type PersonName } from './scenarios.ts'
import { createRig } from './solver.ts'

/**
 * How far outside the soles the force may seem to come from. The sum is only as good as the path of the mass: of 120
 * people recorded walking (tools/base-movimento/pressure.py) it is more than 5 cm outside for 27 % of the time in nine
 * of ten, 46 cm at the furthest, and 80 cm in a stop from a run. The two who crouched: 9.5 % and 16 cm. Everywhere else
 * 5 cm holds.
 */
const NEAR = 0.05, WALK = { most: 0.46, share: 0.27 }, RUN = { most: 0.8, share: 0.27 }
const PEOPLE_READ: Partial<Record<string, { most: number; share: number }>> = { walk: WALK, turns: WALK, run: RUN, chain: RUN, crouch: { most: 0.16, share: 0.095 } }
const EXTREMES: PersonName[] = ['small', 'tall', 'lean', 'heavy', 'young', 'old']

describe.each(EXTREMES)('%s adult', (name) => {
  const person = createPerson(1, PEOPLE[name])
  const rig = createRig(measure(person))
  describe.each(Object.entries(SCENARIOS))('%s', (what, { script, seconds }) => {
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
      const far = on.filter((f) => f.up > 0.5).map((f) => f.outside), like = PEOPLE_READ[what]
      expect(Math.max(...far)).toBeLessThan(like?.most ?? NEAR)
      if (like) expect(far.filter((f) => f > NEAR).length / far.length).toBeLessThan(like.share)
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

test('a body that hurries over the foot instead of slowing down over it is caught', () => {
  const person = createPerson(1, PEOPLE.average), rig = createRig(measure(person)), walk = record(rig, person, SCENARIOS.walk.script, 6)
  const share = (ripple: number) => {
    // 3 cm ahead and back with every step, as an early fit of the hips had it
    const moments = walk.map((m) => ({ ...m, frame: { ...m.frame, com: [m.frame.com[0], m.frame.com[1], m.frame.com[2] - ripple * Math.sin(4 * Math.PI * m.frame.phase.l)] as [number, number, number] } }))
    const far = groundForce(rig, moments).slice(180).filter((f) => f.contact && f.up > 0.5)
    return far.filter((f) => f.outside > NEAR).length / far.length
  }
  expect(share(0)).toBeLessThan(WALK.share)
  expect(share(0.025)).toBeGreaterThan(WALK.share)
}, 30_000)

test('the same commands give the same poses', () => {
  const person = createPerson(1, PEOPLE.average)
  const rig = createRig(measure(person))
  const once = () => record(rig, person, SCENARIOS.chain.script, 9).map((m) => m.frame.pose)
  expect(once()).toEqual(once())
})
