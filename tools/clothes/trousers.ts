/** Rulers for trousers that somebody wears, in any pose. Places on the cloth are named by where they lie at rest. */
import { at } from '../../src/clothes/drape.ts'
import { vertexNormals } from '../../src/person/part.ts'
import type { Dressed } from './clay.ts'

type Points = Float32Array
interface Worst { most: number; /** where it is, on the cloth at rest */ at: number[] }
/** the cloth without what is turned in, at rest */
interface Cloth { rest: Points; idx: Uint32Array; count: number; normals(p: Points): Points }
const cloth = ({ trousers: t }: Dressed): Cloth => {
  const idx = t.indices.subarray(0, t.outerIndices), count = t.outer
  return { rest: t.positions, idx, count, normals: (p) => vertexNormals(p.subarray(0, count * 3), idx) }
}
/** This near the seam between the legs one goes over into the other, metres. */
const BESIDE = 0.05
const place = (rest: Points, v: number) => [...rest.subarray(v * 3, v * 3 + 3)]
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/**
 * How much the cloth turns outwards again on its way down a leg, degrees: the way it runs over 3 cm above a point against the 3 cm below it. A hem of shorts, or a fold of fat drawn on the trousers, is such a turn.
 * Measured at the height of the knee joint and up to 15 cm above it, in front and at the sides. Behind the joint cloth goes in under a heavy thigh and out again over the calf, whoever wears it.
 */
export function turnOverKnee(d: Dressed, p: Points): Worst {
  const whole = cloth(d), { rest, count } = whole, n = whole.normals(p), seam = fromSeam(whole, d.trousers.leg), [, knee, behind] = d.f.rest[at('calf_l')], [low, high] = [knee - 0.02, knee + 0.15], own: number[] = []
  for (let v = 0; v < count; v++) if (rest[v * 3 + 1] > low - 0.06 && rest[v * 3 + 1] < high + 0.06) own.push(v)
  /** the cloth that hangs `by` metres above a point at rest */
  const above = (v: number, by: number) => {
    const X = rest[v * 3], Y = rest[v * 3 + 1] + by, Z = rest[v * 3 + 2], sum = [0, 0, 0]
    let all = 0
    for (const o of own) {
      const far = (rest[o * 3] - X) ** 2 + (rest[o * 3 + 1] - Y) ** 2 + (rest[o * 3 + 2] - Z) ** 2
      if (far > 0.025 ** 2 || rest[o * 3] * X < 0) continue
      const w = Math.exp(-far / 0.01 ** 2)
      all += w
      for (let k = 0; k < 3; k++) sum[k] += w * p[o * 3 + k]
    }
    return all > 0.2 ? sum.map((c) => c / all) : undefined
  }
  let worst: Worst = { most: 0, at: [] }
  for (const v of own) {
    if (rest[v * 3 + 1] < low || rest[v * 3 + 1] > high || rest[v * 3 + 2] < behind - 0.03 || seam[v] < BESIDE) continue
    const up = above(v, 0.03), here = above(v, 0), down = above(v, -0.03)
    if (!up || !here || !down) continue
    const out = n.subarray(v * 3, v * 3 + 3), way = (a: number[], b: number[]) => { const u = b.map((c, k) => c - a[k]); return dot(u, out) / Math.hypot(...u) }
    const deg = (2 * Math.asin(Math.max(-1, Math.min(1, (way(here, down) - way(up, here)) / 2))) * 180) / Math.PI
    if (deg > worst.most) worst = { most: deg, at: place(rest, v) }
  }
  return worst
}

