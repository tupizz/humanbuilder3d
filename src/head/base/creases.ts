/** Where skin lies in a tight crease, its two sides go along with a control of the face as one: what moves them apart would turn skin over. */
import { scale, type V3 } from '../math.ts'
import type { Base } from './face.ts'

/** The skin of the head as triangles, three points each, and which two of them meet at each edge. */
interface Mesh { corners: Uint32Array; edges: Uint32Array; /** edges whose triangles have this point */ around: number[][]; /** the points next to it */ beside: number[][]; /** the points a control is measured by */ held: Uint8Array }
const meshes = new WeakMap<Base, Mesh>()

function meshOf(base: Base): Mesh {
  const known = meshes.get(base)
  if (known) return known
  const { vertices, indices } = base.surfaces.skin, corners = indices.map((i) => vertices[i]), count = base.tables.zone.data.length
  const first = new Map<number, number>(), edges: number[] = [], around: number[][] = Array.from({ length: count }, () => []), beside: number[][] = Array.from({ length: count }, () => [])
  for (let t = 0; t < corners.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = corners[t + k], b = corners[t + ((k + 1) % 3)], key = Math.min(a, b) * count + Math.max(a, b), other = first.get(key)
    if (other === undefined) {
      first.set(key, t)
      beside[a].push(b)
      beside[b].push(a)
      continue
    }
    for (const v of new Set([...corners.subarray(other, other + 3), ...corners.subarray(t, t + 3)])) around[v].push(edges.length / 2)
    edges.push(other, t)
  }
  const held = new Uint8Array(count)
  for (const v of base.tables.lines.data) held[v] = 1
  base.tables.marks.data.forEach((v, i) => { if (base.tables.markWeights.data[i]) held[v] = 1 })
  const mesh = { corners, edges: Uint32Array.from(edges), around, beside, held }
  meshes.set(base, mesh)
  return mesh
}

/** One expression: on the head without the controls, and with them but for how far they move its points. `finish` is what the lids do after that. */
export interface Face { before: Float32Array; rest: Float32Array; finish?: (now: Float32Array) => void }

/** The way each triangle faces without the controls, as far as it is known. */
interface Was { was: Float32Array; known: Uint8Array }

/** Metres that the points of a triangle move apart before it is looked at. */
const APART = 1e-5
/** How often what still folds is looked for. Each time the skin that goes along with the fold reaches one point further. */
const PASSES = 20
/** In the first of these passes the points that a control is measured by stay where it puts them. Later, in every other one, they give way by no more than `GIVES` metres in all. */
const HOLDS = 4
const GIVES = 0.0001
/** Of the way to where the fold would go as one piece, this much is made in one pass: skin is moved no more than it takes. */
const EASE = 0.7

/**
 * `by` is how far the controls move each point of a head. Where skin folds over that does not without them, in any of the faces, the fold is carried along as one piece, and the skin round it makes up the difference.
 * The first of the faces counts most: what a later one asks for is undone if it folds the first.
 */
