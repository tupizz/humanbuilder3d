/** Measure both sides of the two openings on each foot independently. */
import { patterns } from '../../src/clothes/middle.ts'
import { dressLayers } from '../../src/clothes/layers.ts'
import { layerLevels, loadClothLevels } from '../../src/clothes/levels.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { base, cut, data, plan } from '../levels/people.ts'
import { bodies } from './cases.ts'
import { deviation, rim } from './edges.ts'

await loadClothLevels()
const design = patterns(data, cut)
let worst = 0
for (const id of process.argv[2]?.split(',').map(Number) ?? bodies.map((_, i) => i)) {
  const { body: joined, measures } = shapeWhole(data, base, plan, bodies[id])
  for (const short of [false, true]) for (const shoe of ['plain', 'trainer', 'boot'] as const) for (const sock of ['low', 'high'] as const) {
    const { layers } = design({ long: false, short, sock, shoe })
    const worn = dressLayers(layers!, { joined, rest: measures.rest as Vec3[], notch: measures.heights.suprasternale })
    for (const g of worn) {
      const list = layerLevels(g)[0]
      const mm = rim(g, layers?.sock, shoe === 'boot').map((loop) => deviation(g.positions, [loop], list))
      worst = Math.max(worst, ...mm)
      console.log(id, +short, shoe, sock, g.slot, ...mm.map((n) => n.toFixed(3)))
    }
  }
}
if (worst > 0.75) process.exitCode = 1
