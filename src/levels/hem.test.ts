import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { signature } from '../../tools/clothes/sign.ts'
import * as baked from '../clothes/maps.ts'
import { garmentLevels, layerLevels, loadClothLevels, reducedCloth } from '../clothes/levels.ts'
import { patterns } from '../clothes/middle.ts'
import { outfit } from '../clothes/outfit.ts'
import { shapeWhole } from '../person/whole.ts'
import { base, cut, data, plan, sheets } from '../../tools/levels/people.ts'
import { Vector3 } from 'three'
import { vertexNormals } from '../person/part.ts'
import { createPerson } from '../person/person.ts'
import { SWITCH } from '../render/levels.ts'
import { readLevels } from './file.ts'
import { outside } from './thin.ts'

await loadClothLevels()
const { levels } = await readLevels(readFileSync(new URL('data/levels-1.bin', import.meta.url)))
/** The sides that only one triangle has: hems, cuffs and the neckline. */
const rim = (indices: Uint32Array) => {
  const sides = new Set<string>()
  indices.forEach((a, i) => sides.add(`${a},${indices[i % 3 === 2 ? i - 2 : i + 1]}`))
  return [...sides].map((s) => s.split(',').map(Number)).filter(([a, b]) => !sides.has(`${b},${a}`))
}
const away = (P: Float32Array, v: number, [a, b]: number[]) => {
  const at = (w: number, k: number) => P[w * 3 + k], u = [0, 1, 2].map((k) => at(b, k) - at(a, k)), w = [0, 1, 2].map((k) => at(v, k) - at(a, k)), t = Math.min(1, Math.max(0, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2)))
  return Math.hypot(...u.map((c, k) => w[k] - t * c))
}

// each pair of trousers parts its squares along other lines than the pair that the levels were worked out on
describe('somebody in fewer triangles', () => {
  for (const seed of [101, 102, 103, 104]) it(`${seed} has clothes of one layer that face outwards`, () => {
    const { clothes } = sheets(createPerson(seed)), wrong: string[] = []
    for (const [name, g, indices] of [['shirt', clothes.shirt, clothes.shirt.indices], ['trousers', clothes.trousers, clothes.worn]] as const) {
      const P = g.positions, N = vertexNormals(P, indices)
      reducedCloth(g, indices, garmentLevels(clothes, levels)[name], false).forEach((left, i) => {
        const seen = new Set<string>()
        for (let t = 0; t < left.length; t += 3) {
          const own = [...left.subarray(t, t + 3)], key = [...own].sort((a, b) => a - b).join(), [a, b, c] = own.map((v) => new Vector3(...P.subarray(v * 3, v * 3 + 3)))
          if (seen.has(key)) wrong.push(`${name} ${i + 1}: ${key} twice`)
          seen.add(key)
          const out = own.reduce((sum, v) => sum.add(new Vector3(...N.subarray(v * 3, v * 3 + 3))), new Vector3())
          if (b.sub(a).cross(c.sub(a)).dot(out) < -1e-12) wrong.push(`${name} ${i + 1}: ${key} faces inwards`)
        }
      })
    }
    expect(wrong).toEqual([])
  })
})

const design = patterns(data, cut)
for (const seed of [7, 101]) for (const long of [false, true]) describe(`hems on ${seed}, ${long ? 'long sleeves and shorts' : 'plain cut'}`, () => {
  const person = createPerson(seed), shape = shapeWhole(data, base, plan, person)
  const clothes = outfit(design({ long, short: long, shoe: 'plain', sock: undefined }), shape.body, shape.measures)
  const maps = garmentLevels(clothes, levels)
  // a pixel where each version comes in
  for (const [i, limit] of SWITCH.map((s) => person.height / s.under).entries()) for (const name of ['shirt', 'trousers'] as const) it(`${name}, version ${i + 1}: the edge stays where it was`, () => {
    // the whole garment: the trousers end anywhere under the shirt, where nobody sees it
    const g = clothes[name], collar = long && name === 'shirt', drawn = outside(g, g.indices, collar ? 1 : i + 1)
    const P = g.positions, left = rim(reducedCloth(g, g.indices, maps[name], collar)[i])
    const worst = Math.max(...[...new Set(rim(drawn).flat())].map((v) => Math.min(...left.map((side) => away(P, v, side)))))
    expect(worst).toBeLessThan(limit)
  })
})

const hose = [
  ['ankles', false, 'plain', 'low'], ['calves', true, 'plain', 'high'],
  ['covered', false, 'plain', 'high'], ['above', true, 'boot', 'high'],
] as const
it('the extra collapse maps belong to these six ordered patterns', () => {
  const cut = design({ long: true, short: true, shoe: 'plain', sock: undefined })
  const signs = Object.fromEntries(hose.map(([name, short, shoe, sock]) =>
    [name, signature(design({ long: false, short, shoe, sock }).layers!.sock!)]))
  expect(baked.signatures).toEqual({ ...signs, long: signature(cut.shirt.pattern), short: signature(cut.trousers.pattern) })
})

for (const seed of [7, 101]) describe('sock openings on ' + seed, () => {
  const person = createPerson(seed), { body, measures } = shapeWhole(data, base, plan, person)
  for (const [name, short, shoe, sock] of hose) it(name + ' stays within a pixel on both lighter meshes', () => {
    const layer = outfit(design({ long: false, short, shoe, sock }), body, measures).layers[0]
    expect(layer.reduction).toBe(name)
    const drawn = layerLevels(layer)
    for (const [i, { under }] of SWITCH.entries()) {
      const left = rim(drawn[i + 1])
      const edge = new Set(rim(layer.lists[i + 1]).flat())
      expect(edge.size).toBeGreaterThan(0)
      const worst = Math.max(...[...edge].map(v => Math.min(...left.map(side => away(layer.positions, v, side)))))
      expect(worst, 'level ' + (i + 1)).toBeLessThan(person.height / under)
    }
  })
})
