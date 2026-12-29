import { describe, expect, test } from 'vitest'
import { createPerson, type Person } from './person.ts'
import { solve, tape } from './solve.ts'

const sizes = (p: Person) => {
  const { numbers, scale } = solve(p), at = (ring: 'waist' | 'seat' | 'thigh') => tape(ring, numbers), waist = at('waist'), seat = at('seat')
  return { ratio: waist.girth / seat.girth, waist: waist.girth * scale * 100, deep: waist.deep * scale * 100, hip: seat.girth * scale * 100, thigh: at('thigh').girth * scale * 100 }
}
const middle = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1]
const usual = (sex: number, fat: number, bmi: number, fatPattern: number) => {
  const all = Array.from({ length: 9 }, (_, i) => sizes(createPerson(i + 1, { sex, fat, age: 40, height: sex ? 1.75 : 1.62, muscle: bmi * (1 - fat), fatPattern })))
  return Object.fromEntries((Object.keys(all[0]) as (keyof typeof all[0])[]).map((k) => [k, middle(all.map((a) => a[k]))])) as typeof all[0]
}

/**
 * Waist by hip of 40 year olds of this sex, fat and body mass index, NHANES 2017-2018, fat by X-ray: the 5th, the 95th
 * and the 98th of a hundred people. Fat of 42 % is all a man may have here, and more than any there has, so that row is drawn on from the others.
 */
const REAL: [sex: number, fat: number, bmi: number, low: number, high: number, most: number][] = [
  [0, 0.2, 20.6, 0.722, 0.919, 0.942],
  [0, 0.32, 25.1, 0.772, 0.969, 0.992],
  [0, 0.45, 32.4, 0.825, 1.021, 1.045],
  [1, 0.2, 24.5, 0.836, 0.982, 0.997],
  [1, 0.32, 28.7, 0.907, 1.054, 1.068],
  [1, 0.42, 32.5, 0.965, 1.112, 1.126],
]

/** seed, sex, fat; waist, seat, thigh and chest in metres and the first number of the body, as page-3 has them, taken again when the lump at the index finger went: the tapes moved by 4 micrometres at most */
const BEFORE = [
  [1, 0, 0.2, 0.70718957, 0.83204465, 0.48770434, 0.85103072, -1.13654555],
  [2, 0, 0.45, 1.06606367, 1.03991509, 0.61510229, 1.03622997, 0.76107172],
  [3, 1, 0.2, 0.9306712, 0.9509178, 0.53497195, 1.04983439, -0.65040751],
  [4, 1, 0.42, 1.19443634, 1.03640814, 0.56996276, 1.14808623, 0.29020217],
]

describe('where the fat goes', () => {
  test.each(REAL)('sex %d, fat %d, index %d: 0 and 1 are the two ends of real people', (sex, fat, bmi, low, high, most) => {
    const [hips, half, belly] = [0, 0.5, 1].map((f) => usual(sex, fat, bmi, f))
    expect(Math.abs(hips.ratio - low)).toBeLessThan(0.03)
    expect(belly.ratio).toBeGreaterThan(high - 0.03)
    expect(belly.ratio).toBeLessThan(most + 0.03)
    // in ANSUR II each tenth of the ratio goes with 2.1 to 2.5 cm less hip, 1.7 to 2 cm less thigh and 2.2 to 2.5 cm more depth
    const way = belly.ratio - hips.ratio
    expect(hips.hip - belly.hip).toBeGreaterThan(way * 14)
    expect(hips.thigh - belly.thigh).toBeGreaterThan(way * 14)
    // nobody in the survey is flatter at the navel than 10.3 % of the height, and the tape there reads 6 mm more
    expect(hips.deep).toBeLessThan(Math.max(half.deep - (half.ratio - hips.ratio) * 11, (sex ? 175 * 0.097 : 162 * 0.103) + 0.7))
    expect(belly.deep - half.deep).toBeGreaterThan((belly.ratio - half.ratio) * 11)
  })

  test('halfway is the body it was before the ends were moved', () => {
    for (const [seed, sex, fat, waist, seat, thigh, chest, first] of BEFORE) {
      const { numbers, scale } = solve(createPerson(seed, { sex, fat, age: 30 + seed * 9, fatPattern: 0.5 })), at = (ring: 'waist' | 'seat' | 'thigh' | 'chest') => tape(ring, numbers).girth * scale
      expect([at('waist'), at('seat'), at('thigh'), at('chest'), numbers[1]].map((v, i) => Math.abs(v - [waist, seat, thigh, chest, first][i]) < 1e-6)).toEqual(Array(5).fill(true))
    }
  })

  test('every step towards the belly makes the waist larger by the hip', () => {
    for (const [sex, fat, bmi] of REAL) {
      const all = [0, 0.25, 0.5, 0.75, 1].map((f) => usual(sex, fat, bmi, f).ratio)
      for (let i = 1; i < all.length; i++) expect(all[i]).toBeGreaterThan(all[i - 1])
    }
  })
})
