/** Synthetic group statistics, deliberately unlike the presentation take. No actor tracks. */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { bone } from '../../src/body/skeleton.ts'
import { headFollows } from '../../src/head/gaze.ts'
import { inverse, rotate } from '../../src/body/quat.ts'
import { readGesture } from '../../src/motion/real/gestureFile.ts'
import { type PointMeasures, type Range, planPoint } from '../../src/motion/real/point.ts'
import { curves, CURVE_FILES, type CurveFile, move } from '../../src/motion/moves.ts'
import { deg } from '../../src/motion/real/legs.ts'
import { createRig } from '../../src/motion/solver.ts'
import { measure } from '../../src/person/measure.ts'
import { distance, dot, normalize, sub, type Vec3 } from '../../src/person/vec.ts'
import { subject } from './check.ts'

const fixed = (v: number): Range => [v, v, v]
const point: PointMeasures = {
  headLead: fixed(0.2), rise: fixed(0.4), fall: fixed(0.5),
  curve: [fixed(0), fixed(0.25), fixed(1)], elbow: fixed(18), clavicle: fixed(6),
  chest: fixed(7), headShare: fixed(0.3), clearance: fixed(0.09),
}
const file = { source: 'Fixture', license: 'fixture.txt', pieces: [], point }
const files = Object.fromEntries(CURVE_FILES.map(n => [n, n])) as Record<CurveFile, string>
const rig = createRig(measure(subject))
// A reach waits for the eyes and the head. Frames are counted from there.
const gaze = headFollows(subject.seed), waits = Math.ceil(gaze * 60)

test('a single point file contains either an aggregate or a calibrated presentation', () => {
  expect(readGesture('point', file).point).toEqual(point)
  for (const part of [{ index: { up: 2 } }, { eyeError: fixed(-1) }, { chestLine: null }, { chestLine: { min: 60, max: 1, slope: 1, intercept: 0 } },
    { chestLine: { min: 1, max: 30, slope: NaN, intercept: 0 } }, { headLead: [1, 0, 2] }, { fall: [1, 2] }, { clearance: fixed(-1) },
    { elbow: fixed(NaN) }, { chest: undefined }, { rise: fixed(0) }, { headShare: fixed(1.5) },
    { curve: [fixed(0), fixed(0.8)] }, { curve: [fixed(0), fixed(0.8), fixed(0.2), fixed(1)] },
    { curve: [fixed(0), [0.3, 0.2, 0.5], fixed(1)] }]) {
    expect(() => readGesture('point', { ...file, point: { ...point, ...part } })).toThrow(/point/)
  }
  expect(() => readGesture('point', { ...file, point: undefined })).toThrow(/point/)
  expect(() => readGesture('point', { ...file, pieces: [{ kind: 'point' }] })).toThrow(/point/)
})

test('one person keeps the same draw, all knots use the same percentile, and the middle can be asymmetric', () => {
  const source: PointMeasures = { ...point, rise: [0.25, 0.3, 0.7], fall: [0.5, 0.7, 0.85],
    curve: [fixed(0), [0.1, 0.2, 0.3], [0.5, 0.6, 0.7], fixed(1)] }
  const people = Array.from({ length: 128 }, (_, i) => planPoint(source, i))
  const times = people.map(p => p.rise)
  expect(Math.min(...times)).toBeGreaterThanOrEqual(0.25)
  expect(Math.max(...times)).toBeLessThanOrEqual(0.7)
  expect(times.filter(t => t <= 0.3).length).toBeGreaterThan(40)
  expect(new Set(times).size).toBeGreaterThan(110)
  for (const [i, p] of people.entries()) {
    const again = planPoint(source, i)
    expect(again.rise).toBe(p.rise)
    expect(again.fall).toBe(p.fall)
    expect(p.progress(2 / 3) - p.progress(1 / 3)).toBeCloseTo(0.4, 10)
    expect(p.progress(0)).toBe(0)
    expect(p.progress(1)).toBe(1)
    expect(p.progress(2)).toBe(1)
    expect(p.progress(0.5)).toBe(again.progress(0.5))
  }
})

async function play(target: Vec3, stats = point) {
  const asked: string[] = []
  const from = curves(files, async n => {
    asked.push(n)
    if (n === 'point.json') return { ...file, point: stats }
    return JSON.parse(readFileSync(new URL('../../src/motion/real/data/' + n, import.meta.url), 'utf8'))
  })
  await from.bring('walk')
  const one = move(rig, subject, from), still = move(rig, subject, from)
  await one.command({ action: 'point', to: () => target })
  expect(asked.slice(3)).toEqual(['point.json'])
  const frames = Array.from({ length: 110 + waits }, (_, i) => {
    if (i === 72 + waits) one.command({ action: 'stop' })
    return { frame: one.advance(1 / 60), base: still.advance(1 / 60), live: one.gesturing }
  })
  return frames.slice(waits)
}

