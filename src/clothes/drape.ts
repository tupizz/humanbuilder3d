/** What every garment shares: how cloth hangs round an axis, lies over the skin, ends in a hem and follows the bones. */
import { fair } from './edges.ts'
import { BONES } from '../body/skeleton.ts'
import type { JoinedPerson } from '../person/join.ts'
import { vertexNormals } from '../person/part.ts'
import type { Vec3 } from '../person/vec.ts'
import type { Anchor, Pattern } from './cut.ts'

export interface Body { joined: JoinedPerson; rest: Vec3[]; notch: number }

export const at = (name: string) => BONES.indexOf(name)
export const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
export const ARM = new Set(BONES.flatMap((n, i) => (/^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)/.test(n) ? [i] : [])))
export const HEAD = new Set(['neck_02', 'head', 'jaw', 'eye_l', 'eye_r'].map(at))
export const LEG = new Set(BONES.flatMap((n, i) => (/^(thigh|calf|foot|ball|hip_half)/.test(n) ? [i] : [])))

export const shareOf = (j: JoinedPerson, set: Set<number>) => Float32Array.from({ length: j.skinIndex.length / 4 }, (_, v) => {
  let w = 0
  for (let k = v * 4; k < v * 4 + 4; k++) if (set.has(j.skinIndex[k])) w += j.skinWeight[k]
  return w
})

export const NT = 72, NY = 56
/** Largest radius by direction and level round an axis, its convex outline, ease, and never inwards faster than `fall` on the way down. */
export function curtain(points: Float32Array, ease: (angle: number, level: number) => number, fall: number | ((level: number) => number), step: number): Float32Array {
  const body = new Float32Array(NT * NY)
  for (let i = 0; i < points.length; i += 3) {
    const k = points[i + 1] * NT + points[i]
    if (points[i + 2] > body[k]) body[k] = points[i + 2]
  }
  const dir = Array.from({ length: NT }, (_, i) => [Math.sin((i / NT) * 2 * Math.PI), Math.cos((i / NT) * 2 * Math.PI)]), out = new Float32Array(NT * NY)
  for (let l = NY - 1; l >= 0; l--) {
    const far = dir.map(([x, z]) => { let s = 0; for (let k = 0; k < NT; k++) s = Math.max(s, body[l * NT + k] * (dir[k][0] * x + dir[k][1] * z)); return s })
    for (let i = 0; i < NT; i++) {
      let r = 9
      for (let k = 0; k < NT; k++) { const c = dir[i][0] * dir[k][0] + dir[i][1] * dir[k][1]; if (c > 0.05) r = Math.min(r, far[k] / c) }
      r += ease(i / NT, l)
      out[l * NT + i] = l === NY - 1 ? r : Math.max(r, out[(l + 1) * NT + i] - (typeof fall === 'number' ? fall : fall(l)) * step)
    }
  }
  return out
}
/** Cloth goes straight over what is hollow between two places that carry it, one above the other: chest and hip, shoulder blade and seat. Its weight lets it sink in by `sink` of the hollow. */
export function spanned(map: Float32Array, sink: number): Float32Array {
  const out = map.slice(), at = (i: number, l: number) => map[l * NT + i]
  for (let i = 0; i < NT; i++) {
    // the places that carry it, from the hem up
    const on: number[] = []
    for (let l = 0; l < NY; l++) {
      while (on.length > 1) {
        const a = on[on.length - 2], b = on[on.length - 1]
        if ((at(i, b) - at(i, a)) * (l - a) > (at(i, l) - at(i, a)) * (b - a)) break
        on.pop()
      }
      on.push(l)
    }
    for (let k = 1; k < on.length; k++) for (let a = on[k - 1], b = on[k], l = a + 1; l < b; l++) { const line = at(i, a) + ((at(i, b) - at(i, a)) * (l - a)) / (b - a); out[l * NT + i] = line - sink * (line - at(i, l)) }
  }
  return out
}
/** The outline of a curtain without its corners: each direction takes the mean of those within 25 degrees. */
export const round = (map: Float32Array) => map.map((_, k) => { let s = 0, w = 0; for (let by = -5; by <= 5; by++) { const q = 6 - Math.abs(by); s += q * map[k - (k % NT) + ((k % NT) + by + NT) % NT]; w += q } return s / w })
export const read = (map: Float32Array, turn: number, level: number) => {
  const a = ((turn % 1) + 1) % 1 * NT, i = Math.floor(a), u = a - i, l = Math.min(NY - 1.001, Math.max(0, level)), j = Math.floor(l), w = l - j, q = (x: number, y: number) => map[y * NT + (x % NT)]
  return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - w) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * w
}


