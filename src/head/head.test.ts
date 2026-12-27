// Expected values come from published tables and from the contract, never from the generator.
import { beforeAll, describe, expect, it } from 'vitest'
import { createPerson, limits, type PersonPatch } from '../person/person.ts'
import { measure } from '../person/measure.ts'
import { neckRing } from '../person/neck.ts'
import { buildHead, headLandmarks, type Head } from './head.ts'
import { EYE_RADIUS, Region } from './cage.ts'
import type { V3 } from './math.ts'

type Marks = Record<string, V3>
const d = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const width = (name: string) => (m: Marks) => 2 * Math.abs(m[name][0])
const between = (a: string, b: string) => (m: Marks) => d(m[a], m[b])

// Ribeirao Preto, adults of 18 to 30, 30 men and 30 women, millimetres: [male mean, SD, female mean, SD].
// scielo.br/j/rounesp/a/yjRhH3XwLjpZsvBh6v7Fgbp
const brazil: Record<string, [(m: Marks) => number, number, number, number, number]> = {
  'face width Zy-Zy': [width('zy'), 144.47, 8.16, 137.03, 6.38],
  'jaw width Go-Go': [width('go'), 120.06, 8.2, 114.85, 7.38],
  'forehead width Ft-Ft': [width('ft'), 119.12, 5.1, 113.25, 5.58],
  'inner eye corners En-En': [width('en'), 32.85, 2.91, 32.26, 1.84],
  'outer eye corners Ex-Ex': [width('ex'), 88.85, 3.72, 85.98, 3.46],
  'mouth width Ch-Ch': [width('ch'), 51.76, 3.31, 49.1, 2.73],
  'nose width Al-Al': [width('al'), 37.0, 3.42, 32.68, 2.44],
  'philtrum width Cph-Cph': [width('cph'), 13.07, 1.75, 11.21, 1.52],
  'nose height N-Sn': [between('n', 'sn'), 52.65, 3.17, 51.21, 3.45],
  'nose length N-Prn': [between('n', 'prn'), 46.69, 3.86, 44.75, 3.2],
  'nose protrusion Prn-Sn': [between('prn', 'sn'), 19.62, 2.24, 18.86, 2.65],
  'lower face Sn-Gn': [between('sn', 'gn'), 67.69, 5.03, 60.64, 4.71],
  'upper lip Sn-Sto': [between('sn', 'sto'), 23.82, 2.14, 21.67, 1.97],
  'upper vermilion Ls-Sto': [between('ls', 'sto'), 8.77, 1.8, 8.3, 1.48],
  'lower vermilion Sto-Li': [between('stoLow', 'li'), 10.73, 3.09, 10.47, 1.66],
  'chin and mouth Sto-Gn': [between('stoLow', 'gn'), 44.1, 3.96, 39.29, 4.43],
  'depth N-T': [between('n', 't'), 122.31, 5.22, 113.52, 3.89],
  'depth Sn-T': [between('sn', 't'), 129.73, 4.77, 118.39, 4.41],
  'depth Pg-T': [between('pg', 't'), 146.64, 6.16, 132.44, 6.23],
}

const PEOPLE = 1000

describe.each([['men', 1], ['women', 0]] as const)('%s of 18 to 30 against the Brazilian table', (_, sex) => {
  let sample: Marks[]
  beforeAll(() => {
    sample = Array.from({ length: PEOPLE }, (_, i) => {
      const marks = headLandmarks(createPerson(i + 1, { sex, age: 24 }))
      return Object.fromEntries(Object.entries(marks).map(([k, p]) => [k, p.map((c) => c * 1000) as V3]))
    })
  }, 40000)

  it.each(Object.keys(brazil))('%s', (name) => {
    const [value, maleMean, maleSd, femaleMean, femaleSd] = brazil[name]
    const [mean, sd] = sex ? [maleMean, maleSd] : [femaleMean, femaleSd]
    // The depth and width of the tragion move with head breadth, which the body owns.
    const values = sample.map(value)
    const got = values.reduce((a, b) => a + b) / PEOPLE
    const spread = Math.sqrt(values.reduce((a, b) => a + (b - got) ** 2, 0) / (PEOPLE - 1))
    expect(Math.abs(got - mean), `mean ${got.toFixed(1)}, table ${mean}`).toBeLessThan(0.5 * sd)
    expect(spread, `spread ${spread.toFixed(2)}, table ${sd}`).toBeGreaterThan(0.7 * sd)
    expect(spread, `spread ${spread.toFixed(2)}, table ${sd}`).toBeLessThan(1.5 * sd)
    // no face beyond the plausible range
    expect(Math.max(...values.map((v) => Math.abs(v - mean))) / sd).toBeLessThan(4.5)
  })
})

