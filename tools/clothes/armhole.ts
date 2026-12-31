/** Measure the seam as drawn, including the close level's collapsed triangles
 * and the GPU's quantized weights. Both loops must be closed, with no islands. */
import { readFileSync } from 'node:fs'
import type { SkinnedMesh } from 'three/webgpu'
import { forward, skin, skinMatrices } from '../../src/body/pose.ts'
import { grounded, POSES } from '../../src/body/poses.ts'
import { MARK } from '../../src/body/skin.ts'
import { loadClothLevels } from '../../src/clothes/levels.ts'
import { patterns } from '../../src/clothes/middle.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { styleOf } from '../../src/clothes/style.ts'
import { readLevels } from '../../src/levels/file.ts'
import type { Measures } from '../../src/person/targets.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { skinMesh } from '../../src/render/bodyMesh.ts'
import { clothe, printCloth } from '../../src/render/cloth.ts'
import { base, cut, data, folds, mark, plan } from '../levels/people.ts'
import { bodies, sample } from './cases.ts'
import { deviation } from './edges.ts'

export const heights = [7, 45, 90, 165]
export function lift(measures: Measures, degrees: number) {
  const arm = { abd: Math.PI * degrees / 180, rot: -Math.PI * (degrees - 7) / (4 * 158), elbow: 0.15 }
  return grounded(measures, { l: { arm }, r: { arm } })
}

// The panel changes at the half contour of the interpolated grain.z.
// Join edge crossings by their endpoints in the actual index buffer.
export function seams(points: Float32Array, grain: Float32Array, indices: ArrayLike<number>) {
  const n = points.length / 3, edges = new Map<number, number>(), p: number[] = [], links: number[][] = []
  for (let i = 0; i < indices.length; i += 3) {
    let start = -1
    for (let j = 0; j < 3; j++) {
      const a = indices[i + j], b = indices[i + (j + 1) % 3]
      const x = grain[a * 4 + 2] - 0.5, y = grain[b * 4 + 2] - 0.5
      if ((x < 0) === (y < 0)) continue
      const key = Math.min(a, b) * n + Math.max(a, b)
      let v = edges.get(key)
      if (v === undefined) {
        v = links.length
        links.push([])
        edges.set(key, v)
        for (let k = 0; k < 3; k++) p.push(points[3 * a + k] + x / (x - y) * (points[3 * b + k] - points[3 * a + k]))
      }
      if (start < 0) start = v
      else { links[start].push(v); links[v].push(start) }
    }
  }
  const seen = new Set<number>(), rings: number[][] = []
  for (let i = 0; i < links.length; i++) {
    if (seen.has(i)) continue
    const loop: number[] = []
    let v = i
    do {
      if (seen.has(v) || links[v].length !== 2) throw new Error('Open or branching seam')
      seen.add(v)
      const [a, b] = links[v], next = a === loop.at(-1) ? b : a
      loop.push(v)
      v = next
    } while (v !== i)
    rings.push(loop)
  }
  if (rings.length !== 2 || rings.some((r) => r.length < 12)) throw new Error('Expected one seam around each sleeve')
  rings.sort((a, b) => p[3 * a[0]] - p[3 * b[0]])
  return { p: Float32Array.from(p), rings }
}

const design = patterns(data, cut)
export async function armholes(id: number, angles = heights, poseAt = lift) {
  await loadClothLevels()
  const { levels } = await readLevels(readFileSync(new URL('../../src/levels/data/levels-1.bin', import.meta.url)))
  const { body, measures, scale } = shapeWhole(data, base, plan, bodies[id])
  const worn = outfit(design(styleOf(sample(id, 18).clothes)), body, measures)
  const hidden = worn.hidden.map((h, t) => h | plan.hidden[t])
  const bare = skinMesh(body, mark.map((m) => m === MARK.shirt || m === MARK.shorts ? MARK.body : m), measures, folds, scale, {}, levels.map((l) => l.body), [], hidden)
  const dressed = clothe(bare, { ...worn, layers: [], hidden }, body, measures, undefined, undefined, levels)
  try {
    dressed.show(0)
    const shirt = (bare.object.children as SkinnedMesh[]).find((m) => m.geometry?.getAttribute('grain')?.count === worn.shirt.positions.length / 3)!
    printCloth(shirt.material as Parameters<typeof printCloth>[0], 0x136766, 'stripes')
    const g = shirt.geometry, attributes = Object.values(g.attributes)
    const buffers = new Set(attributes.map((a) => 'data' in a ? a.data : a)).size
    const grain = g.getAttribute('grain').array as Float32Array
    const weights = Float32Array.from(g.getAttribute('skinWeight').array, (w) => w / 32767)
    const bones = Uint16Array.from(g.getAttribute('skinIndex').array)
    return angles.map((degrees) => {
      const pose = poseAt(measures, degrees)
      dressed.pose(pose, 0)
      const J = forward(worn.rest, pose), matrices = skinMatrices(worn.rest, J)
      const points = skin(g.getAttribute('position').array as Float32Array, bones, weights, matrices)
      const { start, count } = g.drawRange
      const { p, rings } = seams(points, grain, g.index!.array.subarray(start, start + count))
      const mm = rings.map((r) => deviation(p, [r], Uint32Array.from(r)))
      return { degrees, mm, buffers, attributes: attributes.length, points: rings.map((r) => r.length) }
    })
  } finally { dressed.dispose() }
}

if (import.meta.main) {
  const known = Object.keys(POSES)
  const preset = !!process.env.PRESETS
  const poseAt = (measures: Measures, degrees: number) => {
    if (preset) return grounded(measures, POSES[known[degrees]])
    if (!process.env.REACH) return lift(measures, degrees)
    const arm = { flex: degrees * Math.PI / 180, elbow: 0.15 }
    return grounded(measures, { l: { arm }, r: { arm } })
  }
  const angles = preset ? [...known.keys()] : process.argv.length > 2 ? process.argv.slice(2).map(Number) : heights
  console.log('body,' + (preset ? 'pose' : 'degrees') + ',right_mm,left_mm,right_crossings,left_crossings,buffers,attributes')
  for (let id = 0; id < 12; id++) for (const row of await armholes(id, angles, poseAt)) {
    console.log([id, preset ? known[row.degrees] : row.degrees, ...row.mm.map((d) => d.toFixed(4)), ...row.points, row.buffers, row.attributes].join(','))
    if (Math.max(...row.mm) > 3 || row.buffers > 8 || row.attributes > 16) process.exitCode = 1
  }
}
