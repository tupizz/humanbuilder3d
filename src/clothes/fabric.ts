/** Geometry inputs shared by the cloth material and the GLB baker. */
import { SHOE_VERTICES } from '../body/shoe.ts'
import { at, everyShare, smooth, type Garment } from './drape.ts'
import type { Layer } from './footwear.ts'
import { grainOf, grainPlanes, shoulderCourse, sleeves } from './grain.ts'
import type { Outfit } from './outfit.ts'

export function footAxis(count: number, x: (v: number) => number, original: boolean) {
  let sum = 0
  const first = original ? count - 2 * SHOE_VERTICES : 0
  for (let i = first; i < count; i++) sum += Math.abs(x(i))
  return sum / (count - first)
}

export function clothCoordinates(g: Garment, worn: Outfit) {
  const count = g.positions.length / 3, shirt = g === worn.shirt
  const grain = grainOf(g, worn.rest, shirt && worn.long, !shirt)
  const armholes = shirt && worn.long ? sleeves(g, worn.rest, grain) : undefined
  const shoulder = worn.rest[at('upperarm_l')]
  const cut = new Float32Array(count * 3)
  for (let v = 0; v < count; v++) {
    const y = g.positions[3 * v + 1]
    cut[3 * v] = g.fromEdge[v]
    if (shirt) cut[3 * v + 1] = shoulderCourse(y, g.positions[3 * v + 2], shoulder)
    else grain[v * 4 + 3] = 0.8 * smooth(-0.018, 0.018, y - worn.trousers.fork)
    cut[3 * v + 2] = +(v < g.outer)
  }
  return { grain, cut, armholes, course: grainPlanes(g.positions, grain, !!armholes) }
}

export function followSkin(layer: Layer, p: Float32Array, offset: Float32Array, original: Float32Array, now = original) {
  p.set(layer.positions)
  if (layer.from) everyShare(layer.from, (v, b, w) => {
    for (let j = b * 3; j < b * 3 + 3; j++) p[v * 3 + j % 3] += w * (now[j] - original[j] + offset[j])
  })
}
