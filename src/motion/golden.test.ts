/** An empty wish changes nothing, and every scenario puts the joints where the record has them, which tools/move-golden.ts writes. */
import { expect, test } from 'vitest'
import { axisAngle, mul, rotate } from '../body/quat.ts'
import { bone } from '../body/skeleton.ts'
import type { Vec3 } from '../person/vec.ts'
import { furthest, NEAR, places, POINTS, unpack } from './golden.ts'
import golden from './golden.json' with { type: 'json' }
import type { ScenarioName } from './scenarios.ts'

const NAMES = Object.keys(golden.scenes) as ScenarioName[], walk = () => places('walk', (m) => m.advance(1 / 60))

test.each(NAMES)('%s: the joints are where they were', (name) => {
  const miss = furthest(places(name, (m) => m.advance(1 / 60, {})), unpack(golden.scenes[name]))
  expect(miss.off, `${miss.point} at ${miss.second.toFixed(2)} s, metres`).toBeLessThan(NEAR)
})
test('an empty wish gives the same places as none, to the last digit', () => expect(places('walk', (m) => m.advance(1 / 60, {}))).toEqual(walk()))

test('a foot 3 mm off in one tick shows', () => {
  for (const c of [0, 1, 2]) {
    const is = walk()
    is[200][3 * POINTS.indexOf('foot_l') + c] += 0.003
    expect(furthest(is, unpack(golden.scenes.walk))).toMatchObject({ point: 'foot_l', second: 200 / 60 })
    expect(furthest(is, unpack(golden.scenes.walk)).off).toBeGreaterThan(NEAR)
  }
})
test('a wrist turned by 2 degrees in one tick shows, whatever way it turns', () => {
  const at = (t: Float64Array, n: string) => [...t.subarray(3 * POINTS.indexOf(n), 3 * POINTS.indexOf(n) + 3)] as Vec3
  for (const axis of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]) {
    const is = walk(), t = is[310], wrist = at(t, 'hand_r'), turn = axisAngle(axis, (2 * Math.PI) / 180)
    for (const n of ['middle_03_r', 'pinky_03_r']) t.set(rotate(turn, at(t, n).map((v, k) => v - wrist[k]) as Vec3).map((v, k) => v + wrist[k]), 3 * POINTS.indexOf(n))
    const miss = furthest(is, unpack(golden.scenes.walk))
    expect(miss.second).toBeCloseTo(310 / 60)
    expect(miss.off).toBeGreaterThan(NEAR)
  }
})
test('a place that is no number is never forgotten, nor what was wrong before it', () => {
  const is = walk()
  is[50][0] += 1
  is[100][4] = NaN
  expect(furthest(is, unpack(golden.scenes.walk)).off).not.toBeLessThan(NEAR)
})
// no joint hangs on these, so no place moves with them
test.each(['head', 'ball_l', 'thumb_03_r', 'index_03_l', 'ring_03_r', 'upperarm_twist_02_l'])('a turn of 1 degree in one tick shows: %s', (name) => {
  let tick = 0
  const is = places('walk', (m) => {
    const frame = m.advance(1 / 60), rotations = [...frame.pose.rotations]
    if (tick++ === 200) rotations[bone(name)] = mul(rotations[bone(name)], axisAngle([0, 1, 0], Math.PI / 180))
    return { ...frame, pose: { ...frame.pose, rotations } }
  }), miss = furthest(is, unpack(golden.scenes.walk))
  expect(miss.off).toBeGreaterThan(NEAR)
  expect(miss.point).toContain(name)
  expect(miss.second).toBeCloseTo(200 / 60)
})
