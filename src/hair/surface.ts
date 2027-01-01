// The skin that hair grows on and lies against: points drawn over triangles, and a distance grid for collision.
import { clamp, cross, dot, normalize, sub, type V3 } from '../head/math.ts'
import type { Head } from '../head/head.ts'
import type { Rng } from '../person/rng.ts'

export interface Surface { positions: Float32Array; normals: Float32Array; indices: Uint32Array }
/**
 * What hair rests on, and the same with the collar as it is drawn, for what is laid on it with care: the band stands over the cloth, and its fold is thinner than the cells of the grid, where hair would fall through both its sides.
 * `head` is the head of this skin when it is not the one that is shown: hair is drawn on the face as it was before it came to rest.
 */
export interface Ground extends Surface { collar?: () => Surface; head?: Head; /** the same head with what the controls of the face add, if they add anything: where its skin has moved the hair goes along */ shaped?: Head }

export function joined(layers: Surface[]): Surface {
  const count = layers.reduce((sum, l) => sum + l.positions.length, 0), all: Surface = { positions: new Float32Array(count), normals: new Float32Array(count), indices: new Uint32Array(layers.reduce((sum, l) => sum + l.indices.length, 0)) }
  let first = 0, at = 0
  for (const { positions, normals, indices } of layers) {
    all.positions.set(positions, first)
    all.normals.set(normals, first)
    indices.forEach((v, i) => (all.indices[at + i] = v + first / 3))
    first += positions.length
    at += indices.length
  }
  return all
}

/** `shares` is how near it is to each corner of its triangle, 0..1. */
export interface Root { p: V3; n: V3; triangle: number; shares: V3 }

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
      n: [x / l, y / l, z / l], triangle: t / 3, shares: [u, v, w],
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

/** metres from a point to the farthest surface that `closeTo` still finds */
const NEAR = 0.006

export interface Close {
  /** how far a point lies over the surface nearest to it, negative below it, and the way out; nothing where none is near */
  over(p: V3): { height: number; out: V3 } | undefined
  /** which way a short line goes through the surface first: 1 out of it, -1 into it, 0 not at all */
  through(a: V3, b: V3): number
}

