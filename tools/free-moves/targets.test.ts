import { expect, test } from 'vitest'
import { directions } from './reach.ts'
import { measure } from '../../src/person/measure.ts'
import { createRig } from '../../src/motion/solver.ts'
import { deg } from '../../src/motion/real/legs.ts'
import { here } from '../../src/motion/analyse.ts'
import { move } from '../../src/motion/moves.ts'
import { sample } from './check.ts'

test('the index points within five degrees across the front of short and tall bodies', () => {
  const points = directions()
  expect(points).toHaveLength(144)
  const worst = points.reduce((a, b) => a.angle > b.angle ? a : b)
  expect(worst.angle, JSON.stringify(worst)).toBeLessThan(5)
}, 30000)

test('both greetings keep the wrist and palm within the narrower adult ranges', () => {
  const values = { pronation: 0, supination: 0, wrist: 0 }
  for (const p of sample.slice(0, 4)) {
    const one = move(createRig(measure(p)), p, here)
    one.command({ action: 'wave', width: p.sex })
    for (let i = 0; i < 490; i++) {
      const a = one.advance(1 / 60).angles.r!.arm!
      values.pronation = Math.max(values.pronation, (a.pronation ?? 0) / deg)
      values.supination = Math.max(values.supination, -(a.pronation ?? 0) / deg)
      values.wrist = Math.max(values.wrist, Math.abs(a.wrist ?? 0) / deg)
    }
  }
  expect(values.pronation).toBeLessThanOrEqual(82.00001)
  expect(values.supination).toBeLessThanOrEqual(85.00001)
  expect(values.wrist).toBeLessThanOrEqual(60.00001)
}, 30000)
