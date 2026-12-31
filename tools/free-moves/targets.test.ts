import { expect, test } from 'vitest'
import { bone } from '../../src/body/skeleton.ts'
import { dot, normalize, sub, type Vec3 } from '../../src/person/vec.ts'
import { measure } from '../../src/person/measure.ts'
import { createRig } from '../../src/motion/solver.ts'
import { deg } from '../../src/motion/real/legs.ts'
import { here } from '../../src/motion/analyse.ts'
import { move } from '../../src/motion/moves.ts'
import { sample } from './check.ts'

test('the index points within five degrees across the front of short and tall bodies', () => {
  let worst = { angle: 0, seed: 0, x: 0, y: 0 }
  for (const p of sample) {
    const rig = createRig(measure(p))
    for (const x of [-2.3, 2.3]) for (const y of [0.6, 1.5, 2.4]) {
      const to: Vec3 = [x, y, 4], one = move(rig, p, here), side = x < 0 ? 'r' : 'l'
      one.command({ action: 'point', to: () => to })
      for (let i = 0; i < 90; i++) one.advance(1 / 60)
      const at = one.current.world.position
      const tip = at[bone('index_03_' + side)], knuckle = at[bone('index_01_' + side)]
      const angle = Math.acos(Math.min(1, dot(normalize(sub(tip, knuckle)), normalize(sub(to, tip))))) / deg
      if (!Number.isFinite(angle)) throw new Error('Undefined finger direction')
      if (angle > worst.angle) worst = { angle, seed: p.seed, x, y }
    }
  }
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