/** Points spread over the triangles whose three corners pass, as `to` files them: direction, level, radius. */
export function dots({ positions: p, indices }: JoinedPerson, keep: (v: number) => boolean, to: (x: number, y: number, z: number) => [turn: number, level: number, radius: number]): Float32Array {
  const out: number[] = []
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2]
    if (!keep(a) || !keep(b) || !keep(c)) continue
    for (let i = 0; i <= 5; i++) for (let j = 0; j <= 5 - i; j++) {
      const u = i / 5, w = j / 5, r = 1 - u - w, [turn, level, radius] = to(p[a * 3] * r + p[b * 3] * u + p[c * 3] * w, p[a * 3 + 1] * r + p[b * 3 + 1] * u + p[c * 3 + 1] * w, p[a * 3 + 2] * r + p[b * 3 + 2] * u + p[c * 3 + 2] * w), l = Math.round(level)
      if (l >= 0 && l < NY) out.push(((Math.round(turn * NT) % NT) + NT) % NT, l, radius)
    }
  }
  return Float32Array.from(out)
}
export const turnOf = (x: number, z: number) => Math.atan2(x, z) / (2 * Math.PI)

/**
 * One `Anchor` after another in flat lists: number `i` has the vertices and shares from `start[i]` up to `start[i + 1]`.
 * They go from a worker to the page as three arrays, where a list and a pair for every vertex would be copied one by one. The shares are as exact as they were worked out.
 */
export interface Anchors { start: Uint32Array; vertex: Uint16Array; share: Float64Array }
export function flat(anchors: Anchor[]): Anchors {
  const start = new Uint32Array(anchors.length + 1)
  anchors.forEach((a, i) => (start[i + 1] = start[i] + a.length))
  const vertex = new Uint16Array(start[anchors.length]), share = new Float64Array(vertex.length)
  let at = 0
  for (const a of anchors) for (const [v, w] of a) (vertex[at] = v), (share[at++] = w)
  return { start, vertex, share }
}
/** Reads them in their order: whose share it is, of which vertex, and how much. */
export function everyShare({ start, vertex, share }: Anchors, tell: (anchor: number, vertex: number, share: number) => void): void {
  for (let i = 0; i < start.length - 1; i++) for (let k = start[i]; k < start[i + 1]; k++) tell(i, vertex[k], share[k])
}

export interface Garment {
  hems?: number[][]
  positions: Float32Array
  indices: Uint32Array
  skinIndex: Uint16Array
  skinWeight: Float32Array
  /** 1 on the collar band */
  band: Uint8Array
  /** for each vertex, the body vertices whose folds it takes */
  from: Anchors
  /** for each turned-in vertex, from `outer` on, a point of the outer cloth and how far inside it lies */
  turnedIn: { on: Anchors; inward: Float32Array }
  /** body triangles that lie well inside */
  hidden: Uint8Array
  /** body vertices that the cloth covers */
  under: Uint8Array
  /** the vertices and indices before the hems were turned in */
  outer: number
  outerIndices: number
  /** metres to the nearest hem with a seam, at rest */
  fromEdge: Float32Array
  /** share of the arm at each vertex of the cloth */
  arm: Float32Array
}


