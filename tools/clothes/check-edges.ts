import { shapeWhole } from '../../src/person/whole.ts'
import { closeShirt, layerLevels, loadClothLevels } from '../../src/clothes/levels.ts'
import { patterns } from '../../src/clothes/middle.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { base, cut, data, plan } from '../levels/people.ts'
import { bodies } from './cases.ts'
import { deviation, rim } from './edges.ts'

await loadClothLevels()
const design = patterns(data, cut)
for (const id of [12, 15, 0, 3]) {
  const { body, measures } = shapeWhole(data, base, plan, bodies[id])
  const pattern = design({ long: true, short: true, sock: 'high', shoe: 'trainer' })
  const worn = outfit(pattern, body, measures), { shirt, trousers } = worn
  const { edge } = pattern.shirt
  const errors = {
    neckline: deviation(shirt.positions, [edge.neck], closeShirt(worn)),
    fold: deviation(shirt.positions, [edge.seam], closeShirt(worn)),
    wrist: deviation(shirt.positions, edge.sleeves, closeShirt(worn)),
    shirt: deviation(shirt.positions, [edge.hem], closeShirt(worn)),
    shorts: deviation(trousers.positions, pattern.trousers.legs, worn.worn),
    ...Object.fromEntries(worn.layers.map((l) => [l.slot, deviation(l.positions, rim(l, pattern.layers?.sock, false), layerLevels(l)[0])])),
  }
  console.log(id, Object.fromEntries(Object.entries(errors).map(([k, mm]) => [k, +mm.toFixed(3)])))
}
