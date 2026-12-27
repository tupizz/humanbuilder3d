/** Somebody standing stays balanced whichever way they face, and the head turns the short way with the body. */
import { describe, expect, test } from 'vitest'
import { bone } from '../body/skeleton.ts'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import { record, slide, type Moment, type Script } from './analyse.ts'
import { footShape } from './feet.ts'
import { PEOPLE, type PersonName } from './scenarios.ts'
import { createRig, type Rig } from './solver.ts'
import { STANDS } from './traits.ts'

const deg = Math.PI / 180
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** The centre of mass against the middle of the two ankles, as the person sees it: ahead, and to the left as a share of the stance. */
function lean({ frame }: Moment) {
  const [l, r] = (['foot_l', 'foot_r'] as const).map((n) => frame.world.position[bone(n)])
  const across = [l[0] - r[0], l[2] - r[2]]
  const width = Math.hypot(across[0], across[1])
  const d = [frame.com[0] - (l[0] + r[0]) / 2, frame.com[2] - (l[2] + r[2]) / 2]
  // straight ahead is to the right of the line from the right foot to the left one
  return { ahead: (d[1] * across[0] - d[0] * across[1]) / width, left: (d[0] * across[0] + d[1] * across[1]) / width ** 2 }
}

const facing = (m: Moment, name: string) => {
  const q = m.frame.world.rotation[bone(name)]
  return Math.atan2(2 * (q[0] * q[2] + q[3] * q[1]), 1 - 2 * (q[0] * q[0] + q[1] * q[1]))
}

function holds(rig: Rig, moments: Moment[], still = moments) {
  expect(slide(still)).toBeLessThan(0.005)
  expect(Math.min(...moments.flatMap((m) => [m.clearance.l, m.clearance.r]))).toBeGreaterThan(-0.003)
  const twist = Math.max(...moments.map((m) => Math.abs(wrap(facing(m, 'head') - facing(m, 'spine_03')))))
  expect(twist / deg).toBeLessThan(75)
  const ball = footShape(rig.measures).ball
  for (const m of moments.filter((m) => m.frame.state === 'stand')) {
    const { ahead, left } = lean(m)
    // between the ankle and the ball of the foot, and never outside the feet
    expect(ahead).toBeGreaterThan(0)
    expect(ahead).toBeLessThan(ball)
    expect(Math.abs(left)).toBeLessThan(0.45)
  }
}

describe.each<PersonName>(['young', 'old', 'heavy'])('%s adult standing', (name) => {
  const person = createPerson(1, PEOPLE[name])
  const rig = createRig(measure(person))

  test.each([0, 90, 180, 270])('ten seconds facing %s degrees', (heading) => {
    const moments = record(rig, person, [{ at: 0, command: { action: 'turn', heading: heading * deg } }], 16)
    const still = moments.slice(-600)
    // the first step of a commanded turn may still slide; the ten seconds after it may not
    holds(rig, moments, still)
    expect(still.every((m) => m.frame.state === 'stand')).toBe(true)
    expect(Math.abs(wrap(facing(moments.at(-1)!, 'pelvis') - heading * deg)) / deg).toBeLessThan(5)
    // within a centimetre of the same place over the feet, whichever way they lie in the world
    const ball = footShape(rig.measures).ball
    for (const m of still.slice(120)) expect(Math.abs(lean(m).ahead - ball * STANDS.over)).toBeLessThan(0.018)
  })

  test('three full circles in thirds', () => {
    const script: Script[] = Array.from({ length: 9 }, (_, i) => ({ at: i * 4, command: { action: 'turn', heading: wrap((i + 1) * 120 * deg) } }))
    holds(rig, record(rig, person, script, 38))
  })
})
