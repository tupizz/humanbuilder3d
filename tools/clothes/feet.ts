/** Each level must contain two independent socks and shoes for every body. */
import { strict as assert } from 'node:assert'
import { patterns } from '../../src/clothes/middle.ts'
import { dressLayers } from '../../src/clothes/layers.ts'
import { layerLevels, loadClothLevels } from '../../src/clothes/levels.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { base, cut, data, plan } from '../levels/people.ts'
import { bodies } from './cases.ts'

await loadClothLevels()
const design = patterns(data, cut)
for (const [id, person] of bodies.entries()) {
  const { body: joined, measures } = shapeWhole(data, base, plan, person)
  for (const short of [false, true]) for (const shoe of ['plain', 'trainer', 'boot'] as const) for (const sock of ['low', 'high'] as const) {
    const { layers } = design({ long: false, short, sock, shoe })
    const worn = dressLayers(layers!, { joined, rest: measures.rest as Vec3[], notch: measures.heights.suprasternale })
    for (const g of worn) {
      assert(g.positions.every(Number.isFinite))
      const left = (v: number) => g.skinIndex[4 * v]
      for (const [level, list] of layerLevels(g).entries()) {
        const pairs = new Set(list.map(left))
        assert(pairs.size >= 2)
        for (let i = 0; i < list.length; i++) {
          const a = list[i] * 3, b = list[i % 3 === 2 ? i - 2 : i + 1] * 3
          assert(Math.abs(g.positions[a] - g.positions[b]) < 0.155, [id, short, shoe, sock, level, i].join(' '))
        }
      }
    }
  }
  console.log(id, 'ok')
}
