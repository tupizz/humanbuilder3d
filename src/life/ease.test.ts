/** Somebody standing still at ease, read from the angles alone. */
import { expect, test } from 'vitest'
import { localRotations } from '../body/joints.ts'
import { forward } from '../body/pose.ts'
import { bone } from '../body/skeleton.ts'
import { intrusion } from '../motion/analyse.ts'
import { sole } from '../motion/feet.ts'
import { createRig } from '../motion/solver.ts'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import { deg } from './chance.ts'
import { atEase } from './ease.ts'

const people = [18, 27, 35, 48, 60, 68, 76, 85].map((age, i) => createPerson(i + 1, { age, fat: i % 3 ? undefined : 0.42 }))

test('one hip is higher, both soles are level and no limb is in the body', () => {
  for (const person of people) {
    const angles = atEase(person), rig = createRig(measure(person))
    const world = forward(rig.rest, { rotations: localRotations(rig.measures, angles), translation: [0, 0, 0] })
    const heights = (['l', 'r'] as const).flatMap((s) => { const at = sole(rig, world, s); return [at.heel[1], at.ball[1], at.toe[1]] })
    expect(Math.abs(angles.pelvis!.list!) / deg).toBeGreaterThan(0.3)
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.002)
    expect(intrusion(rig, { world, angles } as Parameters<typeof intrusion>[1]).depth).toBeLessThan(0.005)
  }
})

test('the same person stands the same way, and no two hands are alike', () => {
  const poses = people.map(atEase)
  expect(atEase(people[0])).toEqual(poses[0])
  for (const p of poses) expect(Math.abs(p.l!.arm!.fist! - p.r!.arm!.fist!)).toBeGreaterThan(0.03)
  expect(new Set(poses.map((p) => p.l!.arm!.fist!.toFixed(2))).size).toBeGreaterThan(4)
})

test('hips and shoulders are as uneven as in people who wait, and not to one side', () => {
  // fifty recorded people: hips 0.7 to 2.5 degrees and shoulders 1.1 to 3.7, eight in ten of them; 1.4 and 2.3 in the middle
  const crowd = Array.from({ length: 40 }, (_, i) => createPerson(i + 1, { age: 20 + i }))
  const lines = crowd.map((person) => {
    const angles = atEase(person), rig = createRig(measure(person)), world = forward(rig.rest, { rotations: localRotations(rig.measures, angles), translation: [0, 0, 0] })
    return ['thigh', 'upperarm'].map((n) => { const l = world.position[bone(`${n}_l`)], r = world.position[bone(`${n}_r`)]; return Math.atan2(l[1] - r[1], Math.hypot(l[0] - r[0], l[2] - r[2])) / deg })
  })
  const middle = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1]
  for (const [k, low, high] of [[0, 0.7, 2.5], [1, 1.1, 3.7]]) {
    expect(middle(lines.map((l) => Math.abs(l[k])))).toBeGreaterThan(low)
    expect(middle(lines.map((l) => Math.abs(l[k])))).toBeLessThan(high)
    const left = lines.filter((l) => l[k] > 0).length
    expect(left).toBeGreaterThan(10)
    expect(left).toBeLessThan(30)
  }
})
