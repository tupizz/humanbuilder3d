import type { Outfit } from '../clothes/outfit.ts'
import { breakAt, foldAt, seamAt, shareAt, type Live } from '../clothes/relief.ts'
import { smoothstep } from '../head/math.ts'
import { vertexNormals } from '../person/part.ts'
import type { Vec3 } from '../person/vec.ts'

/** Bake the cloth shader's height field into the normals. Leave the silhouette and the fitted hems alone. */
export function relief(worn: Outfit, shirt: boolean, live: Live, normals: Float32Array) {
  const g = shirt ? worn.shirt : worn.trousers
  const plain = vertexNormals(g.positions, g.indices), raised = g.positions.slice()
  for (let v = 0; v < g.outer; v++) {
    const p: Vec3 = [g.positions[v * 3], g.positions[v * 3 + 1], g.positions[v * 3 + 2]]
    const [pit, waist, shoe] = shareAt(p, worn.shirt.folds.axis, live)
    let by = seamAt(g.fromEdge[v])
    if (shirt) {
      const [arm, side] = foldAt(worn.shirt.folds, p)
      by += (arm * pit + side * waist) * (1 - smoothstep(0.1, 0.5, g.arm[v] ?? 0))
    } else by += breakAt(p, ...worn.ankle) * shoe
    for (let k = v * 3; k < v * 3 + 3; k++) raised[k] += plain[k] * by
  }
  const folded = vertexNormals(raised, g.indices)
  for (let i = 0; i < g.outer * 3; i++) normals[i] += folded[i] - plain[i]
}
