import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { exposure } from '../../tools/clothes/exposure.ts'
import { inspectLegs } from '../../tools/clothes/socks.ts'
import { base, cut, data, folds, mark, plan } from '../../tools/levels/people.ts'
import { MARK } from '../body/skin.ts'
import { readLevels } from '../levels/file.ts'
import { thinned } from '../levels/thin.ts'
import { createPerson } from '../person/person.ts'
import { shapeWhole } from '../person/whole.ts'
import { skinMesh } from '../render/bodyMesh.ts'
import { clothe } from '../render/cloth.ts'
import { rings } from './cut.ts'
import { patterns } from './middle.ts'
import { outfit } from './outfit.ts'

test('a visible triangle, the same one behind fabric and one hidden by another leg', () => {
  // 20 x 10 mm right triangle. None of the corners of the larger triangle
  // project onto the patch of skin being measured.
  const patch = (z: number, margin = 0) => {
    const positions = Float32Array.of(0.1 - margin, -margin, z, 0.12 + 3 * margin, -margin, z, 0.1 - margin, 0.01 + 3 * margin, z)
    return { positions, rest: positions, indices: Uint32Array.of(0, 1, 2) }
  }
  const leg = patch(0.002), outer = patch(0, 0.01)
  const seen = exposure(leg, outer, [])
  expect(seen.area[0]).toBeCloseTo(100)
  expect(seen.area[4]).toBe(0)
  expect(seen.mm).toBeCloseTo(2)
  // A sloping panel z = (x - 0.1) / 2. The furthest point is 30 mm
  // along the skin normal but only 30 / sqrt(1.25) from the cloth.
  const slope = patch(0, 0.04)
  for (let i = 0; i < 9; i += 3) slope.positions[i + 2] = (slope.positions[i] - 0.1) / 2
  const tilted = exposure(patch(0.03), slope, [])
  expect(tilted.area[0]).toBeCloseTo(100)
  expect(tilted.mm).toBeCloseTo(30 / Math.sqrt(1.25), 0)
  // Looking into an opening, the ankle can be in front of the other
  // side of the shoe while still inside the nearest wall.
  const walls = Float32Array.of(...outer.positions, ...patch(0.001, 0.01).positions)
  const opening = { positions: walls, rest: walls, indices: Uint32Array.of(0, 1, 2, 3, 5, 4) }
  expect(exposure(leg, opening, []).area[0]).toBe(0)
  expect(exposure(leg, patch(0.004, 0.01), []).mm).toBe(0)
  expect(exposure(leg, outer, [patch(0.004, 0.02)]).area[0]).toBe(0)
})

// A free heel can show the lining with no skin outside. A stiff one
// cuts through the ankle, and too abrupt a bend turns the upper over.
for (const [id, wearer] of [[0, '7'], [1, '76'], [4, '23'], [9, 'short heavy woman']] as const) {
  test('the skin fills the opening without breaking through on ' + wearer, { timeout: 120_000 }, () => {
    const frames = inspectLegs(id, true)
    expect(new Set(frames.map(f => f.level))).toEqual(new Set([0, 1, 2]))
    if (id !== 4) expect(frames.map(f => f.name)).toEqual(expect.arrayContaining(['walk', 'full']))
    if (id === 0) {
      // The published cut (a685ae4f) measured 5.179 and 4.808 mm,
      // including the thickness of the leather. Allow 0.1 mm for sampling.
      const stood = frames.find(f => f.pair === 'shorts/none/plain' && f.name === 'stop' && f.level === 0)
      expect(stood?.fit?.gap).toBeLessThan(5.28)
      expect(stood?.fit?.back).toBeLessThan(4.91)
      expect(frames.some(f => f.pair === 'pants/none/boot')).toBe(true)
    }
    if (id === 9) {
      const heel = frames.filter(f => f.pair === 'shorts/none/trainer' && f.level === 0)
      expect(heel.map(f => f.name + f.frame)).toEqual(expect.arrayContaining(['run180', 'up126', 'up144', 'full120']))
      expect(Math.max(...heel.map(f => f.fit!.flips))).toBe(0)
      expect(Math.max(...heel.map(f => f.fit!.stretch))).toBeLessThan(2)
    }
    for (const frame of frames) {
      const label = JSON.stringify(frame)
      for (const result of Object.values(frame.pieces)) {
        expect(Math.max(...result.area), label).toBe(0)
        expect(result.mm, label).toBe(0)
      }
      expect(frame.shrink, label).toBeLessThan(0.1)
      expect(frame.indent, label).toBeLessThan(3)
    }
  })
}

test('the cut end of the shin stays inside a short sock even from far away', async () => {
  const { levels } = await readLevels(readFileSync(new URL('../levels/data/levels-1.bin', import.meta.url)))
  const { body, measures } = shapeWhole(data, base, plan, createPerson(3))
  const cutout = patterns(data, cut)({ short: true, long: false, sock: 'low', shoe: 'plain' })
  const worn = outfit(cutout, body, measures)
  const top = Math.max(...worn.layers[0].positions.filter((_, i) => i % 3 === 1))
  const drawn = body.indices.filter((v, i) => v < data.count && !worn.hidden[Math.floor(i / 3)] && mark[Math.floor(i / 3)] !== MARK.hidden)
  for (const list of [drawn, ...levels.map(level => thinned(drawn, level.body))]) {
    const edge = rings(list).flat().map(v => body.positions[3 * v + 1]).filter(y => y < top + 0.1)
    expect(edge.length).toBeGreaterThan(0)
    expect(Math.max(...edge)).toBeLessThan(top)
  }
})

// With no pose between the resize and the draw, a stale top can push
// the leg inward a full cuff-height away from the new opening.
test('the first resize uses the new sock edge even before posing', { timeout: 120_000 }, () => {
  const design = patterns(data, cut)({ short: true, long: false, sock: 'low', shoe: 'trainer' })
  const make = (height: number) => {
    const shape = shapeWhole(data, base, plan, createPerson(7, { height }))
    const { body, measures, scale } = shape
    const worn = outfit(design, body, measures)
    const dressed = clothe(skinMesh(body, mark, measures, folds, scale), worn, body, measures)
    return { ...shape, dressed, skin: dressed.mesh.geometry.getAttribute('position').array }
  }
  const small = make(1.51), tall = make(1.98)
  try {
    small.dressed.reshape(tall.body, tall.measures, tall.scale)
    let mm = 0
    for (let v = 0; v < data.count; v++) if (tall.skin[3 * v + 1] < 0.3) {
      const i = 3 * v
      mm = Math.max(mm, 1000 * Math.hypot(small.skin[i] - tall.skin[i], small.skin[i + 2] - tall.skin[i + 2]))
    }
    expect(mm).toBeLessThan(3)
  } finally {
    small.dressed.dispose()
    tall.dressed.dispose()
  }
})
