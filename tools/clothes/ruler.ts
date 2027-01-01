/** Signed depth of the exposed inner surface, in mm. Samples vertices and face centres.
 * The ray goes along the inner normal. An outward-facing hit behind the point is a breakthrough.
 * Only the same panel counts. A wrist laid on the chest is not a hole in the shirt.
 */
import { vertexNormals } from '../../src/person/part.ts'

export interface Surface { positions: Float32Array; indices: Uint32Array; rest: Float32Array; paired?: boolean }
export interface Hit { mm: number; where: number[]; point: number[]; hidden?: number; angle?: number }
const cell = 0.04, key = (x: number, y: number, z: number) => (x * 512 + y) * 512 + z
const mm = (p: number[]) => p.map((v) => Math.round(v * 1000))

// Project each possible breakthrough to eight horizontal views, from above and below the horizon.
// A panel in front of the sample hides it, even if the fitting normal happens to miss that panel.
const views = Array.from({ length: 16 }, (_, i) => {
  const turn = i % 8 * Math.PI / 4
  return { dx: Math.sin(turn), dy: i < 8 ? 0.16 : -0.22, dz: Math.cos(turn), angle: i % 8 * 45 }
})
function blocks({ positions: p, indices: ids }: Surface, x: number, y: number, z: number, { dx, dy, dz }: typeof views[number]) {
  for (let t = 0; t < ids.length; t += 3) {
    const a = ids[t] * 3, b = ids[t + 1] * 3, c = ids[t + 2] * 3
    const u = (p[a] - x) * dz - (p[a + 2] - z) * dx, v = (p[b] - x) * dz - (p[b + 2] - z) * dx, w = (p[c] - x) * dz - (p[c + 2] - z) * dx
    if ((u < 0 && v < 0 && w < 0) || (u > 0 && v > 0 && w > 0)) continue
    const A = (p[a] - x) * dx + (p[a + 2] - z) * dz, B = (p[b] - x) * dx + (p[b + 2] - z) * dz, C = (p[c] - x) * dx + (p[c + 2] - z) * dz
    const U = p[a + 1] - y - A * dy, V = p[b + 1] - y - B * dy, W = p[c + 1] - y - C * dy
    const m = v * W - w * V, n = w * U - u * W, o = u * V - v * U
    if ((m < 0 || n < 0 || o < 0) && (m > 0 || n > 0 || o > 0)) continue
    if ((m * A + n * B + o * C) / (m + n + o) > 0.00006) return true
  }
  return false
}

/** A spatial hash on the posed triangles. */
export function ruler({ positions: p, indices: I, rest, paired }: Surface, along = 0.21) {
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
  return ({ positions: q, indices, rest: before }: Surface, pick: (v: number) => boolean, occluders: Surface[] = []): Hit => {
    const all = [...occluders, { positions: p, indices: I, rest }, { positions: q, indices, rest: before }]
    let hidden = 0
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
        if (Math.abs(rx - rest[i]) > 0.12 || Math.abs(ry - rest[i + 1]) > along || Math.abs(rz - rest[i + 2]) > 0.13) continue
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
      if (depth < Infinity && depth * 1000 > best.mm) {
        const visible = depth > 0 && views.find((d) => d.dx * nx + d.dy * ny + d.dz * nz > 0 && !all.some((s) => blocks(s, x, y, z, d)))
        if (depth > 0 && !visible) { hidden = Math.max(hidden, depth * 1000); return }
        best = { mm: depth * 1000, point: mm([x, y, z]), where: mm([rx, ry, rz]), ...(visible && { angle: visible.angle }) }
      }
    }
    for (let t = 0; t < indices.length; t += 3) {
      const a = indices[t], b = indices[t + 1], c = indices[t + 2]
      if (!seen[a] && pick(a)) test(a)
      if (!seen[b] && pick(b)) test(b)
      if (!seen[c] && pick(c)) test(c)
      seen[a] = seen[b] = seen[c] = 1
      if (pick(a) && pick(b) && pick(c)) test(a, b, c)
    }
    if (hidden) best.hidden = hidden
    return best
  }
}

/** Certify the two panels are disjoint before testing normals. A normal at
 * a curled edge can point back through the other leg even across an air gap.
 * Project every triangle onto the hip axis perpendicular to the mean thigh.
 * The largest signed overlap of these intervals bounds any penetration. */
export function gapBetween([a, b]: Surface[], hips: number[][], knees: number[][]): Hit | undefined {
  const down = hips[0].map((x, k) => knees[0][k] + knees[1][k] - x - hips[1][k])
  const across = hips[0].map((x, k) => x - hips[1][k])
  const dot = (x: number[], y: number[]) => x.reduce((s, v, k) => s + v * y[k], 0)
  const slide = dot(across, down) / dot(down, down)
  const axis = across.map((x, k) => x - slide * down[k])
  function extent({ positions: p, indices }: Surface, sign: number) {
    let upper = -Infinity, vertex = -1
    for (const v of indices) {
      const t = sign * (p[v * 3] * axis[0] + p[v * 3 + 1] * axis[1] + p[v * 3 + 2] * axis[2])
      if (t > upper) { upper = t; vertex = v }
    }
    return { upper, vertex }
  }
  const { upper, vertex: v } = extent(a, 1), gap = -(upper + extent(b, -1).upper) / Math.hypot(...axis)
  if (!(gap > 0)) return
  const at = (p: Float32Array) => mm([...p.subarray(v * 3, v * 3 + 3)])
  return { mm: Math.max(-20, -gap * 1000), point: at(a.positions), where: at(a.rest) }
}