test.each(['l', 'r'] as const)('aggregate-only pointing reaches the selected %s side and releases on its own clock', async side => {
  const sign = side === 'l' ? 1 : -1, to: Vec3 = [sign * 2.4, 1.6, 4]
  const frames = await play(to)
  const turn = (i: number) => {
    const { frame, base } = frames[i]
    return sign * (frame.angles.spine!.twist! - base.angles.spine!.twist!) / deg
  }
  expect(turn(10)).toBeCloseTo(0)
  // After a lead of 0.2 s, just past the middle of the 0.4 s rise. The first half covers
  // a quarter of the way and the second half the other three.
  const rise = ((24 + waits) / 60 - gaze - 0.2) / 0.4
  expect(rise).toBeGreaterThanOrEqual(0.5)
  expect(turn(23)).toBeCloseTo(7 * (0.25 + 1.5 * (rise - 0.5)), 6)
  expect(turn(60)).toBeCloseTo(7)
  const { frame, base } = frames[60]
  const arm = frame.angles[side]!.arm!
  expect(arm.elbow! / deg).toBeCloseTo(18)
  const at = (k: string) => frame.world.position[bone(k + '_' + side)]
  const dir = normalize(sub(at('index_03'), at('index_01')))
  expect(dot(dir, normalize(sub(to, at('index_03'))))).toBeGreaterThan(Math.cos(5 * deg))
  const shoulder = rotate(inverse(frame.world.rotation[bone('spine_03')]), sub(at('upperarm'), at('clavicle')))
  const upright = sub(rig.rest[bone('upperarm_' + side)], rig.rest[bone('clavicle_' + side)])
  expect(shoulder[2] - upright[2]).toBeGreaterThan(0.005)
  expect(frame.angles.head!.twist! - base.angles.head!.twist!).toBeGreaterThan(-10 * deg)
  expect(frames[98].live).toBe(true)
  expect(frames[104].live).toBe(false)
  expect(frames[104].frame.pose).toEqual(frames[104].base.pose)
})

test('head share, shoulder advance and clearance affect distinct parts of the reach', async () => {
  const to: Vec3 = [0.32, 1.45, 0.77]
  const held = async (stats: PointMeasures) => (await play(to, stats))[60].frame
  const a = await held({ ...point, clearance: fixed(0) })
  const b = await held({ ...point, clearance: fixed(0.18) })
  const c = await held({ ...point, clearance: fixed(0), headShare: fixed(0), clavicle: fixed(0) })
  const tip = bone('index_03_l')
  expect(distance(b.world.position[tip], to)).toBeGreaterThan(distance(a.world.position[tip], to) + 0.04)
  expect(a.angles.head!.twist!).toBeGreaterThan(c.angles.head!.twist!)
  expect(a.world.position[bone('upperarm_l')][2]).toBeGreaterThan(c.world.position[bone('upperarm_l')][2])
})

test.each([0.77, 0.82])('a close reach leaves room for the whole finger at depth %s m', async z => {
  const to: Vec3 = [0.32, 1.45, z]
  const { frame } = (await play(to))[60]
  const at = (name: string) => frame.world.position[bone(name + '_l')]
  const finger = normalize(sub(at('index_03'), at('index_01')))
  expect(distance(at('hand'), to) - rig.measures.length.hand).toBeGreaterThanOrEqual(0.089)
  expect(dot(finger, normalize(sub(to, at('index_03'))))).toBeGreaterThan(Math.cos(5 * deg))
})

test('the installed pointing file exposes all three hold angles as ranges', () => {
  const installed = readGesture('point', JSON.parse(readFileSync(new URL('../../src/motion/real/data/point.json', import.meta.url), 'utf8')))
  for (const key of ['elbow', 'clavicle', 'chest'] as const) {
    const band = installed.point![key]
    expect(band, key).toHaveLength(3)
    expect(band[1]).toBeGreaterThanOrEqual(band[0])
    expect(band[1]).toBeLessThanOrEqual(band[2])
  }
})

test('the chest fit saturates at the measured azimuths and keeps a seeded offset', () => {
  const data = { ...point, chest: [-3, -1, 3] as Range, chestLine: { min: -3, max: 76, intercept: -6.38, slope: 0.1051 } }
  const turn = planPoint(data, 27).chest
  expect(turn(0, -50)).toBe(turn(0, -3))
  expect(turn(0, 100)).toBe(turn(0, 76))
  expect(turn(0, 60) - turn(0, 0)).toBeCloseTo(6.306)
  expect(turn(0, 45)).toBe(planPoint(data, 27).chest(0, 45))
})
