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

/** The skin outside a low opening must keep its outline even when the
 * vertices hidden inside the shoe move. Compare in the binding pose. */
export function aboveRim(leg: Surface, displayed: Float32Array, panel: Surface, key: 'trainer' | 'low') {
  const rows = upperRows(false), points = Array.from({ length: ring }, (_, i) => (i * rows + rows - 3) * 3)
  const p = panel.rest
  const top = key === 'low' ? Math.max(...p.filter((_, i) => i % 3 === 1)) : 0
  const edge = key === 'low' ? () => top : level(points.map(i => [p[i], p[i + 1], p[i + 2]]))
  let mm = 0
  for (const v of leg.indices) {
    const i = v * 3, y = leg.rest[i + 1]
    if (y > 0.3 || y < edge(leg.rest[i + 2])) continue
    mm = Math.max(mm, 1000 * Math.hypot(displayed[i] - leg.rest[i], displayed[i + 2] - leg.rest[i + 2]))
  }
  return mm
}
