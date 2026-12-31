/** Test-only skeleton. Its one linear elbow ramp checks the route through the engine, never the appearance of a gesture. */
import { expect, test } from 'vitest'
import { bone } from '../../src/body/skeleton.ts'
import { createRig } from '../../src/motion/solver.ts'
import { Known } from '../../src/motion/real/known.ts'
import { move } from '../../src/motion/moves.ts'
import { measure } from '../../src/person/measure.ts'
import { dot, normalize, sub, type Vec3 } from '../../src/person/vec.ts'
import gait from '../../src/motion/real/data/gait.json' with { type: 'json' }
import { sample as synthetic } from './fixture.ts'
import { sample } from './check.ts'
import { readArms } from './fbx.ts'
import { gesture, type Request, type Take } from '../../src/motion/real/gesture.ts'
import { reduce } from './reduce.ts'

const frames = readArms(new TextEncoder().encode(synthetic(true)).buffer)
const take = (kind: Take['kind'], id = 1) => reduce('test' + id, kind, 'r', frames, 30)
const library = [take('wave'), take('point'), ...[1, 2, 3, 4, 5].map(i => take('talk', i))]
function actor(request: Request, i = 7, walk = false) {
  const person = sample[i], rig = createRig(measure(person))
  const moving = move(rig, person, { known: Known.running(gait), bring: async () => {} })
  if (walk) moving.command({ action: 'walk', speed: 1.31 })
  const play = gesture(rig, person.seed, library, request)
  const tick = () => {
    const base = moving.advance(1 / 60)
    return { base, frame: play.advance(base, 1 / 60) }
  }
  return { tick, play }
}

test('a missing or malformed source cannot produce a gesture', () => {
  expect(() => gesture(createRig(measure(sample[0])), 0, [], { action: 'wave' })).toThrow(/wave/)
  expect(() => reduce('bad', 'talk', 'l', [], 30)).toThrow()
  expect(() => reduce('bad', 'talk', 'l', [{ ...frames[0], l: { ...frames[0].l, elbow: NaN } }, frames[1]], 30)).toThrow()
})
test.each([false, true])('one hand follows the take while walking=%s, stops smoothly and leaves both feet alone', walk => {
  const { tick, play } = actor({ action: 'wave' }, 9, walk)
  let high = 0, last = 0, worst = 0
  for (let i = 0; i < 270; i++) {
    if (i === 53) play.stop()
    const { base, frame } = tick()
    for (const key of ['foot_r', 'foot_l', 'ball_r', 'ball_l', ...(walk ? [] : ['hand_l'])]) expect(frame.world.position[bone(key)]).toEqual(base.world.position[bone(key)])
    const delta = frame.angles.r!.arm!.elbow! - base.angles.r!.arm!.elbow!
    worst = Math.max(worst, Math.abs(delta - last))
    high = Math.max(high, delta)
    last = delta
    if (i === 269) expect(frame).toBe(base)
  }
  expect(worst).toBeLessThan(0.14)
  expect(high).toBeGreaterThan(0.35)
})
test('a presentation follows a moving target after the gaze lead, through the index finger of either arm', () => {
  for (const i of [0, 1, 11, 23]) for (const side of ['l', 'r']) {
    const to: Vec3 = [side === 'l' ? 2 : -2, 1.35, 4]
    const { tick } = actor({ action: 'point', to: () => to }, i)
    for (let t = 0; t < 155; t++) {
      if (t === 95) to[1] += 0.55
      const { base, frame } = tick()
      if (t < 10) expect(frame).toBe(base)
      if (t !== 91 && t !== 154) continue
      const at = (k: string) => frame.world.position[bone(k + '_' + side)]
      const ray = normalize(sub(at('index_03'), at('index_01')))
      expect(dot(ray, normalize(sub(to, at('index_03'))))).toBeGreaterThan(Math.cos(5 * Math.PI / 180))
    }
  }
})
test('two people with different seeds yield the floor for 30 seconds and avoid repeating a short sequence', () => {
  const a = actor({ action: 'talk', turn: 0 }, 1), b = actor({ action: 'talk', turn: 1 }, 8)
  const turns: string[] = []
  for (let i = 0; i < 1800; i++) {
    a.tick()
    b.tick()
    expect(Boolean(a.play.take && b.play.take)).toBe(false)
    const id = a.play.take ? 'a.' + a.play.take : b.play.take ? 'b.' + b.play.take : undefined
    if (id && turns.at(-1) !== id) turns.push(id)
  }
  expect(turns.length).toBeGreaterThanOrEqual(7)
  expect(turns.slice(1).every((t, i) => t[0] !== turns[i][0])).toBe(true)
  expect(new Set(turns).size).toBeGreaterThanOrEqual(7)
})
