import { expect, test } from 'vitest'
import { directions, pointing } from './sight.ts'
import { quantile } from './pointing.ts'
import { figure } from '../preview/subjects/learned.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { measure } from '../../src/person/measure.ts'
import { createRig } from '../../src/motion/solver.ts'
import { deg } from '../../src/motion/real/legs.ts'
import { here } from '../../src/motion/analyse.ts'
import { move } from '../../src/motion/moves.ts'
import { sample } from './check.ts'

test('the skinned fingertip lies on the eye-to-target ray across both hands and all 24 bodies', () => {
  const points = directions()
  expect(points).toHaveLength(144)
  const worst = points.reduce((a, b) => a.angle > b.angle ? a : b)
  expect.soft(worst.angle, JSON.stringify(worst)).toBeLessThanOrEqual(4.1)
  expect.soft(Math.abs(quantile(points.map(p => p.angle), 0.5) - 2.1)).toBeLessThan(0.3)
  const finger = quantile(points.map(p => p.axis), 0.5)
  expect.soft(finger).toBeGreaterThan(5.3)
  expect.soft(finger).toBeLessThan(19.5)
  for (const p of points) {
    expect(p.raw, 'before the gaze overlay').toBeLessThanOrEqual(4.1)
    expect(p.elbow).toBeGreaterThanOrEqual(4.8)
    expect(p.elbow).toBeLessThanOrEqual(22)
    expect(Math.abs(p.wrist)).toBeLessThanOrEqual(60)
    expect(p.deviation).toBeGreaterThanOrEqual(-30)
    expect(p.deviation).toBeLessThanOrEqual(20)
    expect(p.pronation).toBeGreaterThanOrEqual(-85)
    expect(p.pronation).toBeLessThanOrEqual(82)
  }
}, 30000)

test('the tip follows a moving target, clears a nearby one and can reach down and overhead', () => {
  for (const i of [0, 11, 14, 23]) {
    const f = figure(sample[i])
    const to: Vec3 = [2, 1.3, 4], read = pointing(f, 'l', to)
    read(96)
    for (let j = 0; j < 6; j++) {
      to[0] += 0.08
      to[1] += 0.06
      const row = read(10)
      expect.soft(row.angle, JSON.stringify(row)).toBeLessThan(6)
    }
    for (const target of [[-1.6, 0, 2.8], [-1.2, 3.5, 3], [-0.32, 1.45, 0.77], [-3.7, 1.5, 1.25]] as Vec3[]) {
      const row = pointing(f, 'r', target)(110)
      expect.soft(row.angle, JSON.stringify(row)).toBeLessThan(5)
      expect.soft(row.room, 'tip beyond target').toBeGreaterThan(0)
      expect(row.elbow).toBeLessThanOrEqual(145.001)
    }
  }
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
