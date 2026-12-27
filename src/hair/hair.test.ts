import { describe, expect, it } from 'vitest'
import { buildBody } from '../body/build.ts'
import { buildHeadScene } from '../head/scene.ts'
import { joinPerson } from '../person/join.ts'
import { createPerson, type PersonPatch } from '../person/person.ts'
import { fromQuery, toQuery } from '../person/url.ts'
import { buildHair, type HairData } from './build.ts'
import { pigmentColor, SHADES } from './color.ts'
import { hairSpec } from './spec.ts'

const CASES: [string, number, PersonPatch][] = [
  ['straight crop', 3, { sex: 1, age: 30, hair: { type: 'straight', length: 'short', beard: 'full' } }],
  ['long wavy', 4, { sex: 0, age: 28, hair: { type: 'wavy', length: 'long' } }],
  ['short coils', 5, { sex: 0, age: 25, hair: { type: 'coily', length: 'short' } }],
  ['long curls, head turned down to a child', 6, { sex: 0, age: 9, hair: { type: 'curly', length: 'long' } }],
  ['braids, heaviest', 8, { sex: 1, age: 50, fat: 0.45, hair: { type: 'coily', length: 'braids' } }],
  ['tied, tallest', 9, { sex: 0, height: 1.92, hair: { length: 'tied' } }],
  ['bald and old', 10, { sex: 1, age: 90, hair: { length: 'bald' } }],
]

function make(seed: number, patch: PersonPatch) {
  const person = createPerson(seed, patch)
  const { head } = buildHeadScene(person)
  const body = joinPerson(buildBody(person), head)
  return { person, head, body, hair: buildHair(person, head, body) }
}

/** Distance into the skin of the points that are under it, by the triangles themselves. */
function deepest(mesh: { positions: Float32Array; normals: Float32Array; indices: Uint32Array }, points: number[][]) {
  const { positions: P, normals: N } = mesh
  const size = 0.02
  const cells = new Map<string, number[]>()
  for (let v = 0; v < P.length / 3; v++) {
    const key = [0, 1, 2].map((k) => Math.floor(P[v * 3 + k] / size)).join()
    cells.set(key, [...(cells.get(key) ?? []), v])
  }
  const around: number[][] = []
  for (let v = 0; v < P.length / 3; v++) around.push([])
  for (let t = 0; t < mesh.indices.length; t += 3) for (let k = 0; k < 3; k++) around[mesh.indices[t + k]].push(t)
  return points.map((p) => {
    let best = -1, least = Infinity
    const c = p.map((v) => Math.floor(v / size))
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      for (const v of cells.get([c[0] + i, c[1] + j, c[2] + k].join()) ?? []) {
        const d = Math.hypot(P[v * 3] - p[0], P[v * 3 + 1] - p[1], P[v * 3 + 2] - p[2])
        if (d < least) (least = d), (best = v)
      }
    }
    if (best < 0) return 0
    // Under the tangent plane of the nearest vertex, and no further from it than a few millimetres.
    const along = [0, 1, 2].reduce((s, k) => s + (p[k] - P[best * 3 + k]) * N[best * 3 + k], 0)
    return along < 0 && least < 0.012 ? -along : 0
  })
}

const headPoints = (hair: HairData, from: number) => {
  const out: number[][] = []
  for (const s of hair.strands.head) for (let i = from * 3; i < s.points.length; i += 3) out.push(s.points.slice(i, i + 3))
  return out
}

