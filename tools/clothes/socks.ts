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
import { filled, opening, pinch, type Opening } from './opening.ts'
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
    positions, rest, displayed: pos,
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

interface Reading { id: number; name: string; frame: number; level: number; pair: string; indent: number; bend: number; fill?: number; fit?: Opening; pieces: Record<string, Exposure> }
const pairs: Style[] = [true, false].flatMap(short => ([undefined, 'low', 'high'] as const).flatMap(sock =>
  (['plain', 'trainer', 'boot'] as const).map(shoe => ({ short, long: false, shoe, sock }))))

// The full comparison has 18 outfits and over a hundred poses per wearer.
// The regression needs just the combinations that expose distinct failures.
const cases: Record<number, Record<string, string[]>> = {
  0: {
    'shorts/none/plain': ['stop180', 'walk150', 'down174'],
    'shorts/none/boot': ['stop180'],
    'shorts/low/plain': ['walk126'],
    'shorts/high/trainer': ['walk126', 'full120'],
    'pants/none/trainer': ['walk126'],
  },
  1: { 'shorts/high/boot': ['walk126', 'full120'], 'shorts/none/boot': ['run162'] },
  4: { 'shorts/none/plain': ['up180'], 'shorts/none/trainer': ['up180'] },
  9: { 'shorts/none/trainer': ['up126', 'up144', 'run138', 'run180', 'full120'], 'shorts/high/trainer': ['walk126', 'full120'], 'pants/none/boot': ['run114'] },
}

export function inspectLegs(id: number, quick = false, styles = pairs.map((_, i) => i)) {
  const person = wearers[id], { body, measures, scale } = shapeWhole(data, base, plan, person)
  const selected = quick ? cases[id] : undefined
  const film = sockPoses(person, measures, selected && new Set(Object.values(selected).flat())), readings: Reading[] = []
  const legs = BONES.map(b => /^(thigh|calf|foot|ball)/.test(b))
  const shin = (v: number) => v < data.count && legs[body.skinIndex[v * 4]]
  for (const index of styles) {
    const style = pairs[index], { short, sock, shoe } = style
    const pair = [short ? 'shorts' : 'pants', sock ?? 'none', shoe].join('/')
    if (selected && !selected[pair]) continue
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
        const opening = panels.low ? 'low' : !sock && shoe !== 'plain' ? shoe : undefined
        const bend = opening ? pinch(leg, parts[0].displayed, panels[opening], opening) : 0
        const fill = !level && !sock && shoe === 'plain' ? filled(leg, parts[0].displayed) : undefined
        return { all, level, leg, panels, bend, fill }
      })
      clothes.show(0)
      for (const { name, frame, pose } of film) {
        if (selected && !selected[pair].includes(name + frame)) continue
        clothes.pose(pose, 0)
        const matrices = skinMatrices(worn.rest, forward(worn.rest, pose))
        for (const part of parts) part.move(matrices)
        for (const { all, level, leg, panels, bend, fill } of views) {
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
          const fit = !sock ? opening(leg, panels[shoe], shoe, matrices) : undefined
          readings.push({ id, name, frame, level, pair, indent, bend, fill, fit, pieces })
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
