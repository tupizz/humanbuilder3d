/**
 * The shoulder with the arm raised, solved instead of blended. Skin between ribs and mid upper arm is an elastic
 * sheet round a fixed volume: every patch keeps its shape and turns little against its neighbours, the ribs and
 * the arm hold the two ends, and what the sheet loses on top it gains in thickness.
 * (As-rigid-as-possible surface with smooth rotations, on the cage; the subdivision carries it to the skin.)
 */
import { length, sub, type Vec3 } from '../person/vec.ts'
import { vertexNormals } from '../person/part.ts'
import { ordering } from './fair.ts'

export interface Sheet {
  /** cage vertices that may move, then those that only hold them */
  free: number[]
  /** place of a cage vertex among the free ones, or -1 */
  index: Int32Array
  /** neighbours of free vertex i are `to[from[i]]` up to `to[from[i + 1]]`, with weight and rest edge */
  from: Int32Array
  to: Int32Array
  w: Float64Array
  e: Float64Array
  /** how firmly each free vertex follows its bones */
  hold: Float64Array
  /** Cholesky factor of the solve, kept as a band: entry (i, j) at i * wide + i - j */
  factor: Float64Array
  wide: number
  /** every triangle with a corner that may move */
  triangles: Int32Array
}

const HARD = 1e4
/** how much a patch resists turning against its neighbours */
const BEND = 0.4
/** short edges are stiffer by this power of their length, so a strain spreads evenly */
const STIFF = 1.7
const ROUNDS = 60
/** longest an edge may get against its rest, a little under the 2.5 that shows */
const STRETCH = 2
const UNFOLD = 25
/** the arm and the ribs keep this far apart, and only look for each other this near */
const GAP = 0.002, REACH = 0.045
/** cosine between neighbouring triangles under which the skin counts as folded */
const FOLDED = -0.1

export function sheet(count: number, at: (v: number) => Vec3, faces: number[][], firm: (v: number) => number): Sheet {
  const index = new Map<number, number>(), free: number[] = []
  for (const f of faces) for (const v of f) if (!index.has(v) && firm(v) < HARD) index.set(v, free.push(v) - 1)
  const pairs = new Map<number, Map<number, number>>()
  const link = (a: number, b: number, w: number) => {
    if (!pairs.has(a)) pairs.set(a, new Map())
    pairs.get(a)!.set(b, (pairs.get(a)!.get(b) ?? 0) + w)
  }
  const touched = faces.filter((f) => f.some((v) => index.has(v)))
  for (const f of touched) {
    f.forEach((a, i) => {
      for (let k = i + 1; k < f.length; k++) {
        const b = f[k], side = k - i === 1 || k - i === f.length - 1
        // short edges are stiffer, so a strain spreads evenly
        const w = (side ? 0.5 : 0.35) * Math.min(4, (0.02 / length(sub(at(a), at(b)))) ** STIFF)
        link(a, b, w)
        link(b, a, w)
      }
    })
  }
  const order = ordering(free, Object.assign([], Object.fromEntries([...pairs].map(([v, to]) => [v, [...to.keys()]]))))
  free.splice(0, free.length, ...order)
  free.forEach((v, i) => index.set(v, i))
  const near = free.map((v) => [...pairs.get(v)!].map(([u, w]) => ({ v: u, w })))
  const n = free.length
  const hold = Float64Array.from(free, firm)
  let band = 0
  near.forEach((list, i) => { for (const { v } of list) band = Math.max(band, i - (index.get(v) ?? i)) })
  const wide = band + 1
  const A = new Float64Array(n * wide)
  near.forEach((list, i) => {
    A[i * wide] += hold[i]
    for (const { v, w } of list) {
      A[i * wide] += 2 * w
      const j = index.get(v)
      if (j !== undefined && j < i) A[i * wide + i - j] -= 2 * w
    }
  })
  for (let i = 0; i < n; i++) {
    for (let j = Math.max(0, i - band); j <= i; j++) {
      let s = A[i * wide + i - j]
      for (let k = Math.max(0, i - band); k < j; k++) s -= A[i * wide + i - k] * A[j * wide + j - k]
      A[i * wide + i - j] = i === j ? Math.sqrt(s) : s / A[j * wide]
    }
  }
  const from = new Int32Array(n + 1), flat = near.flat()
  near.forEach((list, i) => (from[i + 1] = from[i] + list.length))
  return {
    free, hold, factor: A, wide, from,
    index: Int32Array.from({ length: count }, (_, v) => index.get(v) ?? -1),
    to: Int32Array.from(flat, (l) => l.v),
    w: Float64Array.from(flat, (l) => l.w),
    e: Float64Array.from(near.flatMap((list, i) => list.flatMap(({ v }) => sub(at(free[i]), at(v))))),
    triangles: Int32Array.from(touched.flatMap((f) => f.slice(2).flatMap((v, k) => [f[0], f[k + 1], v]))),
  }
}

