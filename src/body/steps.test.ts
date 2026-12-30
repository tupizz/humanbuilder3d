import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { folding, readFolds, refold, STEP } from './folds.ts'
import { forward, type Pose } from './pose.ts'
import { BONES } from './skeleton.ts'
import type { Vec3 } from '../person/vec.ts'
import { GRAIN, SWITCH } from '../render/levels.ts'

const folds = await readFolds(readFileSync(new URL('data/folds-2.bin', import.meta.url))), count = folds.vertex.reduce((most, v) => Math.max(most, v), 0) + 1
/** Every joint turns a little and each its own way, `t` tells how far. */
const world = (t: number) => {
  const rotations = BONES.map((_, i) => { const a = 0.25 * Math.sin(t + i), n = [Math.sin(i * 3), Math.cos(i * 5), Math.sin(i * 7)], l = Math.hypot(...n); return [...n.map((c) => (c / l) * Math.sin(a / 2)), Math.cos(a / 2)] })
  return forward(BONES.map((): Vec3 => [0, 0, 0]), { translation: [0, 0, 0], rotations } as unknown as Pose)
}
const skin = (grain: number, ...times: number[]) => { const f = folding(count); for (const t of times) refold(folds, world(t), 1, f, grain); return f.sum.map((s) => s) }

describe('folds of somebody far away, in larger steps', () => {
  const exact = skin(1, 0.9)
  for (const grain of [8, 16, 64]) it(`steps of ${grain} leave no point further off than six of them`, () => {
    const coarse = skin(grain, 0.2, 0.5, 0.9)
    let most = 0
    for (let v = 0; v < coarse.length; v += 3) most = Math.max(most, Math.hypot(coarse[v] - exact[v], coarse[v + 1] - exact[v + 1], coarse[v + 2] - exact[v + 2]))
    // a step moves a point by 127 of these units at most
    expect(most * STEP).toBeLessThan(6 * grain * 127 * STEP)
    expect(most).toBeGreaterThan(0)
  })
  it('gives the same pose the same skin, whatever came before', () => expect(skin(16, 2.5, 1.4, 0.9)).toEqual(skin(16, 0.9)))
  it('comes back to the exact folds with the finest step', () => {
    const f = folding(count)
    refold(folds, world(0.4), 1, f, 64)
    refold(folds, world(0.9), 1, f)
    expect(f.sum).toEqual(exact)
  })
  // where each version is seen largest, on somebody small, whose pixels are the smallest
  for (const level of [1, 2] as const) it(`leaves version ${level} within a fifth of a pixel`, () => {
    const pixel = 1.5 / SWITCH[level - 1].over
    let most = 0
    for (const t of [0.9, 2.1, 3.3, 4.7]) {
      const near = skin(1, t), far = skin(GRAIN[level], t)
      for (let v = 0; v < near.length; v += 3) most = Math.max(most, Math.hypot(far[v] - near[v], far[v + 1] - near[v + 1], far[v + 2] - near[v + 2]))
    }
    expect((most * STEP) / pixel).toBeLessThan(0.2)
  })
  it('goes by the finest step close by', () => expect(GRAIN[0]).toBe(1))
})
