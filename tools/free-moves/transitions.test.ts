import { test, expect } from 'vitest'
import { Mind } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { bone } from '../../src/body/skeleton.ts'
import { forward } from '../../src/body/pose.ts'
import { deg } from '../../src/motion/real/legs.ts'
import { measure } from '../../src/person/measure.ts'
import { createPerson } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { arc, seeds, series } from './transitions.ts'

test.each(['orbit', 'pass', 'reverse'] as const)('reaches again after turning without snapping at a moving target (%s)', name => {
  const rows = series(name)
  for (const k of ['hand', 'neck', 'head', 'finger'] as const) {
    const worst = rows.reduce((a, b) => a[k] > b[k] ? a : b)
    expect.soft(worst[k], k + JSON.stringify(worst)).toBeLessThan(({ hand: 12, neck: 8, head: 10, finger: 5 })[k])
  }
  for (const r of rows) {
    if (name !== 'reverse') expect.soft(Math.abs(r.turn), JSON.stringify(r)).toBeGreaterThan(name === 'orbit' ? 265 : 75)
    expect.soft(r.high, JSON.stringify(r)).toBeGreaterThan(0.69)
  }
}, 60000)

test.each(['switch', 'crouch'] as const)('fingers blend from the actual outgoing pose (%s)', name => {
  expect(Math.max(...series(name).map(r => r.finger))).toBeLessThan(name === 'switch' ? 3 : 5)
}, 30000)

test.each(seeds)('a reach ordered mid-stride rises even when braking changes the bearing, seed %i', seed => {
  const person = createPerson(seed), m = measure(person), missed: number[] = []
  for (let degrees = -180; degrees < 180; degrees += 10) {
    const mind = new Mind(person, m, {}, here)
    mind.do('walk', { speed: 1.3 })
    for (let i = 0; i < 132; i++) mind.tick()
    const [x, y, z] = arc(degrees * deg)
    mind.do('point', { to: [x + mind.at[0], y, z + mind.at[2]] })
    for (let i = 0; i < 410; i++) mind.tick()
    const { position } = forward(m.rest as Vec3[], mind.pose(1).pose)
    if (Math.max(position[bone('hand_l')][1], position[bone('hand_r')][1]) < person.height * 0.68) missed.push(degrees)
  }
  expect(missed).toEqual([])
}, 90000)

test('a new place just inside the reach during a turn does not strand the hand in the dead band', () => {
  const p = createPerson(3), m = measure(p), mind = new Mind(p, m, {}, here)
  const to = { at: arc(105 * deg) }
  mind.do('point', { to })
  for (let i = 0; i < 520; i++) {
    if (i >= 45 && i < 205) to.at = arc(mind.facing + 72 * deg)
    mind.tick()
  }
  const { position } = forward(m.rest as Vec3[], mind.pose(1).pose)
  expect(Math.max(position[bone('hand_l')][1], position[bone('hand_r')][1])).toBeGreaterThan(0.7 * p.height)
})