/** Cloth stays this far off the skin it was cut from. */
export const GAP = 0.005

/** The skin under each vertex of a pattern, round between the corners of the body, and which way is out. */
export function under(pattern: Pattern, joined: JoinedPerson) {
  const n = pattern.anchors.length, skin = new Float32Array(n * 3), normal = new Float32Array(n * 3)
  pattern.anchors.forEach((a, i) => { for (const [v, w] of a) for (let k = 0; k < 3; k++) (skin[i * 3 + k] += w * joined.positions[v * 3 + k]), (normal[i * 3 + k] += w * joined.normals[v * 3 + k]) })
  for (let i = 0; i < n * 3; i += 3) { const l = Math.hypot(normal[i], normal[i + 1], normal[i + 2]); for (let k = 0; k < 3; k++) normal[i + k] /= l }
  pattern.anchors.forEach((anchor, i) => {
    const q = skin.subarray(i * 3, i * 3 + 3), m = normal.subarray(i * 3, i * 3 + 3), P = joined.positions, N = joined.normals
    let rise = 0
    for (const [v, w] of anchor) {
      const c = v * 3, off = (q[0] - P[c]) * N[c] + (q[1] - P[c + 1]) * N[c + 1] + (q[2] - P[c + 2]) * N[c + 2]
      rise -= w * off * (N[c] * m[0] + N[c + 1] * m[1] + N[c + 2] * m[2])
    }
    if (rise > 0) for (let k = 0; k < 3; k++) q[k] += rise * m[k]
  })
  return { skin, normal }
}
export const mean = (pattern: Pattern, share: Float32Array) => Float32Array.from(pattern.anchors, (a) => a.reduce((s, [v, w]) => s + w * share[v], 0))

export interface Hem { ring: number[]; rows: [along: number, inward: number][]; seamed?: boolean }
/** Double cloth laid over triangles of the pattern, this much proud of it, from one ring to another. */
export interface Overlay { triangles: number[]; seam: number[]; edge: number[]; proud: number }
/** Cloth turned in by 25 mm over a soft edge. */
export const HEM: Hem['rows'] = [[0.0014, 0.0008], [0.0016, 0.0026], [0, 0.0042], [-0.025, 0.0065]]

