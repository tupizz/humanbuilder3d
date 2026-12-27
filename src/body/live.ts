/**
 * Pose shapes as the screen wants them: per corrective, the vertices it moves with their offset and the change
 * of their normal. The page sums the active ones into one live offset.
 */
import { vertexNormals } from '../person/part.ts'
import type { JoinedPerson } from '../person/join.ts'

export interface Shape {
  ids: Uint32Array
  /** 6 per id: position offset, normal offset */
  delta: Float32Array
}

export function liveShapes(joined: JoinedPerson, morphs: Record<string, Float32Array>): Record<string, Shape> {
  const out: Record<string, Shape> = {}
  const moved = joined.positions.slice()
  for (const [name, d] of Object.entries(morphs)) {
    moved.set(joined.positions)
    for (let i = 0; i < d.length; i++) moved[i] += d[i]
    const normals = vertexNormals(moved, joined.indices)
    const ids: number[] = []
    for (let v = 0; v < moved.length / 3; v++) {
      for (let c = 0; c < 3; c++) {
        if (Math.abs(normals[v * 3 + c] - joined.normals[v * 3 + c]) > 1e-4 || Math.abs(d[v * 3 + c] ?? 0) > 1e-5) {
          ids.push(v)
          break
        }
      }
    }
    const delta = new Float32Array(ids.length * 6)
    ids.forEach((v, i) => {
      for (let c = 0; c < 3; c++) {
        delta[i * 6 + c] = d[v * 3 + c] ?? 0
        delta[i * 6 + 3 + c] = normals[v * 3 + c] - joined.normals[v * 3 + c]
      }
    })
    out[name] = { ids: Uint32Array.from(ids), delta }
  }
  return out
}

/** Sums the shapes by their weights into `out`, 6 per vertex. */
export function sumShapes(shapes: Record<string, Shape>, weights: Record<string, number>, out: Float32Array): void {
  out.fill(0)
  for (const [name, shape] of Object.entries(shapes)) {
    const w = weights[name] ?? 0
    if (w < 0.001) continue
    shape.ids.forEach((v, i) => {
      for (let c = 0; c < 6; c++) out[v * 6 + c] += w * shape.delta[i * 6 + c]
    })
  }
}
