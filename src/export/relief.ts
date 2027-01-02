import { ROLL } from '../clothes/print.ts'
import type { Outfit } from '../clothes/outfit.ts'
import { breakAt, foldAt, seamAt, shareAt, type Live } from '../clothes/relief.ts'
import { smoothstep } from '../head/math.ts'
import { vertexNormals } from '../person/part.ts'
import { cross, length, normalize, type Vec3 } from '../person/vec.ts'
import { png } from './png.ts'

/** Bake the cloth shader's height field into the normals. Leave the silhouette and the fitted hems alone. */
export function relief(worn: Outfit, shirt: boolean, live: Live, normals: Float32Array, grain?: Float32Array) {
  const g = shirt ? worn.shirt : worn.trousers
  const plain = vertexNormals(g.positions, g.indices), raised = g.positions.slice()
  for (let v = 0; v < g.outer; v++) {
    const p: Vec3 = [g.positions[v * 3], g.positions[v * 3 + 1], g.positions[v * 3 + 2]]
    const [pit, waist, shoe] = shareAt(p, worn.shirt.folds.axis, live)
    let by = 0
    if (shirt) {
      const [arm, side] = foldAt(worn.shirt.folds, p)
      by += (arm * pit + side * waist) * (1 - smoothstep(0.1, 0.5, grain?.[4 * v + 2] ?? g.arm[v] ?? 0))
    } else by += breakAt(p, ...worn.ankle) * shoe
    for (let k = v * 3; k < v * 3 + 3; k++) raised[k] += plain[k] * by
  }
  const folded = vertexNormals(raised, g.indices)
  for (let i = 0; i < g.outer * 3; i++) normals[i] += folded[i] - plain[i]
}

// The seam runs round a hem, 20 mm from the edge. Its normal varies only across the stitch.
const span = 0.125
export function seamMap(turned = false) {
  const raised = (d: number) => seamAt(d) + (turned ? ROLL.height * Math.exp(-(((d - ROLL.center) / ROLL.width) ** 2)) : 0)
  const height = 512, rgba = new Uint8Array(height * 4), step = span / height
  for (let i = 0; i < height; i++) {
    const d = (i + 0.5) * step, slope = (raised(d + step) - raised(d - step)) / (2 * step)
    const z = 1 / Math.hypot(1, slope)
    rgba.set([128, Math.round(127.5 * (1 - slope * z)), Math.round(127.5 * (1 + z)), 255], 4 * i)
  }
  return png(1, height, rgba)
}

/** The gradient of distance to the hem is the bitangent. Sum the perpendiculars on adjacent triangles. */
export function seamCoordinates(positions: Float32Array, normals: Float32Array, indices: Uint32Array, edge: Float32Array) {
  const uv1 = new Float32Array(edge.length * 2), tangent = new Float32Array(edge.length * 4)
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2]
    for (let k = 0; k < 3; k++) {
      const p = positions[3 * a + k]
      const along = (positions[3 * b + k] - p) * (edge[c] - edge[a]) - (positions[3 * c + k] - p) * (edge[b] - edge[a])
      tangent[4 * a + k] += along
      tangent[4 * b + k] += along
      tangent[4 * c + k] += along
    }
  }
  for (let i = 0; i < edge.length; i++) {
    const v = i * 3, j = i * 4
    uv1[2 * i] = 0.5 + Math.atan2(positions[v], positions[v + 2]) / (2 * Math.PI)
    uv1[2 * i + 1] = edge[i] / span
    const normal: Vec3 = [normals[v], normals[v + 1], normals[v + 2]]
    const along: Vec3 = [tangent[j], tangent[j + 1], tangent[j + 2]]
    let axis = cross(normal, cross(along, normal))
    if (length(axis) < 1e-12) axis = cross(normal, Math.abs(normal[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])
    tangent.set(length(axis) ? normalize(axis) : [1, 0, 0], j)
    tangent[j + 3] = 1
  }
  return { uv1, tangent }
}