/** `goal` is where each vertex would hang by itself and `hold` how much it insists; at 1 it is taken at its word, skin or no skin. */
export function sew(pattern: Pattern, { joined }: Body, goal: Float32Array, hold: Float32Array, skin: Float32Array, normal: Float32Array, hems: Hem[], isBand: Uint8Array, boneOf: (bone: number, vertex: number) => number, side?: Float32Array, seams: number[][] = [], overlay?: Overlay, smoothHems = false): Garment {
  const { anchors, corners } = pattern, n = anchors.length, p = joined.positions, arm = mean(pattern, shareOf(joined, ARM))
  const near: Set<number>[] = Array.from({ length: n }, () => new Set())
  corners.forEach((a, i) => { const b = corners[i % 3 === 2 ? i - 2 : i + 1]; near[a].add(b); near[b].add(a) })

  // cloth is taut between what holds it: each vertex goes to the middle of its neighbours, but never into the skin
  const onEdge = new Map<number, [number, number]>(); for (const ring of [...hems.map((h) => h.ring), ...seams]) ring.forEach((v, i) => onEdge.set(v, [ring[(i + ring.length - 1) % ring.length], ring[(i + 1) % ring.length]]))
  const q = goal.slice(), next = goal.slice(), around = near.map((s, i) => onEdge.get(i) ?? [...s]), strip = new Set(seams.flat()), short = new Float32Array(n)
  for (let round = 0; round < 40; round++) {
    for (let i = 0; i < n; i++) {
      const list = around[i], many = list.length, at = i * 3, own = hold[i]
      let x = 0, y = 0, z = 0
      for (let j = 0; j < many; j++) { const o = list[j] * 3; x += q[o] / many; y += q[o + 1] / many; z += q[o + 2] / many }
      x = x * (1 - own) + goal[at] * own; y = y * (1 - own) + goal[at + 1] * own; z = z * (1 - own) + goal[at + 2] * own
      const lack = own === 1 ? 0 : Math.max(0, GAP - ((x - skin[at]) * normal[at] + (y - skin[at + 1]) * normal[at + 1] + (z - skin[at + 2]) * normal[at + 2]))
      const inside = strip.has(i) ? 0 : lack
      short[i] = lack
      next[at] = x + inside * normal[at]; next[at + 1] = y + inside * normal[at + 1]; next[at + 2] = z + inside * normal[at + 2]
      if (side && side[i] * next[i * 3] < 0.001) next[i * 3] = side[i] * 0.001 || next[i * 3]
    }
    // a strip of double cloth does not bend at every corner of the skin: what lifts one point lifts those beside it
    for (const ring of seams) {
      const beside = (list: number[], i: number) => [-2, -1, 0, 1, 2].map((by) => list[(i + by + list.length) % list.length])
      const most = ring.map((_, i) => Math.max(...beside(ring, i).map((v) => short[v])))
      ring.forEach((v, i) => { const lift = beside(most, i).reduce((s, x) => s + x / 5, 0); for (let k = 0; k < 3; k++) next[v * 3 + k] += lift * normal[v * 3 + k] })
    }
    q.set(next)
  }
  const edges = smoothHems ? [...hems.filter((h) => h.seamed).map((h) => h.ring), ...seams] : undefined
  if (edges) for (const ring of edges) fair(q, ring)
  const positions = [...q], from = anchors.slice(), on: Anchor[] = [], inwards: number[] = [], indices = corners.slice(), band = [...isBand], bones: Map<number, number>[] = anchors.map((a, i) => {
    const sum = new Map<number, number>()
    for (const [v, w] of a) for (let k = v * 4; k < v * 4 + 4; k++) { const b = boneOf(joined.skinIndex[k], i); sum.set(b, (sum.get(b) ?? 0) + w * joined.skinWeight[k]) }
    return sum
  })

  // hems turned in
  const facing = vertexNormals(q, Uint32Array.from(corners)), tris = corners.length / 3
  // the triangles at a ring, and those a hem turned in from it may lie on
  const nearby = (ring: number[]) => {
    const along = ring.reduce((s, v) => s + q[v * 3], 0) / ring.length, middle = Math.abs(along) > 0.03 ? along : 0, on = new Set(ring), touching: number[] = [], close: number[] = []
    for (let t = 0; t < tris; t++) {
      const i = corners[t * 3] * 3
      // never the other leg, which may touch
      if ([0, 1, 2].some((k) => q[corners[t * 3 + k] * 3] * middle < 0)) continue
      if (ring.some((v) => Math.abs(q[i] - q[v * 3]) + Math.abs(q[i + 1] - q[v * 3 + 1]) + Math.abs(q[i + 2] - q[v * 3 + 2]) < 0.14)) close.push(t)
      if (on.has(corners[t * 3]) || on.has(corners[t * 3 + 1]) || on.has(corners[t * 3 + 2])) touching.push(t)
    }
    return { touching, close }
  }
  /** Which way the cloth ends at each point of a ring; where points crowd they take the way of those beside them. */
  const outward = (ring: number[]) => {
    const beside = (i: number, by: number) => (i + by + ring.length) % ring.length
    let way = ring.map((v, i) => {
      const a = ring[beside(i, -1)], b = ring[beside(i, 1)], e = [0, 1, 2].map((k) => q[b * 3 + k] - q[a * 3 + k]), m = facing.subarray(v * 3, v * 3 + 3)
      return [e[1] * m[2] - e[2] * m[1], e[2] * m[0] - e[0] * m[2], e[0] * m[1] - e[1] * m[0]]
    })
    for (let round = 0; round < 8; round++) way = way.map((o, i) => { const sum = o.map((c, k) => way[beside(i, -1)][k] + 2 * c + way[beside(i, 1)][k]), l = Math.hypot(...sum) || 1; return round < 7 ? sum : sum.map((c) => c / l) })
    return way
  }
  const spot = (at: number[], { touching, close }: ReturnType<typeof nearby>, along: number, cuff?: number): Anchor => {
    let best = Infinity, found: Anchor = []
    for (const t of along > -0.003 ? touching : close) {
      const i = corners[t * 3] * 3
      if (Math.abs(q[i] - at[0]) + Math.abs(q[i + 1] - at[1]) + Math.abs(q[i + 2] - at[2]) > 0.09) continue
      // A triangle across the wrist can win on barycentric cost alone.
      // Stay on this side of the tube when turning a long cuff back in.
      if (cuff !== undefined && Math.hypot(q[i] - at[0], q[i + 1] - at[1], q[i + 2] - at[2]) > 0.03) continue
      const b = corners[t * 3 + 1] * 3, d = corners[t * 3 + 2] * 3
      const u0 = q[b] - q[i], u1 = q[b + 1] - q[i + 1], u2 = q[b + 2] - q[i + 2], w0 = q[d] - q[i], w1 = q[d + 1] - q[i + 1], w2 = q[d + 2] - q[i + 2], e0 = at[0] - q[i], e1 = at[1] - q[i + 1], e2 = at[2] - q[i + 2]
      const uu = u0 * u0 + u1 * u1 + u2 * u2, ww = w0 * w0 + w1 * w1 + w2 * w2, uw = u0 * w0 + u1 * w1 + u2 * w2, eu = e0 * u0 + e1 * u1 + e2 * u2, ew = e0 * w0 + e1 * w1 + e2 * w2, D = uu * ww - uw * uw
      if (D < 1e-14) continue
      const s = (ww * eu - uw * ew) / D, r = (uu * ew - uw * eu) / D, cost = Math.hypot(e0 - s * u0 - r * w0, e1 - s * u1 - r * w1, e2 - s * u2 - r * w2) + 0.3 * Math.max(0, -s, -r, s + r - 1)
      if (cost < best) (best = cost), (found = [[i / 3, 1 - s - r], [b / 3, s], [d / 3, r]])
    }
    return found.length || cuff === undefined ? found : [[cuff, 1]]
  }
  for (const { ring, rows } of hems) {
    let last = ring
    const edge = nearby(ring), out = outward(ring)
    for (const [along, inward] of rows) {
      const row = ring.map((v, i) => {
        const m = facing.subarray(v * 3, v * 3 + 3), at = [0, 1, 2].map((k) => q[v * 3 + k] + out[i][k] * along)
        for (let k = 0; k < 3; k++) positions.push(at[k] - m[k] * inward)
        from.push(from[v]); on.push(spot(at, edge, along, smoothHems && arm[v] > 0.7 ? v : undefined)); inwards.push(inward); bones.push(bones[v]); band.push(0)
        return from.length - 1
      })
      ring.forEach((_, i) => { const j = (i + 1) % ring.length; indices.push(last[j], last[i], row[i], last[j], row[i], row[j]) })
      last = row
    }
  }
  if (overlay) {
    const { triangles, seam, edge, proud } = overlay, over = new Map<number, number>()
    const add = (v: number, at: number[], onto: Anchor, inward: number) => { positions.push(...at.map((c, k) => c - inward * facing[v * 3 + k])); from.push(from[v]); on.push(onto); inwards.push(inward); bones.push(bones[v]); band.push(1); return from.length - 1 }
    const copy = (v: number) => { let i = over.get(v); if (i === undefined) over.set(v, (i = add(v, [...q.subarray(v * 3, v * 3 + 3)], [[v, 1]], -proud))); return i }
    for (const v of triangles) indices.push(copy(v))
    // round edges: down to the cloth at the seam, over and in at the neck
    for (const [ring, rows] of [[seam, [[0.0012, -proud * 0.75], [0.0016, -proud * 0.25], [0.0012, 0]]], [edge, [[0.0014, -proud * 0.7], [0.0018, -proud * 0.1], [0.0008, 0.0012], [-0.012, 0.0016]]]] as [number[], [number, number][]][]) {
      const rim = nearby(ring), out = outward(ring)
      let last = ring.map(copy)
      for (const [along, inward] of rows) {
        const row = ring.map((v, i) => {
          const at = [0, 1, 2].map((k) => q[v * 3 + k] + out[i][k] * along)
          return add(v, at, spot(at, rim, along), inward)
        })
        ring.forEach((_, i) => { const j = (i + 1) % ring.length; indices.push(last[j], last[i], row[i], last[j], row[i], row[j]) })
        last = row
      }
    }
  }
  const lines = hems.filter((h) => h.seamed).flatMap(({ ring }) => ring.map((v, j) => {
    const a = v * 3, b = ring[(j + 1) % ring.length] * 3, x = q[b] - q[a], y = q[b + 1] - q[a + 1], z = q[b + 2] - q[a + 2]
    return { a, x, y, z, long: x ** 2 + y ** 2 + z ** 2 }
  }))
  const fromEdge = Float32Array.from({ length: from.length }, (_, i) => {
    if (i >= n) return 0
    let best = 1
    for (const { a, x, y, z, long } of lines) {
      const u = q[i * 3] - q[a], v = q[i * 3 + 1] - q[a + 1], w = q[i * 3 + 2] - q[a + 2], t = Math.min(1, Math.max(0, (u * x + v * y + w * z) / long))
      best = Math.min(best, (u - t * x) ** 2 + (v - t * y) ** 2 + (w - t * z) ** 2)
    }
    return Math.sqrt(best)
  })
  const total = from.length, skinIndex = new Uint16Array(total * 4), skinWeight = new Float32Array(total * 4)
  bones.forEach((sum, i) => { const best = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), all = best.reduce((s, b) => s + b[1], 0); best.forEach(([b, w], k) => { skinIndex[i * 4 + k] = b; skinWeight[i * 4 + k] = w / all }) })

  // the skin more than 30 mm inside every hem and the neckline is not drawn
  const covered = new Float32Array(p.length / 3), border = [...hems.flatMap((h) => h.ring), ...(overlay?.edge ?? [])]
  const own = new Set<number>(); anchors.forEach((a) => { if (a.length === 1) own.add(a[0][0]) })
  const lowest = Math.min(...border.map((b) => q[b * 3 + 1]))
  for (const v of own) {
    // where thighs press on each other the skin of one stands in the cloth of the other, down to the hem
    const between = side && Math.abs(p[v * 3]) < 0.03 && p[v * 3 + 1] > lowest + 0.12 * Math.abs(p[v * 3])
    covered[v] = +(between || border.every((b) => (p[v * 3] - skin[b * 3]) ** 2 + (p[v * 3 + 1] - skin[b * 3 + 1]) ** 2 + (p[v * 3 + 2] - skin[b * 3 + 2]) ** 2 > 0.03 ** 2))
  }
  const hidden = Uint8Array.from({ length: joined.indices.length / 3 }, (_, t) => covered[joined.indices[t * 3]] && covered[joined.indices[t * 3 + 1]] && covered[joined.indices[t * 3 + 2]])
  return { hems: edges, positions: Float32Array.from(positions), indices: Uint32Array.from(indices), skinIndex, skinWeight, band: Uint8Array.from(band), from: flat(from), turnedIn: { on: flat(on), inward: Float32Array.from(inwards) }, hidden, under: Uint8Array.from(covered, (_, v) => +own.has(v)), outer: n, outerIndices: corners.length, fromEdge, arm }
}
