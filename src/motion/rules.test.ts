/** Every rule first has to catch a movement broken on purpose, and to leave the whole one alone. */
import { describe, expect, test } from 'vitest'
import { forward } from '../body/pose.ts'
import { IDENTITY, mul, rx } from '../body/quat.ts'
import { bone, BONES } from '../body/skeleton.ts'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import type { Vec3 } from '../person/vec.ts'
import { engine, posed, record } from './analyse.ts'
import { ALLOWED, FASTEST, judge, neckAngle, seam, type Check, type Posed, type Stretch } from './rules.ts'
import { FIVE } from './scenarios.ts'
import { createRig } from './solver.ts'

const deg = Math.PI / 180
const person = createPerson(1, FIVE.old), rig = createRig(measure(person))
// the walk that is judged, whole: whatever a rule finds in it below is what was broken here
const good = posed(record(rig, person, [{ at: 0.3, command: { action: 'walk' } }], 6))
const copy = (poses: Posed[]): Posed[] => structuredClone(poses)
const value = (poses: Posed[], check: Check, stretch: Stretch = {}) => judge(rig, poses, { from: 3, to: 5.9, like: 'walk', ...stretch }).find((f) => f.check === check)!.value
const AT = 240
/** the tick from then on in which the left foot goes fastest */
const SWING = good.slice(AT, AT + 70).map((p, i) => [p.position[bone('foot_l')][2] - good[AT + i - 1].position[bone('foot_l')][2], AT + i]).sort((a, b) => b[0] - a[0])[0][1]

/** Moves a bone and all that hangs from it. */
const move = (p: Posed, names: string[], by: Vec3) => { for (const n of names) p.position[bone(n)] = p.position[bone(n)].map((v, k) => v + by[k]) as Vec3 }
const leg = ['foot_l', 'ball_l'], both = [...leg, 'foot_r', 'ball_r']

const BROKEN: [what: string, check: Check, broken: () => Posed[], stretch?: Stretch][] = [
  ['feet that glide along', 'slide mm', () => copy(good).map((p, i) => (move(p, both, [0, 0, (0.15 * i) / 60]), p))],
  ['a floor that is too high', 'sinks mm', () => copy(good).map((p) => (move(p, both, [0, -0.01, 0]), p))],
  ['a foot pulled off its place', 'leaves its place mm', () => copy(good).map((p, i) => (i > AT && i < AT + 40 && move(p, both, [0, 0.03, 0]), p))],
  ['a hand that jumps for one tick', 'jolt g', () => copy(good).map((p, i) => (i === AT && move(p, ['hand_l'], [0, 0.06, 0]), p))],
  ['a shin four ticks ahead', 'speed x', () => copy(good).map((p, i) => ((p.position[bone('foot_l')] = i === SWING ? good[i + 4].position[bone('foot_l')].map((v, k) => v + good[i].position[0][k] - good[i + 4].position[0][k]) as Vec3 : p.position[bone('foot_l')]), p))],
  ['an elbow that shakes', 'trembles', () => copy(good).map((p, i) => (i > AT && i < AT + 20 && move(p, ['hand_l'], [0, 0, i % 2 ? 0.02 : 0]), p))],
  ['a knee bent the wrong way', 'knee forwards deg', () => copy(good).map((p, i) => (i > AT && i < AT + 60 && move(p, leg, [0, 0.05, 0.3]), p))],
  ['a wrist past its end', 'past a limit deg', () => copy(good).map((p, i) => (i === AT && (p.angles!.l!.arm!.wrist = 95 * deg), p))],
  ['a head turned too far', 'past a limit deg', () => copy(good).map((p, i) => (i === AT && (p.angles!.head!.twist = 50 * deg), p))],
  ['a pose that plays twice', 'same pose twice', () => copy(good).map((p, i, all) => (i === AT ? all[i - 1] : p))],
  ['a stop cut off in the middle of a step', 'not still m/s', () => copy(good), { still: { end: true } }],
]

/** Somebody flying for 0.13 s at 3 m/s and landing again, both feet moved with the body. */
const flight = (along: (t: number) => number, fall = 9.81): Posed[] => Array.from({ length: 30 }, (_, i) => {
  const p = structuredClone(good[200]), T = 8 / 60, t = Math.min(Math.max(0, (i - 10) / 60), T)
  for (const at of p.position) { at[1] += (fall * t * (T - t)) / 2 + (t > 0 && t < T ? 0.02 : 0); at[2] += 3 * (i / 60) + along(t / T) }
  return p
})
describe('both feet off the floor', () => {
  const both = (poses: Posed[]) => (['hurries in the air %', 'fall off g'] as const).map((check) => judge(rig, poses, { from: 0, to: 0.5 }).find((f) => f.check === check)?.value)
  test('thrown and let go it passes', () => { const [hurry, fall] = both(flight(() => 0)); expect(hurry).toBeLessThan(1); expect(fall).toBeLessThan(0.05) })
  test('a body that speeds up and brakes is caught', () => expect(both(flight((u) => 0.02 * Math.sin(2 * Math.PI * u)))[0]).toBeGreaterThan(ALLOWED['hurries in the air %']))
  test('one that glides without falling is caught', () => expect(both(flight(() => 0, 0))[1]).toBeGreaterThan(ALLOWED['fall off g']))
})

