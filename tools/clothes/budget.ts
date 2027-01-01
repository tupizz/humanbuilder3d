/** Count what three.js actually draws and allocates, including the old shoe inside the body mesh. */
import { readFileSync, writeFileSync } from 'node:fs'
import type { SkinnedMesh } from 'three/webgpu'
import { MARK } from '../../src/body/skin.ts'
import { SHOE_VERTICES } from '../../src/body/shoe.ts'
import { dressLayers, layerMask } from '../../src/clothes/layers.ts'
import { loadClothLevels } from '../../src/clothes/levels.ts'
import { patterns } from '../../src/clothes/middle.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { HIGH, WIDE } from '../../src/clothes/relief.ts'
import { styleOf } from '../../src/clothes/style.ts'
import { readLevels } from '../../src/levels/file.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { SHOE, skinMesh } from '../../src/render/bodyMesh.ts'
import { clothe } from '../../src/render/cloth.ts'
import { base, cut, data, folds, mark, plan } from '../levels/people.ts'
import { bodies, outfits, sample } from './cases.ts'

await loadClothLevels()
const design = patterns(data, cut), { levels } = await readLevels(readFileSync(new URL('../../src/levels/data/levels-1.bin', import.meta.url)))
const numbers: number[][] = []
for (const id of process.argv[2]?.split(',').map(Number) ?? bodies.map((_, i) => i)) {
  const { body, measures, scale } = shapeWhole(data, base, plan, bodies[id])
  const fitting = { joined: body, rest: measures.rest as Vec3[], notch: measures.heights.suprasternale }
  for (const start of [0, 9, 18, 27]) {
    const worn = outfit(design(styleOf(sample(id, start).clothes)), body, measures)
    for (const j of outfits.slice(start, start + 9).keys()) {
      const style = styleOf(sample(id, start + j).clothes), extras = design(style).layers, mask = extras && layerMask(extras, fitting)
      const layers = extras ? dressLayers(extras, fitting) : []
      const hidden = worn.hidden.map((h, t) => h | plan.hidden[t] | (mask?.[t] ?? 0))
      const bare = skinMesh(body, mark.map((m) => m === MARK.shirt || m === MARK.shorts ? MARK.body : m), measures, folds, scale, {}, levels.map((l) => l.body), [], hidden)
      bare.mesh.geometry.deleteAttribute('uv')
      const dressed = clothe(bare, { ...worn, layers, hidden }, body, measures, undefined, undefined, levels)
      const clothes = (bare.object.children as SkinnedMesh[]).filter((m) => m.geometry?.hasAttribute('rest')).map((m) => m.geometry)
      if (clothes.length !== layers.length + 2) throw new Error('Missing a mesh')
      const bytes = clothes.reduce((sum, g) => sum + g.index!.array.byteLength + Object.values(g.attributes).reduce((n, a) => n + a.array.byteLength, 0), 0)
      // The body always stores the last even when its triangles are hidden. Charge those vertices once.
      const shared = 2 * SHOE_VERTICES * (12 + 12 + 12 + 24)
      let shoeIndices = 0
      const triangles = ([0, 1, 2] as const).map((level) => {
        dressed.show(level)
        const shoe = bare.mesh.geometry.groups.reduce((n, g) => n + ((g.materialIndex ?? 0) >= SHOE ? g.count : 0), 0)
        shoeIndices += shoe * 4
        if (!!shoe !== (style.shoe === 'plain')) throw new Error('Wrong shoe visibility')
        return (shoe + clothes.reduce((n, g) => n + g.drawRange.count, 0)) / 3
      })
      // The display copy for contact under the shorts replaces the skin's existing GPU buffer.
      const contact = bare.mesh.geometry.getAttribute('position').array === body.positions ? 0 : body.positions.byteLength
      numbers.push([id, start + j, ...triangles, bytes, shared + shoeIndices, WIDE * HIGH * 4, bytes + shared + shoeIndices + WIDE * HIGH * 4, contact])
      dressed.dispose()
    }
  }
  console.log(id, 'maxima', ...[2, 3, 4, 8].map((k) => Math.max(...numbers.filter((r) => r[0] === id).map((r) => r[k]))))
}
writeFileSync(process.argv[3] ?? 'out/pr/budget.csv', ['body,outfit,close,normal,far,mesh_bytes,shared_shoe_bytes,fold_map_bytes,total_bytes,cpu_contact_bytes', ...numbers.map((r) => r.join(',')), ''].join('\n'))
if (numbers.some((r) => r[2] > 20000 || r[3] > 6000)) process.exitCode = 1
