/** A closed waist can still have a long flap or jump up between frames. */
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { beforeAll, describe, expect, test, vi } from 'vitest'
import { combinations, models, reference, steps, type Reference } from '../../tools/clothes/steps.ts'
import { openings, subjects } from '../../tools/clothes/waist.ts'
import * as bend from './bend.ts'

const actions = ['take', 'put', 'crouch', 'squat'] as const
// Maximum projected openings (mm²) on 4f90e5f2, in action order.
const limits: Record<number, number[]> = {
  7: [0, 0, 0, 0],
  101: [9, 0, 0, 0],
  76: [0, 0, 0, 0],
  2: [0, 0, 108, 9],
  10: [0, 0, 0, 0],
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
    test(action + ' keeps the opening within the live limit', () => {
      const rows = samples.result.filter(v => v.action === action)
      expect(rows.length).toBeGreaterThan(0)
      expect.soft(Math.max(...rows.map(v => v.area)), 'mm² at the waist').toBeLessThanOrEqual(limits[seed][i])
    })
  }
})

// Peak descent and return on 91207e6c, rounded up to 1 micron. The
// accepted deep bend already rested on the lap, unlike 774695ce.
const crouch: Record<number, number[]> = {
  7: [29.935, 32.735], 101: [19.905, 28.049], 76: [29.966, 29.420],
  2: [27.469, 43.472], 77: [30.650, 36.536], 78: [49.595, 22.934], 80: [20.560, 26.493],
}

// Accepted peaks on b12e79d8 in millimetres, rounded up to a micron.
// Wide shorts can catch the hem as one knee drops, the torso closes
// over the box or the person starts to rise from a shallow crouch.
const shorts: Record<number, Record<string, [number, number]>> = {
  76: { take: [15.046, 14.928], up: [17.166, 17.124] },
  101: { up: [17.719, 17.689], '0.5-stop': [16.397, 16.381] },
  78: { '0.5': [11.453, 11.451], '0.5-stop': [12.315, 12.312] },
}

// A raised knee must not lift the front onto a non-existent lap. Checking
// just the hem misses the sides. A maximum over the clip misses isolated
// jumps on quiet frames. Compare every vertex with its own 60 Hz step.
for (const { seed } of models) for (const cut of combinations) {
  // Run the full matrix against an external capture. In the regular suite
  // replay the regressions without relying on a second checkout.
  const brief = seed === 7 && cut === 'plain' ? ['up', '1'] as const :
    seed === 76 && cut === 'plain' ? ['run'] as const :
    seed === 101 && cut === 'plain' ? ['0.25'] as const :
    seed === 76 && cut !== 'plain' ? (cut === 'long' ? ['box'] as const : ['up', 'box'] as const) :
    (seed === 78 || seed === 101) && (cut === 'both' || cut === 'short') ? ['0.5'] as const : undefined
  const sequence = process.env.CHECK_STEPS ? undefined : brief
  if (!process.env.CHECK_STEPS && !sequence) continue
  test('front and side steps on ' + seed + ' in ' + cut, async () => {
    let live: Reference | undefined
    if (cut === 'plain') {
      // CHECK_STEPS points to the values measured on 774695ce by steps.ts.
      // With no external files replay the hanging fit without lap support.
      live = reference(String(seed))
      if (!live) {
        live = new Map()
        const hanging = vi.spyOn(bend, 'lapSupport').mockReturnValue({ weight: 0, brush: 0, reach: 0, drop: 0 })
        try { await steps(seed, cut, sequence, undefined, live) }
        finally { hanging.mockRestore() }
      }
    }
    const rows = await steps(seed, cut, sequence, live)
    if (process.env.STEP_LOGS) writeFileSync(process.env.STEP_LOGS + '/' + seed + '-' + cut + '.csv',
      rows.map(row => [seed, cut, ...Object.values(row)].join(',')).join('\n') + '\n')
    for (const name of new Set(rows.map(row => row.name))) {
      const deep = name === '1' || name === '1-stop'
      const key = !live || deep ? 'peak' : 'extra'
      const worst = rows.filter(row => row.name === name).reduce((a, b) => a[key] > b[key] ? a : b)
      const peak = cut === 'short' || cut === 'both' ? shorts[seed]?.[name]?.[Number(cut === 'both')] : undefined
      const limit = live ? deep ? crouch[seed][Number(name === '1-stop')] : 5 : peak ?? 40
      expect.soft(worst[key], name + '#' + worst.frame + ' vertex ' + (key === 'peak' ? worst.vertex : worst.where)).toBeLessThanOrEqual(limit)
    }
  }, 600_000)
}