/** Turns the rotation at T[o..] (columns) to the one nearest to M (Mueller et al. 2016). */
function nearestRotation(M: Float64Array, T: Float64Array, o: number) {
  for (let k = 0; k < 6; k++) {
    let x = 0, y = 0, z = 0, d = 1e-12
    for (let c = 0; c < 9; c += 3) {
      const a = T[o + c], b = T[o + c + 1], e = T[o + c + 2]
      x += b * M[c + 2] - e * M[c + 1]
      y += e * M[c] - a * M[c + 2]
      z += a * M[c + 1] - b * M[c]
      d += a * M[c] + b * M[c + 1] + e * M[c + 2]
    }
    x /= Math.abs(d), y /= Math.abs(d), z /= Math.abs(d)
    const angle = Math.hypot(x, y, z)
    if (angle < 1e-5) return
    x /= angle, y /= angle, z /= angle
    const s = Math.sin(angle), c1 = Math.cos(angle)
    for (let c = 0; c < 9; c += 3) {
      const a = T[o + c], b = T[o + c + 1], e = T[o + c + 2], along = (x * a + y * b + z * e) * (1 - c1)
      T[o + c] = a * c1 + (y * e - z * b) * s + x * along
      T[o + c + 1] = b * c1 + (z * a - x * e) * s + y * along
      T[o + c + 2] = e * c1 + (x * b - y * a) * s + z * along
    }
  }
}

/** Where the search begins, one entry for each free vertex; a turn is a rotation matrix by columns. */
export interface Start { positions: Float64Array; turns: Float64Array }

