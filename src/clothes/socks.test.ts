import { expect, test } from 'vitest'
import { exposure } from '../../tools/clothes/exposure.ts'
import { inspectLegs } from '../../tools/clothes/socks.ts'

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
  expect(exposure(leg, patch(0.004, 0.01), []).mm).toBe(0)
  expect(exposure(leg, outer, [patch(0.004, 0.02)]).area[0]).toBe(0)
})

test('skin stays inside the lower layers during a stride and a deep bend', () => {
  for (const id of [0, 1, 9]) {
    const frames = inspectLegs(id, true)
    expect(new Set(frames.map(f => f.name))).toEqual(new Set(['walk', 'full']))
    expect(new Set(frames.map(f => f.level))).toEqual(new Set([0, 1, 2]))
    for (const frame of frames) {
      // Less than a pixel where the normal mesh replaces the close one.
      expect(frame.indent, JSON.stringify(frame)).toBeLessThan(3)
      for (const result of Object.values(frame.pieces)) {
        expect(Math.max(...result.area), JSON.stringify(frame)).toBe(0)
        expect(result.mm).toBe(0)
      }
    }
  }
}, 40_000)
