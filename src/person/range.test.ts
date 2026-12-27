import { describe, expect, test } from 'vitest'
import { createPerson, weightOf } from './person.ts'
import { bodyRange, inRange, withFat, withSex, withWeight } from './range.ts'
import { usualFat } from './targets.ts'

const man = inRange(createPerson(1, { sex: 1, age: 35, height: 1.76, fat: 0.22, muscle: 20 }))
const extra = (p: typeof man) => p.fat - usualFat(weightOf(p) / p.height ** 2, p.sex)

describe('what the controls do to a person', () => {
  test('nobody leaves the bodies the model has learned', () => {
    for (let seed = 1; seed < 300; seed++) {
      const p = inRange(createPerson(seed, { age: seed % 80 })), r = bodyRange(p.sex)
      expect(p.age).toBeGreaterThanOrEqual(18)
      expect(p.fat).toBeGreaterThanOrEqual(r.fat[0])
      expect(p.fat).toBeLessThanOrEqual(r.fat[1])
      expect(p.muscle).toBeGreaterThanOrEqual(r.muscle[0])
      expect(p.muscle).toBeLessThanOrEqual(r.muscle[1])
      expect(Math.abs(p.proportions.shoulders)).toBeLessThanOrEqual(1.5)
    }
  })

  test('weight: ten kilos more are ten kilos more, most of them fat, and the person stays as lean or soft for their size', () => {
    const heavier = withWeight(man, weightOf(man) + 10)
    expect(weightOf(heavier) - weightOf(man)).toBeCloseTo(10, 6)
    const fatKg = heavier.fat * weightOf(heavier) - man.fat * weightOf(man)
    expect(fatKg).toBeGreaterThan(5)
    expect(fatKg).toBeLessThan(10)
    expect(extra(heavier)).toBeCloseTo(extra(man), 6)
  })

  test('weight never jumps, takes from the other when one range ends, and stops when both have', () => {
    const r = bodyRange(1)
    let last = 0
    for (let kg = 40; kg < 170; kg++) {
      const p = withWeight(man, kg), got = weightOf(p)
      expect(got).toBeGreaterThanOrEqual(last - 1e-9)
      expect(p.fat).toBeGreaterThanOrEqual(r.fat[0] - 1e-9)
      expect(p.fat).toBeLessThanOrEqual(r.fat[1] + 1e-9)
      expect(p.muscle).toBeGreaterThanOrEqual(r.muscle[0] - 1e-9)
      expect(p.muscle).toBeLessThanOrEqual(r.muscle[1] + 1e-9)
      last = got
    }
    expect(last).toBeCloseTo((24 * 1.76 ** 2) / (1 - 0.42), 6)
    expect(weightOf(withWeight(man, 40))).toBeCloseTo((17 * 1.76 ** 2) / (1 - 0.08), 6)
  })

  test('fat keeps the weight and stops where muscle would leave its range', () => {
    for (const fat of [0.05, 0.12, 0.3, 0.5]) expect(weightOf(withFat(man, fat))).toBeCloseTo(weightOf(man), 6)
    expect(withFat(man, 0.12).fat).toBeCloseTo(0.12, 9)
    expect(withFat(man, 0.5).muscle).toBeGreaterThanOrEqual(17 - 1e-9)
  })

  test('sex keeps the place inside the range and comes back to the same person', () => {
    const there = withSex(man, 0), back = withSex(there, 1)
    expect(there.fat).toBeGreaterThan(man.fat)
    expect(there.muscle).toBeLessThan(man.muscle)
    expect(back.fat).toBeCloseTo(man.fat, 9)
    expect(back.muscle).toBeCloseTo(man.muscle, 9)
  })
})
