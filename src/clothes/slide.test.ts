/** A turn through a learnt or hung pose, a repeated picture, a slow
 * picture and a change of body must not revive an old shirt front. */
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import { descent } from '../../tools/clothes/sections.ts'
import { cut, data, folds, mark } from '../../tools/levels/people.ts'
import { Quaternion } from 'three/webgpu'
import type { Pose } from '../body/pose.ts'
import { bone } from '../body/skeleton.ts'
import { ry } from '../body/quat.ts'
import { Mind, type SampledPose } from '../human/mind.ts'
import { here } from '../motion/analyse.ts'
import { skinMesh } from '../render/bodyMesh.ts'
import { clothe, type Clothed, type Tailored } from '../render/cloth.ts'
import { loadClothLevels } from './levels.ts'
import { patterns } from './middle.ts'
import { learning } from './moves.ts'
import { outfit } from './outfit.ts'
import { atOnce } from './ride.ts'

await loadClothLevels()
const subject = descent('seed7')
const { body, measures, scale } = subject.shape
const pattern = patterns(data, cut)
const upright = subject.down[0].pose
const bend = subject.down[50].pose
const turned = { ...bend, rotations: bend.rotations.slice() }
turned.rotations[bone('spine_03')] = ry(1.1)
const live: Clothed[] = []
afterEach(() => { for (const c of live.splice(0)) c.dispose() })

function error(a: Float32Array, b: Float32Array) {
  let max = 0
  for (let i = 0; i < a.length; i += 3) max = Math.max(max, (a[i] - b[i]) ** 2 + (a[i + 1] - b[i + 1]) ** 2 + (a[i + 2] - b[i + 2]) ** 2)
  return 1000 * Math.sqrt(max)
}

test('intermediate samples keep the bend while a replacement body stands up', () => {
  const old = new Mind(subject.person, measures, {}, here)
  old.do('crouch', { depth: 1 })
  for (let i = 0; i < 90; i++) old.tick()
  old.pose(0)
  const once = new Mind(subject.person, measures, {}, here, old)
  const twice = new Mind(subject.person, measures, {}, here, old)
  once.tick(true)
  twice.tick(true)
  twice.tick(true)
  const halfway = twice.pose(0).pose.earlier![0]
  const shown = once.pose(0).pose
  const unit = (q: Pose['rotations'][number]) => new Quaternion(...q).normalize()
  for (const [i, q] of shown.rotations.entries()) {
    expect(unit(q).angleTo(unit(halfway.pose.rotations[i]))).toBeLessThan(0.00001)
  }
})

