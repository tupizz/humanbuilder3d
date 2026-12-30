// The skin that hair grows on and lies against: points drawn over triangles, and a distance grid for collision.
import type { V3 } from '../head/math.ts'
import type { Rng } from '../person/rng.ts'

export interface Surface { positions: Float32Array; normals: Float32Array; indices: Uint32Array }

export interface Root { p: V3; n: V3; triangle: number }

/** Draws points evenly by area over the triangles that `keep` accepts (by their centre). */
export function scatter(mesh: Surface, keep: (centre: V3, triangle: number) => boolean) {
  const { positions: P, normals: N, indices: I } = mesh
  const triangles: number[] = [], sums: number[] = []
  let area = 0
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
    if (!keep([(P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3], t / 3)) continue
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2]
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
    area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
    triangles.push(t)
    sums.push(area)
  }
  const upTo = Float64Array.from(sums), which = Int32Array.from(triangles)
  const draw = (random: Rng): Root => {
    const at = random.next() * area
    let low = 0, high = upTo.length - 1
    while (low < high) {
      const mid = (low + high) >> 1
      if (upTo[mid] < at) low = mid + 1
      else high = mid
    }
    const t = which[low]
    const s = Math.sqrt(random.next()), r = random.next()
    const u = 1 - s, v = s * (1 - r), w = s * r
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
    const x = N[a] * u + N[b] * v + N[c] * w, y = N[a + 1] * u + N[b + 1] * v + N[c + 1] * w, z = N[a + 2] * u + N[b + 2] * v + N[c + 2] * w
    const l = Math.sqrt(x * x + y * y + z * z) || 1
    return {
      p: [P[a] * u + P[b] * v + P[c] * w, P[a + 1] * u + P[b + 1] * v + P[c + 1] * w, P[a + 2] * u + P[b + 2] * v + P[c + 2] * w],
      n: [x / l, y / l, z / l], triangle: t / 3,
    }
  }
  return { draw, area }
}

/** metres from one point of the grid to the next */
export const CELL = 0.008
const REACH = 2
/** What a cell far from any surface reads: clear of it. */
const FAR = 0.02

export interface Field {
  distance(x: number, y: number, z: number): number
  /** moves p out until it is `height` clear of the skin; true if it had to */
  clear(p: V3, height: number): boolean
  /** way out of the skin at p, or `otherwise` far from it */
  normal(p: V3, otherwise: V3): V3
}

