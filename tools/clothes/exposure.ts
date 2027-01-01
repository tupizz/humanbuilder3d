/** Orthographic area of visible breakthroughs in mm² by azimuth, starting at +Z.
 * Clip each fabric triangle to the prism behind a skin face, then measure
 * visible skin to the nearest point on the outside of the garment.
 * This includes slivers with no skin vertex or face centre in them. */
import { Triangle, Vector3 } from 'three'
import type { Surface } from './ruler.ts'

export interface Exposure { area: number[]; mm: number; point: number[] }
const directions = Array.from({ length: 8 }, (_, i) => new Vector3(Math.sin(i * Math.PI / 4), 0, Math.cos(i * Math.PI / 4)))
const vertex = (s: Surface, i: number, out: Vector3) => out.fromArray(s.positions, s.indices[i] * 3)

// A ray through an opening can hit the opposite wall. Only count skin on
// the outside of its nearest panel. Neighbouring samples share candidates.
function distanceTo(s: Surface) {
  const faces: Triangle[] = []
  for (let t = 0; t < s.indices.length; t += 3) {
    const face = new Triangle()
    vertex(s, t, face.a)
    vertex(s, t + 1, face.b)
    vertex(s, t + 2, face.c)
    faces.push(face)
  }
  const bins = new Map<number, Triangle[]>(), size = 0.008
  const near = new Vector3(), normal = new Vector3()
  return (sample: Vector3, depth: number) => {
    const cell = (x: number) => Math.floor(x / size)
    const key = (cell(sample.y) * 1024 + cell(sample.x)) * 1024 + cell(sample.z)
    let list = bins.get(key)
    if (!list) {
      // The ray length bounds the distance here. Across the cell both
      // the query and its distance can change by at most one diagonal.
      const range = (depth + 2 * Math.sqrt(3) * size) ** 2
      list = faces.filter(f => f.closestPointToPoint(sample, near).distanceToSquared(sample) <= range)
      bins.set(key, list)
    }
    let distance = Infinity, outside = false
    for (const face of list) {
      const d = face.closestPointToPoint(sample, near).distanceToSquared(sample)
      if (d < distance) {
        distance = d
        outside = face.getNormal(normal).dot(near.sub(sample)) < 0
      }
    }
    return outside ? Math.sqrt(distance) * 1000 : 0
  }
}

// A horizontal ray can only meet faces in the same horizontal strip.
function shadows(surfaces: Surface[]) {
  const strips = new Map<number, number[]>()
  for (const [s, { positions: p, indices: ids }] of surfaces.entries()) {
    for (let t = 0; t < ids.length; t += 3) {
      const a = p[ids[t] * 3 + 1], b = p[ids[t + 1] * 3 + 1], c = p[ids[t + 2] * 3 + 1]
      for (let y = Math.floor(100 * Math.min(a, b, c)); y <= 100 * Math.max(a, b, c); y++) {
        if (!strips.has(y)) strips.set(y, [])
        strips.get(y)!.push(s, t)
      }
    }
  }
  const bins = new Map<number, number[]>()
  return ({ x, y, z }: Vector3, direction: Vector3) => {
    const { x: dx, z: dz } = direction
    const band = Math.floor(y * 100), column = Math.floor((x * dz - z * dx) * 50)
    const key = (band * 8 + directions.indexOf(direction)) * 1024 + column
    let list = bins.get(key)
    if (!list) {
      list = []
      const row = strips.get(band) ?? []
      for (let i = 0; i < row.length; i += 2) {
        const { positions: p, indices } = surfaces[row[i]], t = row[i + 1]
        const a = 3 * indices[t], b = 3 * indices[t + 1], c = 3 * indices[t + 2]
        const u = p[a] * dz - p[a + 2] * dx, v = p[b] * dz - p[b + 2] * dx, w = p[c] * dz - p[c + 2] * dx
        if (Math.min(u, v, w) * 50 <= column + 1 && Math.max(u, v, w) * 50 >= column) list.push(row[i], t)
      }
      bins.set(key, list)
    }
    for (let i = 0; i < list.length; i += 2) {
      const { positions: p, indices } = surfaces[list[i]], t = list[i + 1]
      const a = 3 * indices[t], b = 3 * indices[t + 1], c = 3 * indices[t + 2]
      const u = (p[a] - x) * dz - (p[a + 2] - z) * dx, v = (p[b] - x) * dz - (p[b + 2] - z) * dx, w = (p[c] - x) * dz - (p[c + 2] - z) * dx
      if ((u < 0 && v < 0 && w < 0) || (u > 0 && v > 0 && w > 0)) continue
      const A = p[a + 1] - y, B = p[b + 1] - y, C = p[c + 1] - y
      const m = v * C - w * B, n = w * A - u * C, o = u * B - v * A
      if ((m < 0 || n < 0 || o < 0) && (m > 0 || n > 0 || o > 0)) continue
      const depth = (k: number) => (p[k] - x) * dx + (p[k + 2] - z) * dz
      if ((m * depth(a) + n * depth(b) + o * depth(c)) / (m + n + o) > 1e-6) return true
    }
    return false
  }
}

function clip(poly: Vector3[], distance: (p: Vector3) => number) {
  const result: Vector3[] = []
  let a = poly.at(-1)!, da = distance(a)
  for (const b of poly) {
    const db = distance(b)
    if ((da > 0) !== (db > 0)) result.push(a.clone().lerp(b, da / (da - db)))
    if (db > 0) result.push(b)
    a = b
    da = db
  }
  return result
}