export function keepCreases(base: Base, by: Float32Array, faces: Face[]): void {
  const { corners, edges, around, beside, held } = meshOf(base), normals = new Float32Array(corners.length), seen = new Int32Array(corners.length), gave = new Float32Array(by.length), now = new Float32Array(by.length)
  let stamp = 0
  const normal = (out: Float32Array, t: number, all: Float32Array) => {
    const a = corners[t] * 3, b = corners[t + 1] * 3, c = corners[t + 2] * 3
    const ux = all[b] - all[a], uy = all[b + 1] - all[a + 1], uz = all[b + 2] - all[a + 2], vx = all[c] - all[a], vy = all[c + 1] - all[a + 1], vz = all[c + 2] - all[a + 2]
    out[t] = uy * vz - uz * vy
    out[t + 1] = uz * vx - ux * vz
    out[t + 2] = ux * vy - uy * vx
  }
  const folds = (s: number, t: number, n: Float32Array) => n[s] * n[t] + n[s + 1] * n[t + 1] + n[s + 2] * n[t + 2] < 0
  /** those of the edges that only fold with the controls, or have a triangle that the controls turned over */
  const turned = (look: ArrayLike<number>, { was, known }: Was, before: Float32Array, now: Float32Array) => {
    const bad: number[] = []
    stamp++
    for (let i = 0; i < look.length; i++) {
      const s = edges[look[i] * 2], t = edges[look[i] * 2 + 1]
      for (let o = s, both = 0; both < 2; both++, o = t) if (seen[o] !== stamp && seen[o] !== -stamp) {
        normal(normals, o, now)
        if (!known[o]) known[o] = 1, normal(was, o, before)
        seen[o] = normals[o] * was[o] + normals[o + 1] * was[o + 1] + normals[o + 2] * was[o + 2] < 0 ? -stamp : stamp
      }
      if (seen[s] < 0 || seen[t] < 0 || (folds(s, t, normals) && !folds(s, t, was))) bad.push(look[i])
    }
    return bad
  }
  /** Carries the skin of these edges along as one piece, each fold by itself. */
  const join = (bad: number[], before: Float32Array, now: Float32Array, reach: number, hold: boolean, again: Set<number>) => {
    const left = new Set(bad)
    for (const start of bad) {
      if (!left.delete(start)) continue
      const fold = new Map<number, number>(), queue = [start], leads: number[] = [], mean: V3 = [0, 0, 0]
      let weight = 0
      for (let e = queue.pop(); e !== undefined; e = queue.pop()) for (const t of [edges[e * 2], edges[e * 2 + 1]]) for (let c = 0; c < 3; c++) {
        const v = corners[t + c]
        if (fold.has(v)) continue
        fold.set(v, 0)
        if (held[v]) leads.push(v)
        for (const o of around[v]) if (left.delete(o)) queue.push(o)
      }
      const goes = (v: number, k: number) => now[v * 3 + k] - before[v * 3 + k]
      for (const v of fold.keys()) {
        const more = held[v] ? 4 : 1
        weight += more
        for (let k = 0; k < 3; k++) mean[k] += more * goes(v, k)
      }
      for (let k = 0; k < 3; k++) mean[k] /= weight
      /** Skin goes along with the held points of its fold, and with the nearest of them most. */
      const along = (v: number): V3 => {
        if (!hold || !leads.length) return mean
        const to: V3 = [0, 0, 0]
        let all = 0
        for (const lead of leads) {
          const near = 1 / ((before[v * 3] - before[lead * 3]) ** 2 + (before[v * 3 + 1] - before[lead * 3 + 1]) ** 2 + (before[v * 3 + 2] - before[lead * 3 + 2]) ** 2 + 1e-9)
          all += near
          for (let k = 0; k < 3; k++) to[k] += near * goes(lead, k)
        }
        return scale(to, 1 / all)
      }
      for (const [v, ring] of fold) if (ring < reach) for (const o of beside[v]) if (!fold.has(o)) fold.set(o, ring + 1)
      for (const [v, ring] of fold) if (!hold || !held[v]) {
        const to = along(v), step = to.map((n, k) => EASE * (1 - ring / (reach + 1)) * (n - goes(v, k)))
        if (held[v]) {
          const all = step.map((n, k) => n + gave[v * 3 + k]), part = Math.min(1, GIVES / Math.hypot(...all))
          all.forEach((n, k) => { step[k] = n * part - gave[v * 3 + k]; gave[v * 3 + k] = n * part })
        }
        for (let k = 0; k < 3; k++) {
          const more = step[k]
          by[v * 3 + k] += more
          now[v * 3 + k] += more
        }
        for (const e of around[v]) again.add(e)
      }
    }
  }
  // Skin that goes along as a whole folds no other way than before.
  const lookOf = (before: Float32Array, now: Float32Array) => {
    const bends = new Uint8Array(corners.length), look: number[] = [], goes = new Float64Array(now.length)
    for (let n = 0; n < goes.length; n++) goes[n] = now[n] - before[n]
    for (let t = 0; t < corners.length; t += 3) {
      const a = corners[t] * 3, b = corners[t + 1] * 3, c = corners[t + 2] * 3, x = goes[a], y = goes[a + 1], z = goes[a + 2]
      if (Math.abs(goes[b] - x) > APART || Math.abs(goes[c] - x) > APART || Math.abs(goes[b + 1] - y) > APART || Math.abs(goes[c + 1] - y) > APART || Math.abs(goes[b + 2] - z) > APART || Math.abs(goes[c + 2] - z) > APART) bends[t] = 1
    }
    for (let e = 0; e < edges.length / 2; e++) if (bends[edges[e * 2]] || bends[edges[e * 2 + 1]]) look.push(e)
    return look
  }
  // Most triangles are never asked about, so the way one faces without the controls is found when it is.
  const rested = faces.map((): Was => ({ was: new Float32Array(corners.length), known: new Uint8Array(corners.length) })).reverse()
  let look: number[] | undefined
  for (let pass = 0; pass < PASSES; pass++) {
    const again = new Set<number>()
    for (const [i, { before, rest, finish }] of [...faces].reverse().entries()) {
      // In the last passes the later faces are left out one by one, so that none of them undoes the first.
      if (faces.length - i > PASSES - pass) continue
      for (let n = 0; n < now.length; n++) now[n] = rest[n] + by[n]
      finish?.(now)
      const bad = turned(look ?? lookOf(before, now), rested[i], before, now)
      if (bad.length) join(bad, before, now, 1 + pass % HOLDS, pass < HOLDS || pass % 2 === 1, again)
    }
    if (!again.size) return
    look = [...again]
  }
}
