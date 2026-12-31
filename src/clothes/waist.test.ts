/** A closed waist can still have a long flap or jump up between frames. */
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { beforeAll, describe, expect, test } from 'vitest'
import { openings, subjects } from '../../tools/clothes/waist.ts'

const actions = ['take', 'put', 'crouch', 'squat'] as const
// Maximum opening (mm²) and largest 60 Hz step of any hem stitch (mm),
// measured on 4f90e5f2 in the order above. Steps rounded up to a micron.
const limits: Record<number, number[][]> = {
  7: [[0, 35.036], [0, 35.754], [0, 10.343], [0, 0]],
  101: [[9, 34.737], [0, 34.895], [0, 13.205], [0, 0]],
  76: [[0, 12.844], [0, 12.927], [0, 9.504], [0, 0]],
  2: [[0, 83.856], [0, 81.829], [108, 109.299], [9, 0]],
  10: [[0, 13.056], [0, 13.017], [0, 6.945], [0, 0]],
}

// Every outer front vertex, in tenths of a millimetre, from tools/clothes/front.ts.
// At the lowest pelvis height use 4f90e5f2, except for crouch from 1ea6d408.
const data = gunzipSync(readFileSync(new URL('front.i16.gz', import.meta.url)))
let offset = 0
for (const seed of subjects) describe('plain T-shirt and trousers on ' + seed, () => {
  let samples: Awaited<ReturnType<typeof openings>>
  beforeAll(async () => { samples = await openings(seed) }, 180_000)

  for (const [i, action] of actions.entries()) {
    const length = data.readUInt32LE(offset), start = offset + 4
    offset = start + 2 * length
    test(action + ' keeps the front within 3 mm of the reference fit', () => {
      const xyz = samples.bottom[action]
      expect(xyz.length).toBe(length)
      let worst = 0
      const error = (k: number) => 1000 * xyz[k] - data.readInt16LE(start + 2 * k) / 10
      for (let k = 0; k < length; k += 3) worst = Math.max(worst, Math.hypot(error(k), error(k + 1), error(k + 2)))
      expect(worst + Math.sqrt(3) * 0.05).toBeLessThanOrEqual(3)
    })
    test(action + ' keeps the opening and the hem step within the live limits', () => {
      const rows = samples.result.filter(v => v.action === action)
      const [opening, step] = limits[seed][i]
      expect(rows.length).toBeGreaterThan(0)
      expect.soft(Math.max(...rows.map(v => v.area)), 'mm² at the waist').toBeLessThanOrEqual(opening)
      expect.soft(Math.max(...rows.map(v => v.step)), 'mm per frame').toBeLessThanOrEqual(step)
    })
  }
})