/** How deep the seat is dented below the shirt, metres: how far a point lies inwards of the ring of cloth 4 to 6 cm around it. Flat cloth has no dent, and round cloth less than none. */
export function dentInSeat(d: Dressed, p: Points): Worst {
  const { rest, idx, count, normals } = cloth(d), n = normals(p), used = [...new Set(idx)], [low, high] = [d.trousers.fork - 0.12, d.relief.low + 0.02]
  let worst: Worst = { most: -Infinity, at: [] }
  for (const v of used) {
    const [X, Y, Z] = place(rest, v)
    // beside the seam, which lies in the cleft
    if (v >= count || Y < low || Y > high || Z > 0.02 || Math.abs(X) < 0.02) continue
    const out = n.subarray(v * 3, v * 3 + 3), a = Math.abs(out[1]) < 0.9 ? [out[2], 0, -out[0]] : [0, -out[2], out[1]], b = [out[1] * a[2] - out[2] * a[1], out[2] * a[0] - out[0] * a[2], out[0] * a[1] - out[1] * a[0]]
    // eight ways count alike, however many points lie there
    const ways = Array.from({ length: 8 }, () => ({ many: 0, sum: 0 }))
    for (const o of used) {
      const far = Math.hypot(rest[o * 3] - X, rest[o * 3 + 1] - Y, rest[o * 3 + 2] - Z)
      if (far < 0.04 || far > 0.06 || rest[o * 3] * X < 0) continue
      const to = [0, 1, 2].map((k) => p[o * 3 + k] - p[v * 3 + k]), way = ways[Math.floor((Math.atan2(dot(to, a), dot(to, b)) / Math.PI + 1) * 4) % 8]
      way.many++
      way.sum += dot(to, out)
    }
    const seen = ways.filter(({ many }) => many)
    if (seen.length < 6) continue
    const deep = seen.reduce((s, { sum, many }) => s + sum / many, 0) / seen.length
    if (deep > worst.most) worst = { most: deep, at: [X, Y, Z] }
  }
  return worst
}

/** Metres along the cloth at rest from the seam between the legs, where both are one piece. */
function fromSeam({ rest, idx, count }: Cloth, leg: Int8Array): Float32Array {
  const near: Map<number, number>[] = Array.from({ length: count }, () => new Map()), far = new Float32Array(count).fill(Infinity)
  idx.forEach((a, i) => { const b = idx[i % 3 === 2 ? i - 2 : i + 1], long = Math.hypot(...[0, 1, 2].map((k) => rest[a * 3 + k] - rest[b * 3 + k])); near[a].set(b, long); near[b].set(a, long) })
  let open = [...far.keys()].filter((v) => !leg[v])
  for (const v of open) far[v] = 0
  while (open.length) {
    const next: number[] = []
    for (const v of open) for (const [o, long] of near[v]) if (far[v] + long < far[o] - 1e-6) (far[o] = far[v] + long), next.push(o)
    open = next
  }
  return far
}
const CELL = 0.03
/** How deep the left leg of the trousers stands inside the right one at most, metres. */
export function legInLeg(d: Dressed, p: Points): Worst {
  const whole = cloth(d), { rest, idx, count } = whole, { leg } = d.trousers, n = whole.normals(p), seam = fromSeam(whole, leg), grid = new Map<string, number[]>()
  const cell = (c: number) => Math.floor(c / CELL), of = (t: number, k: number) => [0, 1, 2].map((c) => p[idx[t + c] * 3 + k])
  for (let t = 0; t < idx.length; t += 3) {
    if (![0, 1, 2].every((k) => leg[idx[t + k]] < 0 && seam[idx[t + k]] > BESIDE)) continue
    const [x, y, z] = [0, 1, 2].map((k) => { const own = of(t, k); return [cell(Math.min(...own)) - 1, cell(Math.max(...own)) + 1] })
    for (let i = x[0]; i <= x[1]; i++) for (let j = y[0]; j <= y[1]; j++) for (let k = z[0]; k <= z[1]; k++) { const name = `${i},${j},${k}`, list = grid.get(name); list ? list.push(t) : grid.set(name, [t]) }
  }
  let worst: Worst = { most: 0, at: [] }
  for (let v = 0; v < count; v++) {
    if (leg[v] <= 0 || seam[v] <= BESIDE) continue
    const q = p.subarray(v * 3, v * 3 + 3)
    let best = Infinity, out = 1
    for (const t of grid.get([...q].map(cell).join()) ?? []) {
      const [a, b, c] = [0, 1, 2].map((k) => idx[t + k] * 3), u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), w = [0, 1, 2].map((k) => p[c + k] - p[a + k]), e = [0, 1, 2].map((k) => q[k] - p[a + k])
      const uu = dot(u, u), ww = dot(w, w), uw = dot(u, w), eu = dot(e, u), ew = dot(e, w), D = uu * ww - uw * uw || 1e-20, clip = (x: number) => Math.min(1, Math.max(0, x))
      const take = (s: number, r: number) => {
        const off = e.map((c, k) => c - s * u[k] - r * w[k]), far = Math.hypot(...off)
        if (far < best) (best = far), (out = off.reduce((sum, x, k) => sum + x * ((1 - s - r) * n[a + k] + s * n[b + k] + r * n[c + k]), 0))
      }
      const s = (ww * eu - uw * ew) / D, r = (uu * ew - uw * eu) / D
      if (s >= 0 && r >= 0 && s + r <= 1) { take(s, r); continue }
      const over = clip((uu - uw + ew - eu) / (uu - 2 * uw + ww || 1e-20))
      take(clip(eu / (uu || 1e-20)), 0)
      take(0, clip(ew / (ww || 1e-20)))
      take(1 - over, over)
    }
    if (out < 0 && best > worst.most) worst = { most: best, at: place(rest, v) }
  }
  return worst
}

