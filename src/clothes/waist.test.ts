/** A closed waist can still have a long flap or jump up between frames. */
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { beforeAll, describe, expect, test } from 'vitest'
import { combinations, models, reference, steps } from '../../tools/clothes/steps.ts'
import { openings, subjects } from '../../tools/clothes/waist.ts'

const actions = ['take', 'put', 'crouch', 'squat'] as const
// Maximum projected openings (mm²) on 7ee4a183, in action order.
const limits: Record<number, number[]> = {
  7: [0, 0, 0, 0],
  101: [9, 0, 0, 0],
  76: [0, 0, 0, 0],
  2: [0, 0, 108, 9],
  10: [0, 0, 0, 0],
}

// Every outer front vertex, in tenths of a millimetre, from tools/clothes/front.ts.
// At the lowest pelvis height use 7ee4a183 for all four actions.
const data = gunzipSync(readFileSync(new URL('front.i16.gz', import.meta.url)))
let offset = 0
for (const seed of subjects) describe('plain T-shirt and trousers on ' + seed, () => {
  let samples: Awaited<ReturnType<typeof openings>>
  beforeAll(async () => { samples = await openings(seed) }, 180_000)

  for (const [i, action] of actions.entries()) {
    const length = data.readUInt32LE(offset), start = offset + 4
    offset = start + 2 * length
    test(action + ' keeps the front within 0.1 mm of the reference fit', () => {
      const xyz = samples.bottom[action]
      expect(xyz.length).toBe(length)
      let worst = 0
      const error = (k: number) => 1000 * xyz[k] - data.readInt16LE(start + 2 * k) / 10
      for (let k = 0; k < length; k += 3) worst = Math.max(worst, Math.hypot(error(k), error(k + 1), error(k + 2)))
      expect(worst).toBeLessThanOrEqual(0.1)
    })
    test(action + ' keeps the opening within the live limit', () => {
      const rows = samples.result.filter(v => v.action === action)
      expect(rows.length).toBeGreaterThan(0)
      expect.soft(Math.max(...rows.map(v => v.area)), 'mm² at the waist').toBeLessThanOrEqual(limits[seed][i])
    })
  }
})

// Peak steps on the live cut (7ee4a183), rounded up to a micron.
// CHECK_STEPS compares each stitch with the full external capture.
const plain: Record<string, number> = {
  up: 17.044, '1': 12.176, '1-stop': 11.560, run: 17.085, 'run-stop': 15.230,
  '0.25': 10.315, '0.25-stop': 7.245,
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
    const live = cut === 'plain' ? reference(String(seed)) : undefined
    const rows = await steps(seed, cut, sequence, live)
    if (process.env.STEP_LOGS) writeFileSync(process.env.STEP_LOGS + '/' + seed + '-' + cut + '.csv',
      rows.map(row => [seed, cut, ...Object.values(row)].join(',')).join('\n') + '\n')
    for (const name of new Set(rows.map(row => row.name))) {
      const key = live ? 'extra' : 'peak'
      const worst = rows.filter(row => row.name === name).reduce((a, b) => a[key] > b[key] ? a : b)
      const peak = cut === 'short' || cut === 'both' ? shorts[seed]?.[name]?.[Number(cut === 'both')] : undefined
      const limit = live ? 0 : cut === 'plain' ? plain[name] : peak ?? 40
      expect.soft(worst[key], name + '#' + worst.frame + ' vertex ' + (key === 'peak' ? worst.vertex : worst.where)).toBeLessThanOrEqual(limit)
    }
  }, 600_000)
}