/** `posed` holds every cage vertex as plain skinning leaves it. The moving faces close off the volume `wanted`. */
export function solve(s: Sheet, posed: Float64Array, start: Start, wanted: number): Start {
  const { free, factor, wide, hold, from, to, w, e } = s
  const n = free.length
  const p = posed.slice(), turns = start.turns.slice()
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) p[free[i] * 3 + c] = start.positions[i * 3 + c]
  let pressure = 0
  const M = new Float64Array(9), b = new Float64Array(n * 3), push = new Float64Array(n * 3), normal = new Float64Array(p.length)
  const substitute = (b: Float64Array) => {
    for (let i = 0; i < n; i++) {
      const first = Math.max(0, i - wide + 1), row = i * wide + i
      let x = b[i * 3], y = b[i * 3 + 1], z = b[i * 3 + 2]
      for (let k = first; k < i; k++) {
        const f = factor[row - k]
        x -= f * b[k * 3], y -= f * b[k * 3 + 1], z -= f * b[k * 3 + 2]
      }
      const d = factor[i * wide]
      b[i * 3] = x / d, b[i * 3 + 1] = y / d, b[i * 3 + 2] = z / d
    }
    for (let i = n - 1; i >= 0; i--) {
      const first = Math.max(0, i - wide + 1), row = i * wide + i, d = factor[i * wide]
      const x = (b[i * 3] /= d), y = (b[i * 3 + 1] /= d), z = (b[i * 3 + 2] /= d)
      for (let k = first; k < i; k++) {
        const f = factor[row - k]
        b[k * 3] -= f * x, b[k * 3 + 1] -= f * y, b[k * 3 + 2] -= f * z
      }
    }
  }
  for (let round = 0; round < ROUNDS; round++) {
    for (let i = 0; i < n; i++) {
      M.fill(0)
      const v = free[i] * 3
      for (let l = from[i]; l < from[i + 1]; l++) {
        const u = to[l] * 3, j = s.index[to[l]]
        for (let r = 0; r < 3; r++) {
          const d = w[l] * (p[v + r] - p[u + r])
          M[r] += d * e[l * 3], M[3 + r] += d * e[l * 3 + 1], M[6 + r] += d * e[l * 3 + 2]
        }
        if (j < 0) continue
        const k = BEND * w[l] * 6 * (e[l * 3] ** 2 + e[l * 3 + 1] ** 2 + e[l * 3 + 2] ** 2)
        for (let r = 0; r < 9; r++) M[r] += k * turns[j * 9 + r]
      }
      nearestRotation(M, turns, i * 9)
    }
    normal.fill(0)
    let six = 0
    const t = s.triangles
    for (let f = 0; f < t.length; f += 3) {
      const A = t[f] * 3, B = t[f + 1] * 3, C = t[f + 2] * 3
      const ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2]
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
      six += p[A] * x + p[A + 1] * y + p[A + 2] * z
      normal[A] += x, normal[A + 1] += y, normal[A + 2] += z
      normal[B] += x, normal[B + 1] += y, normal[B + 2] += z
      normal[C] += x, normal[C + 1] += y, normal[C + 2] += z
    }
    // how much volume one unit of pressure gives, by solving for it
    for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) push[i * 3 + r] = normal[free[i] * 3 + r] / 6
    substitute(push)
    let give = 0
    for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) give += (normal[free[i] * 3 + r] / 6) * push[i * 3 + r]
    pressure += (0.6 * (wanted - six / 6)) / give
    for (let i = 0; i < n; i++) {
      const v = free[i] * 3
      for (let r = 0; r < 3; r++) b[i * 3 + r] = hold[i] * posed[v + r] + (pressure * normal[v + r]) / 6
      for (let l = from[i]; l < from[i + 1]; l++) {
        const j = s.index[to[l]], a = i * 9, o = (j < 0 ? i : j) * 9
        for (let r = 0; r < 3; r++) {
          b[i * 3 + r] += w[l] * ((turns[a + r] + turns[o + r]) * e[l * 3] + (turns[a + 3 + r] + turns[o + 3 + r]) * e[l * 3 + 1] + (turns[a + 6 + r] + turns[o + 6 + r]) * e[l * 3 + 2])
          if (j < 0) b[i * 3 + r] += 2 * w[l] * p[to[l] * 3 + r]
        }
      }
    }
    substitute(b)
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) p[free[i] * 3 + c] = b[i * 3 + c]
  }
  return { positions: b, turns }
}

/** Rounds the free vertices off towards their neighbours, each by its own `pull`. */
export function soften(s: Sheet, positions: Float64Array, pull: number[], rounds: number): Float64Array {
  let p = positions
  for (let round = 0; round < rounds; round++) {
    const next = p.slice()
    pull.forEach((much, i) => {
      const a = s.from[i], b = s.from[i + 1]
      if (much < 0.02 || s.to.subarray(a, b).some((u) => s.index[u] < 0)) return
      for (let c = 0; c < 3; c++) {
        let sum = 0
        for (let l = a; l < b; l++) sum += p[s.index[s.to[l]] * 3 + c]
        next[i * 3 + c] += much * (sum / (b - a) - p[i * 3 + c])
      }
    })
    p = next
  }
  return p
}

