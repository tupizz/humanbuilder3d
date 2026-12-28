import { describe, expect, it } from 'vitest'
import { female, male } from './anthropometry.ts'
import { measure } from './measure.ts'
import { NECK_RING, neckRing } from './neck.ts'
import { createPerson, weightOf } from './person.ts'
import { inRange } from './range.ts'
import { fromQuery, toQuery } from './url.ts'

describe('person record', () => {
  it('gives the same person for the same seed and survives the address bar', () => {
    for (let seed = 0; seed < 50; seed++) {
      const person = createPerson(seed)
      expect(createPerson(seed)).toEqual(person)
      expect(fromQuery(toQuery(person))).toEqual(person)
      const changed = createPerson(seed, { height: 1.81, fat: 0.33, sex: 0.5, age: 61, proportions: { legs: 1.5 }, face: { nose: -1 }, hair: { style: 'short' } })
      expect(fromQuery(toQuery(changed))).toEqual(changed)
    }
  })

  it('derives weight from height, fat and muscle', () => {
    // 80 kg at 1.80 m with 20 % fat is a fat-free mass index of 64 / 3.24
    expect(weightOf({ height: 1.8, fat: 0.2, muscle: 64 / 3.24 })).toBeCloseTo(80, 6)
  })

  it('keeps everybody inside the bodies that the learned model knows', () => {
    const wild = { fat: 0.7, muscle: 40, age: 7, proportions: { shoulders: 2.5 } }, thin = { fat: 0, muscle: 1, age: 120, proportions: { shoulders: -2.5 } }
    for (let seed = 0; seed < 200; seed++) for (const patch of [{}, wild, thin]) {
      const p = createPerson(seed, patch)
      expect(inRange(p)).toEqual(p)
    }
  })

  it('reads the average soldier back from the survey', () => {
    for (const [sex, table, fat] of [[0, female, 0.3], [1, male, 0.21]] as const) {
      const height = table.stature.mean
      const person = createPerson(1, { sex, age: 30, height, fat, muscle: (table.weight.mean * (1 - fat)) / height ** 2, proportions: { legs: 0, arms: 0, shoulders: 0, hips: 0, neck: 0, hands: 0, feet: 0, head: 0 } })
      const m = measure(person)
      const near = (value: number, row: { mean: number; sd: number }) => expect(Math.abs(value - row.mean)).toBeLessThan(row.sd)
      near(m.girth.chest, table.chestcircumference)
      near(m.girth.waist, table.waistcircumference)
      near(m.girth.buttock, table.buttockcircumference)
      near(m.girth.neck, table.neckcircumference)
      near(m.heights.crotch, table.crotchheight)
      near(m.length.upperArm, table.acromionradialelength)
    }
  })
})

describe('neck ring', () => {
  it('is mirrored, as long as the neck girth, and higher behind', () => {
    for (const seed of [1, 2, 3]) {
      const m = measure(createPerson(seed))
      const ring = neckRing(m)
      let length = 0
      for (let i = 0; i < NECK_RING; i++) {
        const j = (i + 1) % NECK_RING
        length += Math.hypot(...[0, 1, 2].map((k) => ring.positions[j * 3 + k] - ring.positions[i * 3 + k]))
        const mirror = (NECK_RING - i) % NECK_RING
        expect(ring.positions[mirror * 3]).toBeCloseTo(-ring.positions[i * 3], 7)
        expect(ring.positions[mirror * 3 + 1]).toBeCloseTo(ring.positions[i * 3 + 1], 7)
      }
      expect(Math.abs(length - m.girth.neck)).toBeLessThan(0.004)
      expect(ring.positions[24 * 3 + 1]).toBeGreaterThan(ring.positions[1])
      expect(ring.positions[12 * 3]).toBeGreaterThan(0)
    }
  })
})