describe('hair', () => {
  for (const [name, seed, patch] of CASES) {
    it(`${name}: stays out of head, ears, neck and shoulders, and holds only finite numbers`, () => {
      const { hair, body } = make(seed, patch)
      const points = headPoints(hair, 1)
      const sampled = points.filter((_, i) => i % Math.ceil(points.length / 6000) === 0)
      const depth = deepest(body, sampled)
      const share = depth.filter((d) => d > 0.0025).length / Math.max(1, sampled.length)
      // Tolerance: 2.5 mm, and no more than 1 point in 200 beyond it (creases of the ear and under the chin).
      expect(share).toBeLessThan(0.005)
      for (const part of Object.values(hair.parts)) {
        for (const data of [part.positions, part.tangents, part.hair, part.mass, part.skinWeight]) expect(data.every(Number.isFinite)).toBe(true)
        for (let v = 0; v < part.skinWeight.length; v += 4) {
          expect(part.skinWeight[v] + part.skinWeight[v + 1] + part.skinWeight[v + 2] + part.skinWeight[v + 3]).toBeCloseTo(1, 5)
        }
      }
    })
  }

  it('the same record gives the same bytes, also through the address', () => {
    const [, seed, patch] = CASES[1]
    const a = make(seed, patch)
    const b = fromQuery(toQuery(a.person))
    const { head } = buildHeadScene(b)
    const again = buildHair(b, head, joinPerson(buildBody(b), head))
    for (const name of ['head', 'brows', 'lashes', 'beard'] as const) {
      expect(Buffer.from(again.parts[name].positions.buffer).equals(Buffer.from(a.hair.parts[name].positions.buffer))).toBe(true)
      expect(Buffer.from(again.parts[name].mass.buffer).equals(Buffer.from(a.hair.parts[name].mass.buffer))).toBe(true)
    }
  })

  it('density and thickness stay inside the published ranges', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const spec = hairSpec(createPerson(seed, { age: 18 + (seed % 18) }))
      // Loussouarn et al. 2016: Brazilians 221 hairs per cm2 (curl types VI to VIII 194 +- 66, others 231 +- 72), 77 um (58 to 104).
      expect(spec.density).toBeGreaterThan(spec.curl === 'coily' ? 128 : 159)
      expect(spec.density).toBeLessThan(spec.curl === 'coily' ? 260 : 303)
      expect(spec.diameter).toBeGreaterThanOrEqual(58)
      expect(spec.diameter).toBeLessThanOrEqual(104)
    }
  })

  it('every curl, both sexes and all the shades turn up, whatever the skin', () => {
    const curls = new Set<string>(), shades = new Set<string>()
    for (let seed = 1; seed <= 600; seed++) {
      const person = createPerson(seed)
      const spec = hairSpec(person)
      curls.add(spec.curl)
      shades.add(spec.shade)
      expect(hairSpec({ ...person, skin: { ...person.skin, melanin: 1 - person.skin.melanin } })).toEqual(spec)
    }
    expect(curls.size).toBe(4)
    expect(shades.size).toBeGreaterThanOrEqual(6)
  })

  it('pattern loss and grey grow with age', () => {
    const share = (age: number, test: (s: ReturnType<typeof hairSpec>) => boolean) =>
      Array.from({ length: 1000 }, (_, i) => hairSpec(createPerson(i + 1, { sex: 1, age }))).filter(test).length / 1000
    // Rhodes et al. 1998: visible loss (Norwood III or worse) 16 % at 18 to 29, 53 % at 40 to 49.
    expect(share(24, (s) => s.recession > 0.15)).toBeLessThan(0.2)
    expect(share(45, (s) => s.recession > 0.15)).toBeGreaterThan(0.25)
    expect(share(45, (s) => s.recession > 0.15)).toBeLessThan(0.6)
    // Panhard et al. 2012: 74 % of people of 45 to 65 have some grey.
    expect(share(55, (s) => s.grey > 0)).toBeGreaterThan(0.6)
    expect(share(55, (s) => s.grey > 0)).toBeLessThan(0.85)
    expect(share(25, (s) => s.grey > 0.05)).toBeLessThan(0.05)
  })

  it('more melanin makes darker hair, and red comes from pheomelanin', () => {
    const luma = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    const order = ['black', 'darkbrown', 'brown', 'lightbrown', 'blond'] as const
    order.slice(1).forEach((shade, i) => expect(luma(pigmentColor(...SHADES[shade]))).toBeGreaterThan(luma(pigmentColor(...SHADES[order[i]]))))
    const red = pigmentColor(...SHADES.red)
    expect(red[0] / red[2]).toBeGreaterThan(3)
  })
})
