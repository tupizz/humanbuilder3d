/** How high whatever somebody wears lies over a bent thigh, where a hand comes to rest. */
import { fold, type FoldData } from '../body/folds.ts'
import { localRotations, type Angles } from '../body/joints.ts'
import { forward, skin, skinMatrices } from '../body/pose.ts'
import { relax, relaxed } from '../body/relax.ts'
import type { JoinedPerson } from '../person/join.ts'
import { vertexNormals } from '../person/part.ts'
import type { Measures } from '../person/targets.ts'
import type { Vec3 } from '../person/vec.ts'
import { at, LEG, shareOf } from './drape.ts'
import { wearing, type Outfit } from './outfit.ts'

/** the bottom of a crouch, radians */
const leg = { flex: 1.09, knee: 1.9, abd: 0.12, rot: -0.04, dorsi: 0.66 }, arm = { flex: 1.25, abd: 0.5, rot: 1.38, elbow: 1.3 }
const DEEP: Angles = { pelvis: { tilt: -0.12 }, spine: { flex: 1.11 }, l: { leg, arm }, r: { leg, arm } }
/** where it is measured, in shares of the way from the hip joint to the knee joint */
const ALONG = [0.8, 0.9, 1, 1.1]
/** and how far around each of these a palm reaches, along the thigh and to each side of straight up: the highest counts */
const NEAR = [-0.024, 0, 0.024], ASIDE = [-0.25, -0.125, 0, 0.125, 0.25]

/**
 * Metres straight above the line from the hip joint to the knee joint, at 0.8, 0.9, 1 and 1.1 of the way, up to the cloth or, past a short leg, the bare skin.
 * It takes one fit of the clothes: once for each person and outfit, never in a frame.
 */
export function lap(worn: Outfit, joined: JoinedPerson, measures: Measures, folds: FoldData, scale: number): [number, number, number, number] {
  const { positions, indices, skinIndex, skinWeight } = joined, rest = measures.rest as Vec3[], offset = new Float32Array(positions.length)
  const world = forward(rest, { rotations: localRotations(measures, DEEP), translation: [0, 0, 0] }), matrices = skinMatrices(rest, world)
  fold(folds, world, scale, offset)
  relax(relaxed(positions, indices, rest, scale), positions, skinIndex, skinWeight, matrices, offset)
  const bare = skin(positions.map((v, i) => v + offset[i]), skinIndex, skinWeight, matrices), { trousers } = wearing(worn, joined)(bare, vertexNormals(bare, indices), offset, matrices, world)
  const hip = world.position[at('thigh_l')], knee = world.position[at('calf_l')], way = knee.map((v, k) => v - hip[k]), long = Math.hypot(...way), [x, y, z] = way.map((v) => v / long), flat = Math.hypot(x, z)
  const legs = shareOf(joined, LEG), top = [0, 0, 0, 0] as [number, number, number, number]
  // seen along the thigh from the hip: how far along it, straight up and aside
  const seen = (p: Float32Array, v: number) => { const a = p[v * 3] - hip[0], b = p[v * 3 + 1] - hip[1], c = p[v * 3 + 2] - hip[2]; return [(a * x + b * y + c * z) / long, b * flat - ((a * x + c * z) * y) / flat, (a * z - c * x) / flat] }
  const meet = (p: Float32Array, t: ArrayLike<number>) => {
    const [a, b, c] = [seen(p, t[0]), seen(p, t[1]), seen(p, t[2])]
    ALONG.forEach((u, i) => NEAR.forEach((near) => ASIDE.forEach((slant) => {
      // the triangle as somebody sees it who looks down on the line, and the corner that each share belongs to
      const [f, g, h] = [a, b, c].map((q) => [q[0] - u - near, q[2] - slant * q[1]]), F = g[0] * h[1] - g[1] * h[0], G = h[0] * f[1] - h[1] * f[0], H = f[0] * g[1] - f[1] * g[0]
      if ((F < 0 || G < 0 || H < 0) && (F > 0 || G > 0 || H > 0)) return
      const up = (F * a[1] + G * b[1] + H * c[1]) / (F + G + H)
      if (up < 0.2) top[i] = Math.max(top[i], up)
    })))
  }
  worn.hidden.forEach((hidden, t) => { const own = indices.subarray(t * 3, t * 3 + 3); if (!hidden && own.every((v) => legs[v] > 0.5)) meet(bare, own) })
  for (let t = 0; t < worn.trousers.outerIndices; t += 3) meet(trousers, worn.trousers.indices.subarray(t, t + 3))
  return top
}