/** The triangles themselves between two heights, for what is laid on them: the grid has cells wider than the gap between neck and collar, and knows no cloth there. */
export function closeTo(ground: Ground, below: number, above: number): Close {
  const { positions: P, normals: N, indices: I } = ground.collar?.() ?? ground
  const cells = new Map<number, number[]>(), near = new Map<number, number[]>(), at = (v: number) => Math.floor(v / NEAR) + 512, key = (x: number, y: number, z: number) => (x * 1024 + y) * 1024 + z
  /** of each triangle: where it starts in the list, a corner, two sides, and a ball round it */
  const corners = new Uint32Array(I.length / 3), S = new Float64Array(corners.length * 13)
  let count = 0
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, lowest = Math.min(P[a + 1], P[b + 1], P[c + 1]), highest = Math.max(P[a + 1], P[b + 1], P[c + 1])
    if (lowest > below || highest < above) continue
    const x = (P[a] + P[b] + P[c]) / 3, y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3, z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3, s = count * 13
    for (let k = 0; k < 3; k++) (S[s + k] = P[a + k]), (S[s + 3 + k] = P[b + k] - P[a + k]), (S[s + 6 + k] = P[c + k] - P[a + k])
    S[s + 9] = x
    S[s + 10] = y
    S[s + 11] = z
    S[s + 12] = Math.max(Math.hypot(P[a] - x, P[a + 1] - y, P[a + 2] - z), Math.hypot(P[b] - x, P[b + 1] - y, P[b + 2] - z), Math.hypot(P[c] - x, P[c + 1] - y, P[c + 2] - z))
    const right = at(Math.max(P[a], P[b], P[c])), top = at(highest), front = at(Math.max(P[a + 2], P[b + 2], P[c + 2]))
    for (let i = at(Math.min(P[a], P[b], P[c])); i <= right; i++) for (let j = at(lowest); j <= top; j++) for (let l = at(Math.min(P[a + 2], P[b + 2], P[c + 2])); l <= front; l++) { const k = key(i, j, l), held = cells.get(k); if (held) held.push(count); else cells.set(k, [count]) }
    corners[count++] = t
  }
  /** What lies in the cell of a point and in those round it, put together once somebody asks: ropes touch few of them. */
  const around = (x: number, y: number, z: number) => {
    const i = at(x), j = at(y), l = at(z), k = key(i, j, l), known = near.get(k)
    if (known) return known
    const all = new Set<number>()
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const n of cells.get(key(i + a, j + b, l + c)) ?? []) all.add(n)
    const found = [...all].sort((a, b) => a - b)
    near.set(k, found)
    return found
  }
  const over = ([x, y, z]: V3) => {
    let least = NEAR, best = -1, u = 0, v = 0
    for (const n of around(x, y, z)) {
      const s = n * 13, far = least + S[s + 12], cx = x - S[s + 9], cy = y - S[s + 10], cz = z - S[s + 11]
      if (cx * cx + cy * cy + cz * cz > far * far) continue
      const ex = S[s + 3], ey = S[s + 4], ez = S[s + 5], fx = S[s + 6], fy = S[s + 7], fz = S[s + 8], dx = x - S[s], dy = y - S[s + 1], dz = z - S[s + 2]
      const ee = ex * ex + ey * ey + ez * ez, ef = ex * fx + ey * fy + ez * fz, ff = fx * fx + fy * fy + fz * fz, de = dx * ex + dy * ey + dz * ez, df = dx * fx + dy * fy + dz * fz, all = ee * ff - ef * ef
      const off = (i: number, j: number) => Math.hypot(dx - i * ex - j * fx, dy - i * ey - j * fy, dz - i * ez - j * fz)
      let i = (ff * de - ef * df) / all, j = (ee * df - ef * de) / all, d: number
      if (i >= 0 && j >= 0 && i + j <= 1) d = off(i, j)
      else {
        // the nearest place on its three sides
        const a = clamp(de / ee, 0, 1), b = clamp(df / ff, 0, 1), c = clamp((df - de - ef + ee) / (ee - 2 * ef + ff), 0, 1), da = off(a, 0), db = off(0, b), dc = off(1 - c, c)
        d = Math.min(da, db, dc)
        ;[i, j] = d === da ? [a, 0] : d === db ? [0, b] : [1 - c, c]
      }
      if (d < least) (least = d), (best = n), (u = i), (v = j)
    }
    if (best < 0) return
    const t = corners[best], s = best * 13, w = 1 - u - v, a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
    const out = normalize([0, 1, 2].map((k) => w * N[a + k] + u * N[b + k] + v * N[c + k]) as V3)
    const side = [x, y, z].reduce((sum, p, k) => sum + (p - S[s + k] - u * S[s + 3 + k] - v * S[s + 6 + k]) * out[k], 0)
    return { height: least * Math.sign(side), out }
  }
  const through = (a: V3, b: V3) => {
    const d = sub(b, a)
    let first = Infinity, way = 0
    for (const n of around((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)) {
      const o = n * 13, e: V3 = [S[o + 3], S[o + 4], S[o + 5]], f: V3 = [S[o + 6], S[o + 7], S[o + 8]], s: V3 = [a[0] - S[o], a[1] - S[o + 1], a[2] - S[o + 2]]
      const h = cross(d, f), g = cross(s, e), det = dot(e, h), u = dot(s, h) / det, v = dot(d, g) / det, w = dot(f, g) / det
      if (u >= 0 && v >= 0 && u + v <= 1 && w >= 0 && w <= 1 && w < first) (first = w), (way = det > 0 ? -1 : 1)
    }
    return way
  }
  return { over, through }
}
