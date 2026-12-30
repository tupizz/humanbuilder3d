/** A coarse net laid on a fine surface: every fine point has its place on the coarse net, and the coarse points move until both meet. */
export interface Laid { corners: number[]; shares: number[]; sample: number; area: number; triangle: number }

export function neighbours(count: number, triangles: number[][]): Set<number>[] {
  const near = Array.from({ length: count }, () => new Set<number>())
  for (const t of triangles) for (let k = 0; k < 3; k++) near[t[k]].add(t[(k + 1) % 3]), near[t[(k + 1) % 3]].add(t[k])
  return near
}

/** `from` is where the coarse net starts; it keeps the evenness of that start as far as `stiff` insists. Conjugate gradients, one number at a time. */
export function lay(rows: Laid[], near: Set<number>[], goal: ArrayLike<number>, from: Float32Array, width: number, stiff: number, hold = 0.002, rounds = 60, tight = 1e-9): Float32Array {
  const count = near.length, out = from.slice(), around = near.map((s) => [...s])
  const smooth = (x: Float64Array, y: Float64Array) => {
    for (let v = 0; v < count; v++) {
      const list = around[v]
      if (!list.length) { y[v] += stiff * x[v]; continue }
      let mean = 0
      for (const u of list) mean += x[u]
      const off = stiff * (x[v] - mean / list.length)
      y[v] += off + stiff * hold * x[v]
      for (const u of list) y[u] -= off / list.length
    }
  }
  for (let k = 0; k < width; k++) {
    const x = new Float64Array(count), r = new Float64Array(count), y = new Float64Array(count)
    for (const { corners: [a, b, c], shares: [i, j, l], sample, area } of rows) {
      const e = area * (goal[sample * width + k] - i * from[a * width + k] - j * from[b * width + k] - l * from[c * width + k])
      r[a] += e * i; r[b] += e * j; r[c] += e * l
    }
    const p = r.slice()
    let size = r.reduce((s, v) => s + v * v, 0)
    const stop = Math.max(size * tight, 1e-30)
    for (let round = 0; round < rounds && size > stop; round++) {
      y.fill(0)
      for (const { corners: [a, b, c], shares: [i, j, l], area } of rows) {
        const e = area * (i * p[a] + j * p[b] + l * p[c])
        y[a] += e * i; y[b] += e * j; y[c] += e * l
      }
      smooth(p, y)
      const step = size / p.reduce((s, v, i) => s + v * y[i], 0)
      let next = 0
      for (let v = 0; v < count; v++) (x[v] += step * p[v]), (r[v] -= step * y[v]), (next += r[v] * r[v])
      for (let v = 0; v < count; v++) p[v] = r[v] + (next / size) * p[v]
      size = next
    }
    for (let v = 0; v < count; v++) out[v * width + k] += x[v]
  }
  return out
}

/** A third of the triangles around each point. */
export function areas(p: ArrayLike<number>, triangles: number[][], count: number): Float64Array {
  const out = new Float64Array(count)
  for (const t of triangles) {
    const [a, b, c] = t.map((v) => v * 3), ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
    const third = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 6
    for (const v of t) out[v] += third
  }
  return out
}

type Point = ArrayLike<number>
/** The closest point of a triangle (Ericson, Real-Time Collision Detection, 5.1.5): shares of its corners. */
function closest(q: Point, a: Point, b: Point, c: Point): number[] {
  const dot = (x: number[], y: number[]) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2], from = (x: Point, y: Point) => [y[0] - x[0], y[1] - x[1], y[2] - x[2]]
  const ab = from(a, b), ac = from(a, c), ap = from(a, q), bp = from(b, q), cp = from(c, q)
  const d1 = dot(ab, ap), d2 = dot(ac, ap), d3 = dot(ab, bp), d4 = dot(ac, bp), d5 = dot(ab, cp), d6 = dot(ac, cp)
  const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4
  if (d1 <= 0 && d2 <= 0) return [1, 0, 0]
  if (d3 >= 0 && d4 <= d3) return [0, 1, 0]
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [1 - v, v, 0] }
  if (d6 >= 0 && d5 <= d6) return [0, 0, 1]
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const v = d2 / (d2 - d6); return [1 - v, 0, v] }
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const v = (d4 - d3) / (d4 - d3 + d5 - d6); return [0, 1 - v, v] }
  const n = 1 / (va + vb + vc)
  return [1 - (vb + vc) * n, vb * n, vc * n]
}

export interface Hit { triangle: number; shares: number[]; far: number }
/** Finds the closest triangle through a grid. */
export function finder(p: ArrayLike<number>, triangles: number[][], cell = 0.02) {
  const grid = new Map<number, number[]>(), key = (x: number, y: number, z: number) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512
  const at = (v: number) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]
  triangles.forEach((t, i) => {
    const c = t.map(at), lo = [0, 1, 2].map((k) => Math.floor(Math.min(...c.map((q) => q[k])) / cell)), hi = [0, 1, 2].map((k) => Math.floor(Math.max(...c.map((q) => q[k])) / cell))
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = key(x, y, z); (grid.get(k) ?? grid.set(k, []).get(k)!).push(i) }
  })
  return (q: number[], reach: number, ok: (triangle: number) => boolean = () => true): Hit | undefined => {
    const [cx, cy, cz] = q.map((v) => Math.floor(v / cell)), seen = new Set<number>(), rings = Math.ceil(reach / cell)
    let best: Hit | undefined
    for (let r = 0; r <= rings && !(best && best.far < (r - 1) * cell); r++) for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) {
      if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) !== r) continue
      for (const i of grid.get(key(cx + x, cy + y, cz + z)) ?? []) {
        if (seen.has(i)) continue
        seen.add(i)
        if (!ok(i)) continue
        const c = triangles[i].map(at), shares = closest(q, c[0], c[1], c[2]), far = Math.hypot(...[0, 1, 2].map((k) => shares[0] * c[0][k] + shares[1] * c[1][k] + shares[2] * c[2][k] - q[k]))
        if (far <= reach && (!best || far < best.far)) best = { triangle: i, shares, far }
      }
    }
    return best
  }
}