/** Smooths `p` where neighbouring triangles fold onto each other, until none does. */
export function unfold(p: Float32Array, triangles: Uint32Array, edges: Uint32Array, near: Uint32Array[]) {
  const normal = new Float32Array(triangles.length)
  const pull = new Map<number, number>()
  for (let round = 0; round < UNFOLD; round++) {
    for (let t = 0; t < triangles.length; t += 3) {
      const a = triangles[t] * 3, b = triangles[t + 1] * 3, c = triangles[t + 2] * 3
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1
      normal[t] = x / l, normal[t + 1] = y / l, normal[t + 2] = z / l
    }
    pull.clear()
    for (let e = 0; e < edges.length; e += 2) {
      const a = edges[e], b = edges[e + 1]
      if (normal[a] * normal[b] + normal[a + 1] * normal[b + 1] + normal[a + 2] * normal[b + 2] > FOLDED) continue
      for (const t of [a, b]) for (let k = 0; k < 3; k++) {
        const v = triangles[t + k]
        pull.set(v, 0.5)
        for (const u of near[v]) if (!pull.has(u)) pull.set(u, 0.2)
      }
    }
    if (!pull.size) return
    const next: number[] = []
    for (const [v, much] of pull) for (let c = 0; c < 3; c++) {
      let sum = 0
      for (const u of near[v]) sum += p[u * 3 + c]
      next.push(p[v * 3 + c] + much * (sum / near[v].length - p[v * 3 + c]))
    }
    let i = 0
    for (const v of pull.keys()) for (let c = 0; c < 3; c++) p[v * 3 + c] = next[i++]
  }
}

/** Pulls the ends of every edge stretched past `STRETCH` together, so the skin round it gives way too. */
export function relieve(p: Float32Array, rest: Float32Array, triangles: Uint32Array) {
  const longest = (a: number, b: number) => STRETCH * Math.max(0.004, Math.hypot(rest[a] - rest[b], rest[a + 1] - rest[b + 1], rest[a + 2] - rest[b + 2]))
  for (let round = 0; round < 40; round++) {
    let over = 0
    for (let t = 0; t < triangles.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = triangles[t + k] * 3, b = triangles[t + ((k + 1) % 3)] * 3
      const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2]
      const l = Math.hypot(x, y, z), most = longest(a, b)
      if (l <= most) continue
      over++
      const s = (0.5 * (l - most)) / l
      p[a] += s * x, p[a + 1] += s * y, p[a + 2] += s * z
      p[b] -= s * x, p[b + 1] -= s * y, p[b + 2] -= s * z
    }
    if (!over) return
  }
}

/** Where the arm would sink into the ribs, each gives way by half and the skin next to it follows a little. */
export function press(p: Float32Array, arm: number[], ribs: number[], indices: Uint32Array, near: Uint32Array[]) {
  for (let round = 0; round < 25; round++) {
    const out = vertexNormals(p, indices), push = new Map<number, Vec3>()
    for (const v of arm) {
      let best = -1, close = REACH ** 2
      for (const u of ribs) {
        const d = (p[v * 3] - p[u * 3]) ** 2 + (p[v * 3 + 1] - p[u * 3 + 1]) ** 2 + (p[v * 3 + 2] - p[u * 3 + 2]) ** 2
        if (d < close) (close = d), (best = u)
      }
      if (best < 0) continue
      const n: Vec3 = [out[best * 3], out[best * 3 + 1], out[best * 3 + 2]]
      const deep = GAP - (p[v * 3] - p[best * 3]) * n[0] - (p[v * 3 + 1] - p[best * 3 + 1]) * n[1] - (p[v * 3 + 2] - p[best * 3 + 2]) * n[2]
      // skin that turns with the ribs is their own, only skin that faces them can sink in
      if (deep <= 0 || out[v * 3] * n[0] + out[v * 3 + 1] * n[1] + out[v * 3 + 2] * n[2] > 0) continue
      push.set(v, [n[0] * deep * 0.5, n[1] * deep * 0.5, n[2] * deep * 0.5])
      const old = push.get(best)
      if (!old || Math.hypot(...old) < deep * 0.5) push.set(best, [-n[0] * deep * 0.5, -n[1] * deep * 0.5, -n[2] * deep * 0.5])
    }
    if (!push.size) return
    const follow = new Map<number, Vec3>()
    for (const v of push.keys()) for (const u of near[v]) {
      if (push.has(u) || follow.has(u)) continue
      const sum: Vec3 = [0, 0, 0]
      for (const w of near[u]) push.get(w)?.forEach((x, c) => (sum[c] += x / near[u].length))
      follow.set(u, sum)
    }
    for (const [v, d] of [...push, ...follow]) for (let c = 0; c < 3; c++) p[v * 3 + c] += d[c]
  }
}