const extremes: [string, PersonPatch][] = [
  ['typical man', { sex: 1, age: 28 }],
  ['typical woman', { sex: 0, age: 28 }],
  ['halfway', { sex: 0.5, age: 40 }],
  ['oldest, leanest', { sex: 1, age: 90, fat: 0.04 }],
  ['heaviest woman', { sex: 0, age: 55, fat: 0.5 }],
  ['shortest', { sex: 0, age: 30, height: limits(30, 0).height[0] }],
  ['tallest', { sex: 1, age: 30, height: limits(30, 1).height[1], muscle: 27 }],
  ['every control down', { face: { width: -2.5, jaw: -2.5, noseWidth: -2.5, eyes: -2.5, mouth: -2.5, cheeks: -2.5, forehead: -2.5, noseProfile: -2.5 } }],
  ['every control up', { face: { width: 2.5, jaw: 2.5, noseWidth: 2.5, eyes: 2.5, mouth: 2.5, cheeks: 2.5, forehead: 2.5, noseProfile: 2.5 } }],
]

describe.each(extremes)('mesh of the %s', (_, patch) => {
  const person = createPerson(11, patch)
  let head: Head
  beforeAll(() => {
    head = buildHead(person)
  })

  it('gives the same bytes for the same record', () => {
    const again = buildHead(createPerson(11, patch))
    expect(Buffer.from(again.positions.buffer).equals(Buffer.from(head.positions.buffer))).toBe(true)
  })

  it('starts exactly on the neck ring of the body', () => {
    const ring = neckRing(measure(person)).positions
    head.seam!.forEach((v, i) => {
      for (let k = 0; k < 3; k++) expect(head.positions[v * 3 + k]).toBe(ring[i * 3 + k])
    })
  })

  it('is as tall as the record says, within 2 mm', () => {
    let top = 0
    for (let i = 1; i < head.positions.length; i += 3) top = Math.max(top, head.positions[i])
    expect(Math.abs(top - person.height)).toBeLessThan(0.002)
  })

  it('is one surface, open only at the neck and the two eyes', () => {
    const edges = new Map<string, number>()
    for (let t = 0; t < head.indices.length; t += 3) {
      const [a, b, c] = [head.indices[t], head.indices[t + 1], head.indices[t + 2]]
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        expect(edges.has(`${u} ${v}`), 'two triangles wound the same way on one edge').toBe(false)
        edges.set(`${u} ${v}`, t)
      }
      const p = (i: number) => head.positions.subarray(i * 3, i * 3 + 3)
      const [pa, pb, pc] = [p(a), p(b), p(c)]
      const u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], v = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]]
      const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2
      expect(area).toBeGreaterThan(1e-12)
    }
    let open = 0
    for (const key of edges.keys()) if (!edges.has(key.split(' ').reverse().join(' '))) open++
    // 48 around the ring, 48 around each eye
    expect(open).toBe(48 * 3)
  })

  it('has finite positions and weights that add to one', () => {
    expect(head.positions.every(Number.isFinite)).toBe(true)
    for (let i = 0; i < head.skinWeight.length; i += 4) {
      const [a, b, c, e] = head.skinWeight.subarray(i, i + 4)
      expect(a + b + c + e).toBeCloseTo(1, 5)
      expect(Math.min(a, b, c, e)).toBeGreaterThanOrEqual(0)
    }
  })

  it('rests the lids on the eyeballs without crossing them', () => {
    for (const eye of head.eyes) {
      let nearest = Infinity
      for (let i = 0; i < head.zone.length; i++) {
        const gap = d(Array.from(head.positions.subarray(i * 3, i * 3 + 3)) as V3, eye) * 1000 - EYE_RADIUS
        if (head.zone[i] !== Region.mouth) nearest = Math.min(nearest, gap)
      }
      expect(nearest).toBeGreaterThan(0)
      expect(nearest).toBeLessThan(0.6)
    }
  })
})
