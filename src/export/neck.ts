import { neckMoves, neckNormals, type NeckPlan } from '../person/join.ts'
import type { Whole } from '../person/whole.ts'

/**
 * The narrow groove at the front of the neck can turn away from a light that
 * still hits the smooth skin normal. In a ray tracer the two sides of the
 * groove shadow each other. Fit the throat to the same normal field as the
 * body, leaving the jaw and the boundary shared with the body in place.
 */
function smoothThroat(plan: NeckPlan, positions: Float32Array, normals: Float32Array, body: number[]) {
  const shared = new Set(body), points = new Set(plan.cut.keys())
  for (const { vertex, rule, ids } of plan.neck) {
    if (rule >= 0.55 && !(ids.length === 1 && shared.has(ids[0]))) points.add(vertex)
  }
  // Stay inside the neck ring. Beyond it the band also covers the moving shoulders.
  const radius = Math.max(...plan.cut.map((_, i) => Math.abs(positions[3 * i])))
  const near = new Map<number, number[]>()
  for (const v of points) {
    const i = 3 * v
    if (normals[i + 2] > 0.4 && Math.abs(positions[i]) < radius) near.set(i, [])
  }
  // The two triangles of each interior edge supply its two directions.
  const { indices } = plan
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3
    near.get(a)?.push(b)
    near.get(b)?.push(c)
    near.get(c)?.push(a)
  }
  // Each edge should lie in the tangent plane halfway between its ends.
  // Correct only depth along the skin normal, by at most 4 mm in total.
  const rest = positions.slice(), by = new Float32Array(positions.length)
  for (let pass = 0; pass < 24; pass++) {
    for (const [a, neighbors] of near) {
      if (!neighbors.length) continue
      let sum = 0
      for (const b of neighbors) for (let k = 0; k < 3; k++) {
        sum += (positions[b + k] - positions[a + k]) * (normals[a + k] + normals[b + k]) / 2
      }
      by[a] = Math.max(-0.004, Math.min(0.004, by[a] + 0.8 * sum / neighbors.length))
    }
    for (const a of near.keys()) for (let k = a; k < a + 3; k++) positions[k] = rest[k] + by[a] * normals[k]
  }
}

export function posedNeck(plan: NeckPlan, worn: Whole['worn'], offset: Float32Array, body: number[], uncut: Float32Array, matrices: Float64Array) {
  const positions = new Float32Array(worn.positions.length), normals = worn.normals.slice()
  neckMoves(plan, offset, 3, positions)
  for (let i = 0; i < positions.length; i++) positions[i] += worn.positions[i]
  // neckNormals reads column-major 4x4 matrices, while skinMatrices writes three rows per bone.
  const bones = new Float32Array(matrices.length / 12 * 16)
  for (let b = 0; b < matrices.length / 12; b++) {
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) bones[16 * b + c * 4 + r] = matrices[12 * b + r * 4 + c]
    bones[16 * b + 15] = 1
  }
  neckNormals(plan, positions, uncut, normals, bones)
  smoothThroat(plan, positions, normals, body)
  return { positions, normals }
}
