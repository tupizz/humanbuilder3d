// The skin of the scalp drawn again, once close under the hair and, for coils and stubble, in layers above.
import { bone } from '../body/skeleton.ts'
import { add, scale, type V3 } from '../head/math.ts'
import type { Head } from '../head/head.ts'
import type { Scalp } from './scalp.ts'

export interface Layers {
  positions: Float32Array
  normals: Float32Array
  /** density here, layer from 0 (skin) to 1 (top), comb direction x and z... */
  hair: Float32Array
  /** comb direction, head frame */
  flow: Float32Array
  indices: Uint32Array
  skinIndex: Uint16Array
  skinWeight: Float32Array
}

export interface LayerPlan {
  /** offsets over the skin in mm, one mesh per entry */
  heights: number[]
  /** how far inside the hairline each mesh starts, mm */
  margin: number
}

export function layers(head: Head, normals: Float32Array, scalp: Scalp, plan: LayerPlan): Layers {
  const P = head.positions, I = head.indices
  const inside = new Float32Array(P.length / 3)
  const vert = (i: number): V3 => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]
  for (let i = 0; i < inside.length; i++) inside[i] = head.zone[i] === 4 ? -10 : scalp.inside(scalp.local(vert(i)))
  // Every triangle near the hair is cut in four, so the hairline is followed closely.
  const points: V3[] = [], norms: V3[] = []
  const ids = new Map<string, number>()
  const point = (a: number, b: number) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`
    let id = ids.get(key)
    if (id === undefined) {
      id = points.length
      ids.set(key, id)
      points.push(scale(add(vert(a), vert(b)), 0.5))
      const n = add([normals[a * 3], normals[a * 3 + 1], normals[a * 3 + 2]], [normals[b * 3], normals[b * 3 + 1], normals[b * 3 + 2]])
      norms.push(scale(n, 1 / (Math.hypot(...n) || 1)))
    }
    return id
  }
  const triangles: number[] = []
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2]
    if (Math.max(inside[a], inside[b], inside[c]) < -4) continue
    const va = point(a, a), vb = point(b, b), vc = point(c, c), ab = point(a, b), bc = point(b, c), ca = point(c, a)
    triangles.push(va, ab, ca, ab, vb, bc, ca, bc, vc, ab, bc, ca)
  }
  const n = points.length, count = plan.heights.length
  const out: Layers = {
    positions: new Float32Array(n * count * 3), normals: new Float32Array(n * count * 3), hair: new Float32Array(n * count * 4), flow: new Float32Array(n * count * 3),
    indices: new Uint32Array(triangles.length * count), skinIndex: new Uint16Array(n * count * 4), skinWeight: new Float32Array(n * count * 4),
  }
  const locals = points.map((p) => scalp.local(p))
  const density = locals.map((q) => {
    const d = scalp.inside(q)
    const part = Math.min(1, Math.abs(scalp.parting(q)) / 2.2)
    return d <= 0 ? 0 : scalp.density(q) * Math.min(1, d / plan.margin) * (0.25 + 0.75 * part)
  })
  const flows = locals.map((q, i) => scalp.comb(q, norms[i]))
  const headBone = bone('head')
  plan.heights.forEach((height, layer) => {
    for (let i = 0; i < n; i++) {
      const v = layer * n + i
      const lift = height * Math.min(1, density[i] * 1.6)
      out.positions.set(add(points[i], scale(norms[i], (lift + 0.25) / 1000)), v * 3)
      out.normals.set(norms[i], v * 3)
      out.hair.set([density[i], count > 1 ? layer / (count - 1) : 0, locals[i][1], scalp.length(locals[i])], v * 4)
      out.flow.set(flows[i], v * 3)
      out.skinIndex.set([headBone, 0, 0, 0], v * 4)
      out.skinWeight.set([1, 0, 0, 0], v * 4)
    }
    for (let k = 0; k < triangles.length; k++) out.indices[layer * triangles.length + k] = triangles[k] + layer * n
  })
  return out
}
