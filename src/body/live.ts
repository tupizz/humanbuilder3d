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

/** What a shape does to the vertices to keep alone, or to all others. */
export function partOf({ ids, delta }: Shape, keep: Uint8Array, kept = 1): Shape {
  const own = [...ids.keys()].filter((i) => keep[ids[i]] === kept)
  return { ids: Uint32Array.from(own, (i) => ids[i]), delta: Float32Array.from({ length: own.length * 6 }, (_, k) => delta[own[(k / 6) | 0] * 6 + (k % 6)]) }
}

/** Sums the shapes by their weights into `out`, 6 per vertex. */
export function sumShapes(shapes: Record<string, Shape>, weights: Record<string, number>, out: Float32Array): void {
  out.fill(0)
  addShapes(shapes, weights, out)
}

export function addShapes(shapes: Record<string, Shape>, weights: Record<string, number>, out: Float32Array): void {
  for (const [name, shape] of Object.entries(shapes)) {
    const w = weights[name] ?? 0
    if (Math.abs(w) < 0.001) continue
    shape.ids.forEach((v, i) => {
      for (let c = 0; c < 6; c++) out[v * 6 + c] += w * shape.delta[i * 6 + c]
    })
  }
}

/** The skin of one shoulder that the raised arm moves, and every triangle that touches it. */
export interface Patch { shapes: string[]; ids: Uint32Array; corners: Uint32Array; triangles: Uint32Array }

export function shoulderPatches(joined: JoinedPerson, shapes: Record<string, Shape>): Patch[] {
  return ['l', 'r'].map((side) => {
    const names = Object.keys(shapes).filter((n) => n.startsWith('arm_') && n.endsWith(`_${side}`))
    const ids = new Set(names.flatMap((n) => [...shapes[n].ids])), corners = new Set<number>(), triangles: number[] = []
    for (let t = 0; t < joined.indices.length; t += 3) {
      const f = joined.indices.subarray(t, t + 3)
      if (!f.some((v) => ids.has(v))) continue
      triangles.push(...f)
      for (const v of f) corners.add(v)
    }
    return { shapes: names, ids: Uint32Array.from(ids), corners: Uint32Array.from(corners), triangles: Uint32Array.from(triangles) }
  })
}

const placed = new Float32Array(3 * 65536), facing = new Float32Array(3 * 65536)

/**
 * The screen turns a normal with the blended bones, which is wrong where the skin stretches as much as in the
 * armpit. So there the normal is taken from the posed skin, every frame, and brought back through the same blend.
 * `out` holds what `sumShapes` left, 6 per vertex.
 */
export function relight(joined: JoinedPerson, patch: Patch, weights: Record<string, number>, matrices: Float64Array, out: Float32Array): void {
  // it eases in with the shapes, so the light does not jump
  const share = Math.min(1, patch.shapes.reduce((sum, n) => sum + (weights[n] ?? 0), 0))
  if (share === 0) return
  const { positions, normals, skinIndex, skinWeight } = joined, a = new Float64Array(12)
  const blend = (v: number) => {
    a.fill(0)
    for (let k = 0; k < 4; k++) {
      const w = skinWeight[v * 4 + k], b = skinIndex[v * 4 + k] * 12
      if (w) for (let i = 0; i < 12; i++) a[i] += w * matrices[b + i]
    }
  }
  for (const v of patch.corners) {
    blend(v)
    const x = positions[v * 3] + out[v * 6], y = positions[v * 3 + 1] + out[v * 6 + 1], z = positions[v * 3 + 2] + out[v * 6 + 2]
    for (let r = 0; r < 3; r++) {
      placed[v * 3 + r] = a[r * 4] * x + a[r * 4 + 1] * y + a[r * 4 + 2] * z + a[r * 4 + 3]
      facing[v * 3 + r] = 0
    }
  }
  const t = patch.triangles
  for (let i = 0; i < t.length; i += 3) {
    const p = t[i] * 3, q = t[i + 1] * 3, s = t[i + 2] * 3
    const ux = placed[q] - placed[p], uy = placed[q + 1] - placed[p + 1], uz = placed[q + 2] - placed[p + 2]
    const vx = placed[s] - placed[p], vy = placed[s + 1] - placed[p + 1], vz = placed[s + 2] - placed[p + 2]
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    for (const k of [p, q, s]) (facing[k] += x), (facing[k + 1] += y), (facing[k + 2] += z)
  }
  for (const v of patch.ids) {
    blend(v)
    const x = facing[v * 3], y = facing[v * 3 + 1], z = facing[v * 3 + 2]
    // the inverse of the blend, up to its size; the shader sets the length to one
    const c0 = a[5] * a[10] - a[6] * a[9], c1 = a[6] * a[8] - a[4] * a[10], c2 = a[4] * a[9] - a[5] * a[8]
    const nx = c0 * x + (a[2] * a[9] - a[1] * a[10]) * y + (a[1] * a[6] - a[2] * a[5]) * z
    const ny = c1 * x + (a[0] * a[10] - a[2] * a[8]) * y + (a[2] * a[4] - a[0] * a[6]) * z
    const nz = c2 * x + (a[1] * a[8] - a[0] * a[9]) * y + (a[0] * a[5] - a[1] * a[4]) * z
    const size = Math.hypot(nx, ny, nz) * Math.sign(a[0] * c0 + a[1] * c1 + a[2] * c2)
    if (!size) continue
    out[v * 6 + 3] += share * (nx / size - normals[v * 3] - out[v * 6 + 3])
    out[v * 6 + 4] += share * (ny / size - normals[v * 3 + 1] - out[v * 6 + 4])
    out[v * 6 + 5] += share * (nz / size - normals[v * 3 + 2] - out[v * 6 + 5])
  }
}
