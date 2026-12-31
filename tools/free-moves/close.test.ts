import { expect, test } from 'vitest'
import { bone } from '../../src/body/skeleton.ts'
import { forward } from '../../src/body/pose.ts'
import { Mind } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { measure } from '../../src/person/measure.ts'
import { distance, type Vec3 } from '../../src/person/vec.ts'
import { bodies } from './boundaries.ts'

test('small depth errors near a vertical point do not keep swapping the feet or the arm', () => {
  const p = bodies[0], m = measure(p), a = new Mind(p, m, {}, here)
  const to = { at: [0, 3, 0] as Vec3 }
  a.do('point', { to })
  let turn = 0, low = Infinity, step = 0, last: Vec3[] | undefined
  for (let i = 0; i < 450; i++) {
    if (i >= 120) to.at[2] = a.at[2] - (i % 2 ? 0.24 : 0.26)
    a.tick()
    turn = Math.max(turn, Math.abs(a.facing))
    const { position } = forward(m.rest as Vec3[], a.pose(1).pose)
    const hands = [position[bone('hand_l')], position[bone('hand_r')]]
    if (i >= 120) {
      low = Math.min(low, Math.max(...hands.map(h => h[1])))
      for (const j of [0,1]) step = Math.max(step, distance(hands[j], last![j]))
    }
    last = hands
  }
  expect(turn).toBeLessThan(0.15)
  expect(low).toBeGreaterThan(p.height * 0.85)
  expect(step).toBeLessThan(0.06)
})