export function exposure(leg: Surface, cloth: Surface, others: Surface[]): Exposure {
  const result: Exposure = { area: directions.map(() => 0), mm: 0, point: [] }
  let blocked: ReturnType<typeof shadows> | undefined
  let nearest: ReturnType<typeof distanceTo> | undefined
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), u = new Vector3(), v = new Vector3()
  const p = new Vector3(), q = new Vector3(), r = new Vector3(), m = new Vector3(), d = new Vector3(), sample = new Vector3()
  // Only the local, outward-facing panel belongs to this leg. Exclude a
  // folded thigh touching the calf and the back of the opposite leg.
  const fabric = cloth.indices, bare = leg.indices, rest = cloth.rest
  const rows = new Map<number, number[]>()
  for (let i = 0; i < fabric.length; i += 3) {
    const y = rest[3 * fabric[i] + 1], z = rest[3 * fabric[i + 1] + 1], w = rest[3 * fabric[i + 2] + 1]
    for (let j = Math.floor(20 * Math.min(y, z, w)); j <= 20 * Math.max(y, z, w); j++) {
      if (!rows.has(j)) rows.set(j, [])
      rows.get(j)!.push(i)
    }
  }
  // Split only the part that sticks out. Each subtriangle carries its
  // actual projected area. Visibility is sampled at most 1 mm apart.
  function measure(x: Vector3, y: Vector3, z: Vector3) {
    const xy = x.distanceToSquared(y), yz = y.distanceToSquared(z), zx = z.distanceToSquared(x)
    if (Math.max(xy, yz, zx) > 1e-6) {
      const [l, h, other] = xy >= yz && xy >= zx ? [x, y, z] : yz >= zx ? [y, z, x] : [z, x, y]
      const mid = l.clone().lerp(h, 0.5)
      measure(l, mid, other)
      measure(mid, h, other)
      return
    }
    const area = Math.abs(d.subVectors(y, x).cross(u.subVectors(z, x)).dot(n)) * 5e5
    if (!area) return
    sample.copy(x).add(y).add(z).multiplyScalar(1 / 3)
    const depth = d.subVectors(a, sample).dot(n)
    sample.addScaledVector(n, depth)
    blocked ??= shadows([leg, cloth, ...others].filter((s, i, all) => !all.slice(i + 1).some(next => next.positions === s.positions)))
    let mm = 0
    for (let i = 0; i < 8; i++) {
      const cosine = n.dot(directions[i])
      if (cosine < 1e-9 || blocked(sample, directions[i])) continue
      if (!mm) {
        nearest ??= distanceTo(cloth)
        mm = nearest(sample, depth)
        if (!mm) return
        if (mm > result.mm) {
          result.mm = mm
          result.point = sample.toArray()
        }
      }
      result.area[i] += area * cosine
    }
  }
  const seen = new Int32Array(fabric.length).fill(-1)
  for (let t = 0; t < bare.length; t += 3) {
    const j = bare[t] * 3, k = bare[t + 1] * 3, l = bare[t + 2] * 3
    const lo = Math.min(leg.rest[j + 1], leg.rest[k + 1], leg.rest[l + 1]) - 0.05
    const hi = Math.max(leg.rest[j + 1], leg.rest[k + 1], leg.rest[l + 1]) + 0.05
    vertex(leg, t, a)
    vertex(leg, t + 1, b)
    vertex(leg, t + 2, c)
    n.crossVectors(u.subVectors(b, a), v.subVectors(c, a)).normalize()
    const x = (leg.rest[j] + leg.rest[k] + leg.rest[l]) / 3
    // Search the same 50 mm neighbourhood along the inward normal.
    const left = Math.min(a.x, b.x, c.x) - Math.max(0, n.x) * 0.05, right = Math.max(a.x, b.x, c.x) - Math.min(0, n.x) * 0.05
    const back = Math.min(a.z, b.z, c.z) - Math.max(0, n.z) * 0.05, front = Math.max(a.z, b.z, c.z) - Math.min(0, n.z) * 0.05
    for (let row = Math.floor(lo * 20); row <= hi * 20; row++) for (const i of rows.get(row) ?? []) {
      if (seen[i] === t || x * rest[3 * fabric[i]] < 0) continue
      seen[i] = t
      vertex(cloth, i, p)
      vertex(cloth, i + 1, q)
      vertex(cloth, i + 2, r)
      if (Math.min(p.x, q.x, r.x) > right || Math.max(p.x, q.x, r.x) < left ||
        Math.min(p.z, q.z, r.z) > front || Math.max(p.z, q.z, r.z) < back) continue
      const depth = (w: Vector3) => d.subVectors(a, w).dot(n)
      if (Math.max(depth(p), depth(q), depth(r)) <= 0 || Math.min(depth(p), depth(q), depth(r)) >= 0.05) continue
      m.crossVectors(u.subVectors(q, p), v.subVectors(r, p))
      if (m.dot(n) < 0.4 * m.length()) continue
      let poly = [p, q, r]
      for (const [s, e] of [[a, b], [b, c], [c, a]]) {
        v.crossVectors(n, u.subVectors(e, s))
        poly = clip(poly, w => v.dot(d.subVectors(w, s)))
        if (!poly.length) break
      }
      if (!poly.length) continue
      poly = clip(poly, depth)
      if (poly.length) poly = clip(poly, w => 0.05 - depth(w))
      for (let j = 2; j < poly.length; j++) measure(poly[0], poly[j - 1], poly[j])
    }
  }
  return result
}
