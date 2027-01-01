/** Measure the other failure mode of a collision fix: daylight inside the shoe.
 * Use the drawn rim, including each foot, and the actual triangles of the shin.
 * The outer edge includes the thickness of the collar, even on a perfect fit. */
import { Triangle, Vector3 } from 'three'
import { LAST_SHAPE, level, SHOE_VERTICES } from '../../src/body/shoe.ts'
import { bone } from '../../src/body/skeleton.ts'
import { upperRows } from '../../src/clothes/footwear.ts'
import type { Surface } from './ruler.ts'

export interface Opening { gap: number; back: number; flips: number; stretch: number }
const { collar, ring } = LAST_SHAPE

export function opening(leg: Surface, shoe: Surface, kind: 'plain' | 'trainer' | 'boot', matrices: Float64Array): Opening {
  const plain = kind === 'plain', rows = upperRows(kind === 'boot')
  const first = plain ? leg.positions.length / 3 - 2 * SHOE_VERTICES : 0
  const count = (shoe.positions.length / 3 - first) / 2
  const rim = new Set<number>()
  for (const v of shoe.indices) {
    const k = (v - first) % count
    if (plain ? Math.floor(k / ring) === collar : k < rows * ring && k % rows === rows - 3) rim.add(v)
  }
  const p = new Vector3(), q = new Vector3(), tri = new Triangle()
  let sum = 0, back = 0, rear = 0
  for (const v of rim) {
    p.fromArray(shoe.positions, 3 * v)
    const y = shoe.rest[v * 3 + 1], x = shoe.rest[v * 3]
    let d = Infinity
    for (let t = 0; t < leg.indices.length; t += 3) {
      const a = leg.indices[t] * 3
      if (leg.rest[a] * x < 0 || Math.abs(leg.rest[a + 1] - y) > 0.12) continue
      tri.a.fromArray(leg.positions, a)
      tri.b.fromArray(leg.positions, leg.indices[t + 1] * 3)
      tri.c.fromArray(leg.positions, leg.indices[t + 2] * 3)
      d = Math.min(d, tri.closestPointToPoint(p, q).distanceToSquared(p))
    }
    sum += Math.sqrt(d)
    if (shoe.rest[v * 3 + 2] < -0.02) {
      back += Math.sqrt(d)
      rear++
    }
  }
  if (!rim.size || !rear || !Number.isFinite(sum)) throw new Error('Missing opening or leg')
  let flips = 0, stretch = 1
  // Remove rigid foot motion before comparing triangle normals. The
  // sole, laces, lining and tongue are not part of the heel counter.
  if (kind === 'trainer') {
    const rest = new Triangle(), old = new Vector3(), turned = new Vector3()
    for (let t = 0; t < shoe.indices.length; t += 3) {
      const i = shoe.indices[t], j = shoe.indices[t + 1], k = shoe.indices[t + 2]
      if (Math.max(shoe.rest[3 * i + 2], shoe.rest[3 * j + 2], shoe.rest[3 * k + 2]) >= 0) continue
      rest.a.fromArray(shoe.rest, 3 * i)
      rest.b.fromArray(shoe.rest, 3 * j)
      rest.c.fromArray(shoe.rest, 3 * k)
      tri.a.fromArray(shoe.positions, 3 * i)
      tri.b.fromArray(shoe.positions, 3 * j)
      tri.c.fromArray(shoe.positions, 3 * k)
      const offset = bone(i < count ? 'foot_l' : 'foot_r') * 12
      rest.getNormal(old)
      const component = (m: number) => matrices[m] * old.x + matrices[m + 1] * old.y + matrices[m + 2] * old.z
      turned.set(component(offset), component(offset + 4), component(offset + 8))
      if (tri.getNormal(q).dot(turned) < 0) flips++
      stretch = Math.max(stretch, tri.a.distanceTo(tri.b) / rest.a.distanceTo(rest.b),
        tri.a.distanceTo(tri.c) / rest.a.distanceTo(rest.c), tri.b.distanceTo(tri.c) / rest.b.distanceTo(rest.c))
    }
  }
  return { gap: 1000 * sum / rim.size, back: 1000 * back / rear, flips, stretch }
}

/** How abruptly the visible skin is pressed inward. Measure the change
 * of displacement per mm along each edge above the opening, in degrees. */
export function pinch(leg: Surface, displayed: Float32Array, panel: Surface, key: 'trainer' | 'low' | 'boot') {
  const rows = upperRows(key === 'boot'), p = panel.rest
  const top = key === 'low' ? Math.max(...p.filter((_, i) => i % 3 === 1)) : 0
  const lips = [0, 1].map(foot => top ? () => top : level(Array.from({ length: ring }, (_, i) => {
    const v = foot * p.length / 2 + 3 * (i * rows + rows - 3)
    return [p[v], p[v + 1], p[v + 2]]
  })))
  const r = leg.rest
  const above = (i: number) => r[i + 1] >= lips[+(r[i] < 0)](r[i + 2])
  let slope = 0
  for (let k = 0; k < leg.indices.length; k++) {
    const i = leg.indices[k] * 3, j = leg.indices[k % 3 === 2 ? k - 2 : k + 1] * 3
    if (r[i + 1] > 0.3 || !above(i) || !above(j)) continue
    const shift = (v: number) => displayed[v] - r[v]
    const change = Math.hypot(shift(i) - shift(j), shift(i + 2) - shift(j + 2))
    const length = Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1], r[i + 2] - r[j + 2])
    if (length > 1e-6) slope = Math.max(slope, change / length)
  }
  return Math.atan(slope) * 180 / Math.PI
}

/** Cross-section at the lip, in the binding pose. Integrate oriented
 * segments so the result also counts the spaces beside the tendon. */
export function filled(leg: Surface, p: Float32Array) {
  let foot = 0, mouth = 0
  for (const side of [1, -1]) {
    const first = p.length - 3 * ((side > 0 ? 2 : 1) * SHOE_VERTICES - collar * ring)
    const border = Array.from({ length: ring }, (_, i) => first + 3 * i)
    const edge = level(border.map(i => [p[i], p[i + 1], p[i + 2]]))
    const cx = border.reduce((s, i) => s + p[i], 0) / ring
    const cross = (ax: number, az: number, bx: number, bz: number) => (ax - cx) * bz - (bx - cx) * az
    for (const [k, i] of border.entries()) {
      const j = border[(k + 1) % ring]
      mouth += side * cross(p[i], p[i + 2], p[j], p[j + 2])
    }
    const distance = (i: number) => p[i + 1] - edge(p[i + 2])
    for (let t = 0; t < leg.indices.length; t += 3) {
      let i = leg.indices[t + 2] * 3
      if (p[i] * side < 0 || p[i + 1] > 0.3) continue
      let ax = 0, az = 0, bx = 0, bz = 0, cuts = 0
      for (let k = t; k < t + 3; k++) {
        const j = leg.indices[k] * 3, a = distance(i), b = distance(j)
        if ((a > 0) !== (b > 0)) {
          const w = a / (a - b), x = p[i] + w * (p[j] - p[i]), z = p[i + 2] + w * (p[j + 2] - p[i + 2])
          if (a > 0) { ax = x; az = z } else { bx = x; bz = z }
          cuts++
        }
        i = j
      }
      if (cuts) foot += cross(ax, az, bx, bz)
    }
  }
  return Math.abs(foot / mouth)
}