for (const [long, short] of [[false, true], [true, false], [true, true]]) describe(
  (long ? 'long sleeves' : 'tee') + (short ? ' and shorts' : ' and trousers'), () => {
    const worn = outfit(pattern({ long, short, shoe: 'plain', sock: undefined }), body, measures)
    const end = worn.shirt.outer * 3
    const dress = (before?: Tailored) => {
      const bare = skinMesh(body, mark, measures, folds, scale)
      const c = clothe(bare, worn, body, measures, undefined, before)
      live.push(c)
      let tick = 0
      const show = (pose: Pose, slack = 0, earlier?: SampledPose['earlier']) => {
        tick += 1 + (earlier?.length ?? 0)
        const frame: SampledPose = { ...pose, tick, earlier }
        c.refine(frame, {}, slack)
        return c.moved.slice(0, end)
      }
      return { c, show, bare }
    }
    let settled: Float32Array, standing: Float32Array
    const moves = atOnce(learning(worn, body, measures, folds, scale, [upright]))
    beforeAll(() => {
      settled = dress().show(bend)
      standing = dress().show(upright)
    })
    for (const path of ['hung', 'learnt'] as const) test(path + ' breaks the slide across a turn', () => {
      const { c, show } = dress()
      if (path === 'hung') c.hang({ pose: upright, clothes: moves.mean })
      else c.learn(moves)
      show(turned)
      show(upright)
      expect(error(show(bend), settled)).toBeLessThan(0.01)
    })

    for (const slack of [0, 0.002]) test('a held pose settles with tolerance ' + slack, () => {
      const { show } = dress()
      show(turned)
      const first = show(bend)
      expect(error(first, settled)).toBeGreaterThan(10)
      let last = first
      for (let i = 0; i < 24; i++) last = show(bend, slack)
      expect(error(last, settled)).toBeLessThan(0.1)
    })

    test('an untimed pose is independent of the preceding picture', () => {
      const { c, show } = dress()
      show(turned)
      c.pose(bend, 0)
      expect(error(c.moved.subarray(0, end), settled)).toBeLessThan(0.01)
      c.refine(turned)
      c.refine(bend)
      expect(error(c.moved.subarray(0, end), settled)).toBeLessThan(0.01)
    })

    test('a borrowed fit is released while the new moves are still in flight', () => {
      const first = dress()
      first.c.learn(moves)
      first.show(turned)
      first.show(bend)
      const next = dress(first.c.handOver())
      next.show(bend)
      for (let i = 0; i < 30; i++) next.show(upright)
      expect(error(next.c.moved.subarray(0, end), standing)).toBeLessThan(0.1)
    })

    test('a visible four-tick picture continues the unfinished slide', () => {
      const a = dress(), b = dress()
      for (const d of [a, b]) d.show(turned)
      let expected = a.show(bend)
      for (let i = 0; i < 3; i++) expected = a.show(bend)
      // Use the mover's real clock, holding the target pose fixed for
      // four ticks. A clock discontinuity would drop the unfinished slide.
      const mind = new Mind(subject.person, measures, {}, here)
      mind.tick(true)
      mind.pose(0)
      for (let i = 0; i < 4; i++) mind.tick(true)
      const frame = mind.pose(0).pose
      const picture = { ...frame, ...bend, earlier: frame.earlier?.map(() => ({ pose: bend, breath: 0 })) }
      b.c.refine(picture)
      const actual = b.c.moved.subarray(0, end)
      expect(error(actual, expected)).toBeLessThan(0.1)
      expect(error(expected, settled)).toBeGreaterThan(10)
    })

    test('the displacement of a weight preview never enters the next fit', () => {
      const a = dress(), b = dress()
      const lay = new Float32Array([...worn.shirt.positions, ...worn.trousers.positions])
      for (const d of [a, b]) d.show(turned)
      let max = 0
      for (let i = 1; i <= 60; i++) {
        a.c.carry(lay)
        // The worker may only supply a new preview every other picture.
        // The panel must keep moving at the same rate between replies.
        if (i % 2) b.c.carry(lay.map((x, j) => j < end && j % 3 === 2 ? x + 0.02 + i / 3000 : x))
        max = Math.max(max, error(a.show(bend), b.show(bend)))
      }
      expect(max).toBeLessThan(0.01)
      expect(error(b.c.moved.subarray(0, end), settled)).toBeLessThan(0.1)
    })

    test('place breaks continuity even when the new clock would show the same tick', () => {
      const { c, show } = dress()
      show(turned)
      const mind = new Mind(subject.person, measures, {}, here)
      mind.tick(true)
      mind.pose(0)
      mind.place({ facing: Math.PI })
      mind.tick(true)
      const picture = { ...mind.pose(0).pose, ...bend }
      c.refine(picture)
      expect(error(c.moved.subarray(0, end), settled)).toBeLessThan(0.1)
    })

    test('a static or learnt intermediate pose costs no extra skin updates', () => {
      const { c, bare, show } = dress()
      c.learn(moves)
      show(upright)
      const skin = vi.spyOn(bare, 'refine')
      show(upright, 0, [1, 2].map(() => ({ pose: upright, breath: 0 })))
      expect(skin.mock.calls.length).toBeLessThanOrEqual(1)
    })
  })
