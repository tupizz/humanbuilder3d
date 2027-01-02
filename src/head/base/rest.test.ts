// How a face looks when it does nothing. Years alone must not make anybody sad; and nobody smiles, takes fright or becomes somebody else for it.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import type { V3 } from '../math.ts'
import { poser, prepareBase, type Built } from './face.ts'
import { unpack } from './file.ts'

const base = prepareBase(await unpack(readFileSync(new URL('../data/head-2.bin', import.meta.url)))), place = new Map([...base.surfaces.skin.vertices].map((v, i) => [v, i]))
const PEOPLE = 60, AGES = [25, 45, 66, 80]
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length, share = (v: number[], is: (x: number) => boolean) => v.filter(is).length / v.length

/** Millimetres a visitor sees, up is plus. */
function seen({ head: { positions: p, landmarks: l, eyes, lashes } }: Built) {
  const { markWeights: w, marks } = base.tables, height = (mark: number) => [0, 1, 2].reduce((sum, j) => sum + w.data[mark * 3 + j] * p[place.get(marks.data[mark * 3 + j])! * 3 + 1], 0)
  const at = (v: number) => [0, 1, 2].map((k) => p[place.get(v)! * 3 + k]) as V3, middle = l.sto[1], sides = [54, 48].map((mark) => (height(mark) - middle) * 1000)
  return {
    /** both corners of the mouth over its middle */
    corners: mean(sides), askew: Math.abs(sides[0] - sides[1]),
    /** how far the lips are from how the shut ones of the average head meet, at the worst place of the line */
    slit: Math.max(...base.seal.pairs.map(({ upper, lower, step }) => (at(upper)[1] - at(lower)[1] - step[1]) * 1000)),
    lid: (Math.max(...lashes[0].map((q) => q[1])) - eyes[0][1]) * 1000,
    brow: (l.b0[1] - eyes[0][1]) * 1000, tail: (l.b4[1] - l.b0[1]) * 1000,
  }
}
const known = new Map<string, ReturnType<typeof seen>[]>()
const faces = (sex: number, age: number, patch: PersonPatch = {}) => {
  const key = JSON.stringify([sex, age, patch])
  if (!known.has(key)) known.set(key, Array.from({ length: PEOPLE }, (_, i) => seen(poser(base, createPerson(i + 1, { sex, age, ...patch }))())))
  return known.get(key)!
}
const row = (sex: number, age: number, what: keyof ReturnType<typeof seen>, patch?: PersonPatch) => faces(sex, age, patch).map((f) => f[what])

describe.each([['women', 0], ['men', 1]] as const)('%s at rest', (_, sex) => {
  describe.each(AGES)('at %i years', (age) => {
    it('the mouth hangs in one of seven at the most', () => expect(share(row(sex, age, 'corners'), (v) => v < 0)).toBeLessThanOrEqual(1 / 7))
    it('nobody looks sad: no corner lies more than half a millimetre low', () => expect(Math.min(...row(sex, age, 'corners'))).toBeGreaterThan(-0.5))
    // a slight smile lifts the corners by two millimetres and more; one in ten has a mouth that is drawn so
    it('people do not smile', () => {
      expect(mean(row(sex, age, 'corners'))).toBeLessThan(1.4)
      expect(share(row(sex, age, 'corners'), (v) => v > 2)).toBeLessThanOrEqual(0.1)
    })
    it('some are serious and others friendly', () => {
      const corners = row(sex, age, 'corners').sort((a, b) => a - b)
      expect(corners[3]).toBeLessThan(0.5)
      expect(corners[PEOPLE - 4] - corners[3]).toBeGreaterThan(1)
    })
    it('nobody sneers', () => expect(Math.max(...row(sex, age, 'askew'))).toBeLessThan(2))
    it('nobody takes fright: the lid covers the edge of the iris', () => expect(Math.max(...row(sex, age, 'lid'))).toBeLessThan(5.3))
    // near the corners they lie up to 0.7 mm further apart, one before the other, and nothing shows between them
    it('the lips stay shut', () => expect(Math.max(...row(sex, age, 'slit'))).toBeLessThan(0.7))
  })
  it('years alone do not pull the mouth down', () => expect(mean(row(sex, 80, 'corners'))).toBeGreaterThan(mean(row(sex, 25, 'corners')) - 0.35))
  it('nor the end of the brow by more than a millimetre', () => expect(mean(row(sex, 80, 'tail'))).toBeGreaterThan(mean(row(sex, 25, 'tail')) - 1))
  it('and the brows are not held up', () => expect(mean(row(sex, 80, 'brow'))).toBeLessThan(mean(row(sex, 25, 'brow')) + 1.2))
  // fat weighs on the cheek and the jaw, and there is none to speak of in a brow
  it('weight does not press on the eyes', () => expect(mean(row(sex, 80, 'brow', { fat: sex ? 0.38 : 0.45 }))).toBeGreaterThan(mean(row(sex, 80, 'brow')) - 0.25))
  it('weight does not make the old sad either', () => expect(share(row(sex, 80, 'corners', { fat: sex ? 0.38 : 0.45 }), (v) => v < 0)).toBeLessThanOrEqual(1 / 7))
})

// Millimetres on the head of the model, measured on the commit before the rest became calm (f43133fd).
it.each([
  [11, 0, 25, { n: [0.02, 304.59, 121.03], prn: [0.16, 268.6, 141.69], al: [16.57, 255.86, 120.88], en: [15.86, 295.75, 113.05], ex: [43.63, 296.8, 108.68], go: [53.76, 226.02, 63.11], t: [74.06, 282.75, 32.82], gn: [-0.55, 196.39, 119.57] }],
  [12, 1, 45, { n: [0.14, 308.41, 127.61], prn: [0.26, 269.16, 153.75], al: [21.82, 257.95, 127.64], en: [17.63, 301.83, 109.33], ex: [45.66, 301.74, 105.45], go: [64.19, 218.66, 50.63], t: [77.93, 282.24, 23.96], gn: [-0.98, 188.83, 126.71] }],
  [13, 0, 66, { n: [0.11, 308.53, 122.19], prn: [0.03, 267.68, 142.93], al: [17.24, 254.44, 121.67], en: [16.56, 297.99, 111.98], ex: [43.38, 299.03, 107.77], go: [53.06, 222.82, 63.23], t: [73.96, 283.91, 28.95], gn: [-1.18, 194.64, 120.94] }],
  [14, 1, 80, { n: [0.01, 308.87, 126.89], prn: [0.04, 270.36, 152.19], al: [20.54, 260.7, 125.46], en: [18.62, 300.16, 109.61], ex: [47.17, 298.87, 105.91], go: [61.1, 220.85, 52.38], t: [77.59, 281.09, 29.56], gn: [-0.95, 190.24, 120.67] }],
])('seed %i keeps nose, chin, jaw, ears and eyes where they were', (seed, sex, age, was) => {
  const { landmarks } = poser(base, createPerson(seed, { sex, age }))().head
  for (const [name, at] of Object.entries(was)) expect(Math.hypot(...at.map((v, k) => v - landmarks[name][k] * 1000)), name).toBeLessThan(0.6)
})
