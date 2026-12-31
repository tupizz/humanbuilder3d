/** Signed depth of the exposed inner surface, in mm. Samples vertices and face centres.
 * The ray goes along the inner normal. An outward-facing hit behind the point is a breakthrough.
 * Only the same panel counts. A wrist laid on the chest is not a hole in the shirt.
 */
import { vertexNormals } from '../../src/person/part.ts'

export interface Surface { positions: Float32Array; indices: Uint32Array; rest: Float32Array; paired?: boolean }
export interface Hit { mm: number; where: number[]; point: number[] }
const cell = 0.04, key = (x: number, y: number, z: number) => (x * 512 + y) * 512 + z
const mm = (p: number[]) => p.map((v) => Math.round(v * 1000))

/** A spatial hash on the posed triangles. */
export function ruler({ positions: p, indices: I, rest, paired }: Surface) {
  const grid = new Map<number, number[]>()
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
    const low = (k: number) => Math.floor((Math.min(p[a + k], p[b + k], p[c + k]) - 0.02) / cell)
    const high = (k: number) => Math.floor((Math.max(p[a + k], p[b + k], p[c + k]) + 0.02) / cell)
    const x1 = high(0), y1 = high(1), z1 = high(2), y0 = low(1), z0 = low(2)
    for (let x = low(0); x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const id = key(x, y, z), list = grid.get(id)
      if (list) list.push(t)
      else grid.set(id, [t])
    }
  }
  return ({ positions: q, indices, rest: before }: Surface, pick: (v: number) => boolean): Hit => {
    const N = vertexNormals(q, indices), seen = new Uint8Array(q.length / 3)
    let best: Hit = { mm: -20, where: [], point: [] }
    function test(a: number, b = a, c = a) {
      const mean = (p: Float32Array, k: number) => (p[a * 3 + k] + p[b * 3 + k] + p[c * 3 + k]) / 3
      const x = mean(q, 0), y = mean(q, 1), z = mean(q, 2)
      const list = grid.get(key(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)))
      if (!list) return
      const nx = mean(N, 0), ny = mean(N, 1), nz = mean(N, 2), norm = Math.hypot(nx, ny, nz)
      const rx = mean(before, 0), ry = mean(before, 1), rz = mean(before, 2)
      let depth = Infinity
      for (const t of list) {
        const i = I[t] * 3, j = I[t + 1] * 3, k = I[t + 2] * 3
        if (paired && rx * rest[i] < 0) continue
        if (Math.abs(rx - rest[i]) > 0.12 || Math.abs(ry - rest[i + 1]) > 0.21 || Math.abs(rz - rest[i + 2]) > 0.13) continue
        const ux = p[j] - p[i], uy = p[j + 1] - p[i + 1], uz = p[j + 2] - p[i + 2]
        const vx = p[k] - p[i], vy = p[k + 1] - p[i + 1], vz = p[k + 2] - p[i + 2]
        const ax = uy * vz - uz * vy, ay = uz * vx - ux * vz, az = ux * vy - uy * vx
        const dot = ax * nx + ay * ny + az * nz
        if (dot <= 0 || dot * dot < 0.16 * norm * norm * (ax * ax + ay * ay + az * az)) continue
        const dx = x - p[i], dy = y - p[i + 1], dz = z - p[i + 2]
        const sx = dy * nz - dz * ny, sy = dz * nx - dx * nz, sz = dx * ny - dy * nx
        const u = -(sx * vx + sy * vy + sz * vz), v = sx * ux + sy * uy + sz * uz
        if (u < -1e-12 || v < -1e-12 || u + v > dot + 1e-12) continue
        const d = (dx * ax + dy * ay + dz * az) * norm / dot
        // Multiple folds on the same ray: the outermost panel is what one sees.
        if (Math.abs(d) <= 0.02 && d < depth) depth = d
      }
      if (depth < Infinity && depth * 1000 > best.mm) best = { mm: depth * 1000, point: mm([x, y, z]), where: mm([rx, ry, rz]) }
    }
    for (let t = 0; t < indices.length; t += 3) {
      const a = indices[t], b = indices[t + 1], c = indices[t + 2]
      if (!seen[a] && pick(a)) test(a)
      if (!seen[b] && pick(b)) test(b)
      if (!seen[c] && pick(c)) test(c)
      seen[a] = seen[b] = seen[c] = 1
      if (pick(a) && pick(b) && pick(c)) test(a, b, c)
    }
    return best
  }
}