describe.each(BROKEN)('%s', (_, check, broken, stretch) => {
  test('is caught', () => expect(value(broken(), check, stretch)).toBeGreaterThan(ALLOWED[check]))
  if (!stretch) test('and the whole walk is not', () => expect(value(good, check)).toBeLessThanOrEqual(ALLOWED[check]))
})

test('somebody standing is still', () => {
  const standing = posed(record(rig, person, [], 3))
  expect(value(standing, 'not still m/s', { from: 1.5, to: 3, still: { start: true, end: true } })).toBeLessThan(ALLOWED['not still m/s'])
})

describe.each(Object.entries(FIVE))('%s standing', (_, patch) => {
  const person = createPerson(1, patch), rig = createRig(measure(person)), standing = posed(record(rig, person, [], 3))
  const fails = (poses: Posed[]) => judge(rig, poses, { from: 1.5, to: 3, still: { end: true } }).filter((f) => f.check.startsWith('stands') && f.value > f.limit).map((f) => f.check)
  test('stands as people do', () => expect(fails(standing)).toEqual([]))
  test('on bent knees is caught', () => expect(fails(copy(standing).map((p) => (move(p, ['calf_l', 'calf_r'], [0, 0, 0.04]), p)))).toContain('stands: knee bent deg'))
  test('with the body over the toes is caught', () => expect(fails(copy(standing).map((p) => ((p.position = p.position.map((v): Vec3 => [v[0], v[1], v[2] + v[1] * 0.1])), p)))).toContain('stands: mass ahead %'))
})

test('a joint that keeps to the recorded speed is not faster than itself', () => {
  // the hinge of one knee turned at exactly the speed measured in the walk, one and a half times it, and twice
  for (const [times, passes] of [[1, true], [1.45, true], [2, false]] as const) {
    const knee = bone('calf_l'), foot = bone('foot_l'), start = good[200]
    const poses = Array.from({ length: 12 }, (_, i) => {
      const p = structuredClone(start), a = ((FASTEST.walk.knee * times) / 60) * i * deg, [x, y, z] = [0, 1, 2].map((k) => start.position[foot][k] - start.position[knee][k])
      p.position[foot] = [start.position[knee][0] + x, start.position[knee][1] + y * Math.cos(a) - z * Math.sin(a), start.position[knee][2] + y * Math.sin(a) + z * Math.cos(a)]
      return p
    })
    expect(value(poses, 'speed x', { from: 0, to: 12 / 60 }) <= ALLOWED['speed x']).toBe(passes)
  }
})

test('a cycle cut short is caught, a steady one is not', () => {
  const steady = posed(record(rig, person, [{ at: 0.3, command: { action: 'walk' } }], 7.5, 240, engine).slice(4 * 240))
  expect(seam(rig, steady).cycles).toBeGreaterThan(1)
  expect(seam(rig, steady)['angle deg']).toBeLessThan(1)
  // every second stride with the hand held further forward
  const stride = seam(rig, steady).seconds * 240
  const cut = copy(steady).map((p, i) => (Math.floor(i / stride) % 2 && move(p, ['hand_l'], [0, 0, 0.03]), p))
  expect(seam(rig, cut)['angle deg']).toBeGreaterThan(1)
  expect(seam(rig, cut)['place mm']).toBeGreaterThan(10)
}, 60_000)

describe('the neck of somebody standing', () => {
  const still = BONES.map(() => IDENTITY)
  // the body at rest carries the head, and is straight up to 31: what somebody lost is counted from there, and a pose must add nothing
  const at31 = createRig(measure(createPerson(1, { age: 31 })))
  const lost = (age: number, bow = 0) => {
    const person = createPerson(1, { age }), rig = createRig(measure(person))
    const { world, pose } = record(rig, person, [], 1).at(-1)!.frame
    const rotations = pose.rotations.map((q, i) => (i === bone('neck_01') ? mul(q, rx(bow)) : q))
    return neckAngle(forward(at31.rest, { rotations: still, translation: [0, 0, 0] })) - neckAngle(bow ? forward(rig.rest, { ...pose, rotations }) : world)
  }
  test('a young adult holds the head as the body at rest', () => expect(Math.abs(lost(25))).toBeLessThan(0.5))
  test('a neck three degrees further ahead is caught', () => expect(lost(25, 3 * deg)).toBeGreaterThan(1.5))
  // 1.6 degrees a decade, between 0.9 and 2.3 (doi 10.3390/app14198639)
  test.each([45, 65, 80])('at %i it closed as much as in people', (age) => {
    expect(lost(age)).toBeGreaterThan(0.09 * (age - 31))
    expect(lost(age)).toBeLessThan(0.23 * (age - 31))
  })
})
