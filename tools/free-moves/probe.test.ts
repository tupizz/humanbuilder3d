import { test, expect } from 'vitest'
import { through } from './probe.ts'

// A fold in a sleeve, an open hem and a point beyond it must not count as hand penetration.
// The panel faces +X, with a matching back. A small incursion must be visible from either side.
test('the hand sensor measures depth in mm and rejects points outside the garment', () => {
  const cloth = new Float32Array([0, -1, -1, 0, 1, -1, 0, 0, 1, -0.2, -1, -1, -0.2, 1, -1, -0.2, 0, 1])
  const panels = new Uint32Array([0, 1, 2, 3, 5, 4])
  function depth(x: number, y = 0, z = 0) {
    return through(new Float32Array([x, y, z]), [0], cloth, panels)
  }
  expect(depth(0.002)).toBe(0)
  expect(depth(-0.002)).toBeCloseTo(2, 4)
  expect(depth(-0.198)).toBeCloseTo(2, 4)
  expect(depth(-0.203)).toBe(0)
  expect(depth(-0.13, 0.99, 0.98)).toBe(0)
})
