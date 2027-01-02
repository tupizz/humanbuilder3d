// Nobody's two halves are alike: at rest one brow or lid stands a little higher, a smile begins on one side, and strong expressions take the rest's own hold away.
import { describe, expect, it } from 'vitest'
import { createActing } from './acting.ts'
import { expressionOf, MOODS, type MoodName } from './moods.ts'
import { toneOf, yielding } from './sides.ts'

const NONE = { brows: 0, lids: 0, smile: 0 }, pulls = (moves: Record<string, number>) => [moves.lip_corner_puller_l, moves.lip_corner_puller_r]
/** when each corner of the mouth has made a tenth of its way, and where both end */
function smiling(seed: number, sides?: typeof NONE) {
  const acting = createActing(seed, sides), begins = [NaN, NaN]
  acting.advance(0)
  acting.feel('smile')
  let last: Record<string, number> = {}
  for (let t = 0; t < 1.6; t += 1 / 120) {
    last = { ...acting.advance(1 / 120).moves }
    pulls(last).forEach((v, i) => { if (Number.isNaN(begins[i]) && v > 0.06) begins[i] = t })
  }
  return { begins, ends: pulls(last) }
}

describe('the two sides of a face', () => {
  it('without a say of their own every expression is as it was', () => {
    for (const mood of Object.keys(MOODS) as MoodName[]) for (const force of [0.3, 1]) expect(expressionOf(mood, force, NONE)).toEqual(expressionOf(mood, force))
    expect(smiling(5, NONE)).toEqual(smiling(5))
  })
  it('a smile begins on the side that leads and goes further there', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) for (const side of [1, -1]) {
      const { begins, ends } = smiling(seed, { ...NONE, smile: side }), [first, later] = side > 0 ? [0, 1] : [1, 0]
      expect(begins[later] - begins[first]).toBeGreaterThan(0.08)
      expect(begins[later] - begins[first]).toBeLessThan(0.4)
      expect(ends[first]).toBeGreaterThan(ends[later])
      expect(ends[later] / ends[first]).toBeGreaterThan(0.6)
    }
  })
  it('both sides together smile as much as before', () => {
    const sum = (v: number[]) => v[0] + v[1], was = sum(pulls(expressionOf('smile')))
    for (const smile of [-1, -0.4, 0.2, 1]) expect(sum(pulls(expressionOf('smile', 1, { ...NONE, smile })))).toBeCloseTo(was, 5)
  })
  it('the hold of a resting brow or lid is small, stays in a calm face and gives way to a strong one', () => {
    const sides = { brows: 1, lids: -1, smile: 0 }, tone = toneOf(sides)
    expect(tone.outer_brow_raiser_l).toBeCloseTo(-tone.outer_brow_raiser_r, 9)
    expect(Math.abs(tone.outer_brow_raiser_l)).toBeLessThan(0.15)
    expect(yielding(expressionOf('calm'), sides)).toEqual(expressionOf('calm'))
    const strong = yielding(expressionOf('attention'), sides), plain = expressionOf('attention')
    for (const [name, v] of Object.entries(tone)) if (name.includes('brow')) expect(strong[name] - plain[name]).toBeCloseTo(-v, 2)
    const laugh = yielding(expressionOf('laugh'), sides)
    expect(laugh.upper_lid_raiser_l).toBeCloseTo(-tone.upper_lid_raiser_l, 2)
  })
})
