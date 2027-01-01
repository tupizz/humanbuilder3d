/** node tools/clothes/socks.ts <wearer index> <output folder>
 * Use the same meshes, live offsets, packed weights, masks and draw ranges as the studio.
 * The top has no effect on the sock cut. Check both leg lengths and all nine pairs. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { SkinnedMesh } from 'three/webgpu'
import { forward, skin, skinMatrices } from '../../src/body/pose.ts'
import { BONES, bone } from '../../src/body/skeleton.ts'
import { LAST_SHAPE, SHOE_VERTICES } from '../../src/body/shoe.ts'
import { upperRows } from '../../src/clothes/footwear.ts'
import { loadClothLevels } from '../../src/clothes/levels.ts'
import { patterns } from '../../src/clothes/middle.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import type { Style } from '../../src/clothes/style.ts'
import { readLevels } from '../../src/levels/file.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { skinMesh } from '../../src/render/bodyMesh.ts'
import { clothe } from '../../src/render/cloth.ts'
import { base, cut, data, folds, mark, plan } from '../levels/people.ts'
import { exposure, type Exposure } from './exposure.ts'
import { ruler, type Surface } from './ruler.ts'
import { sockPoses, wearers } from './sock-poses.ts'

await loadClothLevels()
const { levels } = await readLevels(readFileSync(new URL('../../src/levels/data/levels-1.bin', import.meta.url)))
const design = patterns(data, cut)

function drawn({ geometry: g }: SkinnedMesh, rest: Float32Array) {
  const pos = g.getAttribute('position').array as Float32Array, live = g.getAttribute('liveOffset')
  const ids = Uint16Array.from(g.getAttribute('skinIndex').array)
  const weights = Float32Array.from(g.getAttribute('skinWeight').array, w => w / 32767)
  const positions = new Float32Array(pos.length), local = pos.slice()
  return {
    positions, rest,
    move(matrices: Float64Array) {
      if (live) for (let i = 0; i < pos.length; i++) local[i] = pos[i] + live.array[(i - i % 3) * 2 + i % 3]
      skin(live ? local : pos, ids, weights, matrices, positions)
    },
    list() {
      const index = g.getIndex()!.array as Uint32Array
      if (g.groups.length) return index.slice(g.groups[0].start, g.groups.at(-1)!.start + g.groups.at(-1)!.count)
      return index.slice(g.drawRange.start, g.drawRange.start + g.drawRange.count)
    },
  }
}

function faces(indices: Uint32Array, keep: (v: number) => boolean) {
  const list: number[] = []
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2]
    if (keep(a) && keep(b) && keep(c)) list.push(a, b, c)
  }
  return Uint32Array.from(list)
}

interface Reading { id: number; name: string; frame: number; level: number; pair: string; indent: number; pieces: Record<string, Exposure> }
const pairs: Style[] = [true, false].flatMap(short => ([undefined, 'low', 'high'] as const).flatMap(sock =>
  (['plain', 'trainer', 'boot'] as const).map(shoe => ({ short, long: false, shoe, sock }))))

// Exercise every piece on each body. Alternate bare and socked boots,
// and include the bare trainer on the heavy ankle, where the heel showed.
function regressionPairs(id: number) {
  return pairs.flatMap(({ short, sock, shoe }, i) => {
    if (!short) return []
    if (shoe === 'plain') return sock === 'low' ? [i] : []
    if (shoe === 'boot') return sock === (id === 1 ? 'high' : undefined) ? [i] : []
    return sock === 'high' || (id === 9 && !sock) ? [i] : []
  })
}

export function inspectLegs(id: number, quick = false, styles = quick ? regressionPairs(id) : pairs.map((_, i) => i)) {
  const person = wearers[id], { body, measures, scale } = shapeWhole(data, base, plan, person)
  const film = sockPoses(person, measures, quick), readings: Reading[] = []
  const legs = BONES.map(b => /^(thigh|calf|foot|ball)/.test(b))
  const shin = (v: number) => v < data.count && legs[body.skinIndex[v * 4]]
  for (const index of styles) {
    const style = pairs[index], { short, sock, shoe } = style
    const pair = [short ? 'shorts' : 'pants', sock ?? 'none', shoe].join('/')
    const pattern = design(style), worn = outfit(pattern, body, measures)
    const man = skinMesh(body, mark, measures, folds, scale, {}, levels.map(l => l.body), [], worn.hidden)
    const clothes = clothe(man, worn, body, measures, undefined, undefined, levels)
    try {
      const meshes = clothes.object.children.filter(o => (o as SkinnedMesh).isSkinnedMesh) as SkinnedMesh[]
      const parts = [body, worn.shirt, worn.trousers, ...worn.layers].map((g, i) => drawn(meshes[i], g.positions))
      const views = ([0, 1, 2] as const).map(level => {
        clothes.show(level)
        const all: Surface[] = parts.map(part => ({ ...part, indices: part.list() }))
        const [bare, , bottom] = all
        const leg = { ...bare, indices: faces(bare.indices, shin) }
        const panels: Record<string, Surface> = {}
        if (short) panels.shorts = { ...bottom, indices: faces(bottom.indices, v => v < worn.trousers.outer) }
        if (shoe === 'plain') {
          const { ring, collar } = LAST_SHAPE
          panels.plain = { ...bare, indices: faces(bare.indices, v => v >= data.count && (v - data.count) % SHOE_VERTICES < (collar + 1) * ring) }
        }
        for (const [j, l] of worn.layers.entries()) {
          const part = all[3 + j]
          // The rolled edge and lining can hide a breakthrough but do
          // not define one. The last two rows turn into the opening.
          if (l.slot === 'shoes') {
            const rows = upperRows(shoe === 'boot')
            panels[shoe] = { ...part, indices: faces(part.indices, v => {
              const local = v % (l.positions.length / 6)
              return local < rows * LAST_SHAPE.ring && local % rows < rows - 2
            }) }
          } else panels[sock!] = { ...part, indices: faces(part.indices, v => v < pattern.layers!.sock!.anchors.length) }
        }
        return { all, level, leg, panels }
      })
      clothes.show(0)
      for (const { name, frame, pose } of film) {
        clothes.pose(pose, 0)
        const matrices = skinMatrices(worn.rest, forward(worn.rest, pose))
        for (const part of parts) part.move(matrices)
        for (const { all, level, leg, panels } of views) {
          const pieces: Record<string, Exposure> = {}
          for (const [key, panel] of Object.entries(panels)) {
            if (!panel.indices.length) throw new Error('Missing ' + key)
            const knee = worn.rest[bone('calf_l')][1]
            const region = faces(leg.indices, v => key === 'shorts' ? leg.rest[3 * v + 1] > knee - 0.14 : leg.rest[3 * v + 1] < knee + 0.13)
            pieces[key] = exposure({ ...leg, indices: region }, panel, all)
          }
          // The front can look sharply folded even when no skin shows.
          // Compare the actual ribbing with the same posed knit before reduction.
          let indent = 0
          if (short && panels.high) {
            const l = worn.layers[0], cuff = { ...panels.high, paired: true }
            const front = (v: number) => l.trim[3 * v + 1] > 0.012 && l.trim[3 * v + 2] < 0.04
            indent = Math.max(0, ruler(cuff)({ ...cuff, indices: l.lists[1] }, front).mm)
          }
          readings.push({ id, name, frame, level, pair, indent, pieces })
        }
      }
    } finally { clothes.dispose() }
  }
  return readings
}

if (import.meta.main) {
  const [who, dir, select] = process.argv.slice(2)
  mkdirSync(dir, { recursive: true })
  const frames = inspectLegs(+who, !!process.env.QUICK, select?.split(',').map(Number))
  writeFileSync(dir + '/sock-' + who + '.json', JSON.stringify(frames))
  console.log(who, frames.length)
}