/** How much of the trousers shows in the middle of the shirt, square metres: patches with shirt all around them, summed over eight sides from which somebody may look. What shows past the hem touches something else as well. */
export function throughShirt(d: Dressed, shirt: Points, trousers: Points, middle: ArrayLike<number>): number {
  const STEP = 0.002, SIDE = 500, SHIRT = 1, TROUSERS = 2, spots = SIDE * SIDE
  let sum = 0
  for (let turn = 0; turn < 8; turn++) {
    const c = Math.cos((turn * Math.PI) / 4), s = Math.sin((turn * Math.PI) / 4), near = new Float32Array(spots).fill(-Infinity), what = new Uint8Array(spots)
    const draw = (p: Points, idx: ArrayLike<number>, name: number) => {
      for (let t = 0; t < idx.length; t += 3) {
        const [A, B, C] = [0, 1, 2].map((k) => { const v = idx[t + k] * 3, x = p[v] - middle[0], z = p[v + 2] - middle[2]; return [(x * c - z * s) / STEP + SIDE / 2, (p[v + 1] - middle[1]) / STEP + SIDE / 2, x * s + z * c] }), whole = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1])
        if (!whole) continue
        const from = (k: number) => Math.max(0, Math.ceil(Math.min(A[k], B[k], C[k]))), to = (k: number) => Math.min(SIDE - 1, Math.max(A[k], B[k], C[k]))
        for (let y = from(1); y <= to(1); y++) for (let x = from(0); x <= to(0); x++) {
          const b = ((x - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y - A[1])) / whole, e = ((B[0] - A[0]) * (y - A[1]) - (x - A[0]) * (B[1] - A[1])) / whole, far = A[2] + b * (B[2] - A[2]) + e * (C[2] - A[2]), at = y * SIDE + x
          if (b >= 0 && e >= 0 && b + e <= 1 && far > near[at]) (near[at] = far), (what[at] = name)
        }
      }
    }
    draw(shirt, d.shirt.indices.subarray(0, d.shirt.outerIndices), SHIRT)
    draw(trousers, d.worn, TROUSERS)
    for (let i = 0; i < spots; i++) {
      if (what[i] !== TROUSERS) continue
      const open = [i]
      let size = 0, amid = true
      what[i] = 3
      for (let v = open.pop(); v !== undefined; v = open.pop()) {
        size++
        for (const o of [v - 1, v + 1, v - SIDE, v + SIDE]) {
          if (what[o] === TROUSERS) (what[o] = 3), open.push(o)
          else if (what[o] !== SHIRT && what[o] !== 3) amid = false
        }
      }
      if (amid) sum += size * STEP * STEP
    }
  }
  return sum
}