/** Signed distance to the skin inside a box, from points laid over the triangles. */
export function distanceField(mesh: Surface, min: V3, max: V3): Field {
  const size = min.map((v, k) => Math.ceil((max[k] - v) / CELL) + 1)
  const [nx, ny, nz] = size
  const value = new Float32Array(nx * ny * nz).fill(FAR)
  const best = new Float32Array(nx * ny * nz).fill(Infinity)
  const { positions: P, normals: N, indices: I } = mesh
  // Of points that face the same way within half a cell, one speaks for all.
  const told = new Uint8Array(nx * ny * nz * 8)
  const splat = (px: number, py: number, pz: number, ax: number, ay: number, az: number) => {
    const fx = ((px - min[0]) / CELL) * 2, fy = ((py - min[1]) / CELL) * 2, fz = ((pz - min[2]) / CELL) * 2
    if (fx >= 0 && fy >= 0 && fz >= 0 && fx < nx * 2 && fy < ny * 2 && fz < nz * 2) {
      const at = ((fx >> 1) + nx * ((fy >> 1) + ny * (fz >> 1))) * 8 + (fx & 1) + 2 * (fy & 1) + 4 * (fz & 1), way = 1 << ((ax > 0 ? 1 : 0) + (ay > 0 ? 2 : 0) + (az > 0 ? 4 : 0))
      if (told[at] & way) return
      told[at] |= way
    }
    const ci = Math.round((px - min[0]) / CELL), cj = Math.round((py - min[1]) / CELL), ck = Math.round((pz - min[2]) / CELL)
    for (let k = Math.max(0, ck - REACH); k <= Math.min(nz - 1, ck + REACH); k++) {
      const dz = min[2] + k * CELL - pz
      for (let j = Math.max(0, cj - REACH); j <= Math.min(ny - 1, cj + REACH); j++) {
        const dy = min[1] + j * CELL - py
        for (let i = Math.max(0, ci - REACH); i <= Math.min(nx - 1, ci + REACH); i++) {
          const dx = min[0] + i * CELL - px
          const d = dx * dx + dy * dy + dz * dz
          const at = i + nx * (j + ny * k)
          if (d >= best[at]) continue
          best[at] = d
          const along = dx * ax + dy * ay + dz * az
          value[at] = d < CELL * CELL * 2.5 ? along : Math.sqrt(d) * (along < 0 ? -1 : 1)
        }
      }
    }
  }
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
    let inside = false
    for (const v of [a, b, c]) if (P[v] > min[0] && P[v] < max[0] && P[v + 1] > min[1] && P[v + 1] < max[1] && P[v + 2] > min[2] && P[v + 2] < max[2]) inside = true
    if (!inside) continue
    const longest = Math.max(
      Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]),
      Math.hypot(P[b] - P[c], P[b + 1] - P[c + 1], P[b + 2] - P[c + 2]),
      Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]),
    )
    if (longest < 0.0075) {
      const mx = (P[a] + P[b] + P[c]) / 3, my = (P[a + 1] + P[b + 1] + P[c + 1]) / 3, mz = (P[a + 2] + P[b + 2] + P[c + 2]) / 3
      const ux = N[a] + N[b] + N[c], uy = N[a + 1] + N[b + 1] + N[c + 1], uz = N[a + 2] + N[b + 2] + N[c + 2], l = Math.hypot(ux, uy, uz) || 1
      splat(mx, my, mz, ux / l, uy / l, uz / l)
      continue
    }
    const steps = Math.ceil(longest / 0.0075)
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps - i; j++) {
        const u = i / steps, v = j / steps, w = 1 - u - v
        splat(
          w * P[a] + u * P[b] + v * P[c], w * P[a + 1] + u * P[b + 1] + v * P[c + 1], w * P[a + 2] + u * P[b + 2] + v * P[c + 2],
          w * N[a] + u * N[b] + v * N[c], w * N[a + 1] + u * N[b + 1] + v * N[c + 1], w * N[a + 2] + u * N[b + 2] + v * N[c + 2],
        )
      }
    }
  }

  const distance = (x: number, y: number, z: number) => {
    const fx = (x - min[0]) / CELL, fy = (y - min[1]) / CELL, fz = (z - min[2]) / CELL
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz)
    if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1) return FAR
    const tx = fx - i, ty = fy - j, tz = fz - k
    const at = i + nx * (j + ny * k), up = nx, deep = nx * ny
    const x0 = value[at] + (value[at + 1] - value[at]) * tx, x1 = value[at + up] + (value[at + up + 1] - value[at + up]) * tx
    const x2 = value[at + deep] + (value[at + deep + 1] - value[at + deep]) * tx
    const x3 = value[at + deep + up] + (value[at + deep + up + 1] - value[at + deep + up]) * tx
    const low = x0 + (x1 - x0) * ty, high = x2 + (x3 - x2) * ty
    return low + (high - low) * tz
  }
  const normal = (p: V3, otherwise: V3): V3 => {
    const e = CELL * 0.75
    const gx = distance(p[0] + e, p[1], p[2]) - distance(p[0] - e, p[1], p[2])
    const gy = distance(p[0], p[1] + e, p[2]) - distance(p[0], p[1] - e, p[2])
    const gz = distance(p[0], p[1], p[2] + e) - distance(p[0], p[1], p[2] - e)
    const l = Math.hypot(gx, gy, gz)
    return l < CELL * 0.1 ? otherwise : [gx / l, gy / l, gz / l]
  }
  const clear = (p: V3, height: number) => {
    let moved = false
    for (let pass = 0; pass < 3; pass++) {
      const d = distance(p[0], p[1], p[2])
      if (d >= height) break
      const n = normal(p, [0, 0, 0])
      p[0] += n[0] * (height - d)
      p[1] += n[1] * (height - d)
      p[2] += n[2] * (height - d)
      moved = true
    }
    return moved
  }
  return { distance, clear, normal }
}
