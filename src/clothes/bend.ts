/** The front of a shirt and two separate trouser legs in a deep bend. */
import type { Vec3 } from '../person/vec.ts'
import { at, smooth } from './drape.ts'
import type { Tee } from './shirt.ts'
import type { Legs } from './trousers.ts'

const pelvis = at('pelvis'), left = at('thigh_l'), right = at('thigh_r')
const unit = (x: number, y: number, z: number) => {
  const n = Math.hypot(x, y, z) || 1
  return [x / n, y / n, z / n]
}

export function lapFit(shirt: Tee, trousers: Legs, hem: number, rest: Vec3[]) {
  const lower = trousers.positions, upper = shirt.positions, hip = rest[left][1]
  const thigh = hip - rest[at('calf_l')][1], waist: number[] = [], inseam: number[] = []
  for (let i = 0; i < shirt.outer; i++) {
    const v = 3 * i, x = upper[v], y = upper[v + 1] - hem, z = upper[v + 2]
    const w = smooth(0.395, 0.165, y) * smooth(-0.046, 0.068, z) * smooth(0.4, 0.1, shirt.arm[i])
    if (w) waist.push(v, w, x * (1 - 0.06 * smooth(0.24, 0, y)), 0.138 + 0.33 * y, z + 0.019 * smooth(0.25, 0, y))
  }
  for (let i = 0; i < trousers.outer; i++) {
    const v = 3 * i, y = lower[v + 1], x = Math.abs(lower[v])
    if (x > 0.15 || y < hip - thigh - 0.01) continue
    // The seam stays near the pelvis. Only the two panels on its sides follow the knees.
    const hold = smooth(-0.06, 0.025, lower[v + 2]) * smooth(0.125, 0.012, x) * smooth(hip + 0.07, trousers.fork + 0.025, y) * smooth(trousers.fork - 0.115, trousers.fork - 0.015, y)
    const split = smooth(trousers.fork + 0.006, trousers.fork - 0.03, y)
    if (hold || split) inseam.push(v, hold, split, trousers.leg[i], Math.max(0, (hip - y) / thigh))
  }
  return (high: Float32Array, low: Float32Array, J: Vec3[], down: Vec3, thighs: number[][], bend: number) => {
    const L = J[left], R = J[right], origin = J[pelvis]
    const axis = unit(L[0] - R[0], L[1] - R[1], L[2] - R[2])
    if (bend) {
      // Spread the shortening across the front panel. Sliding successive rows up into
      // the same belly crease used to turn the fabric inside out.
      const up = unit(-down[0], -down[1], -down[2])
      const front = unit(axis[1] * up[2] - axis[2] * up[1], axis[2] * up[0] - axis[0] * up[2], axis[0] * up[1] - axis[1] * up[0])
      for (let i = 0; i < waist.length; i += 5) {
        const v = waist[i], w = bend * waist[i + 1]
        for (let k = 0; k < 3; k++) {
          const target = origin[k] + axis[k] * waist[i + 2] + up[k] * waist[i + 3] + front[k] * waist[i + 4]
          high[v + k] += w * (target - high[v + k])
        }
      }
    }
    const drift = axis.reduce((d, a, k) => d + a * (thighs[0][k] + thighs[1][k]) / 2, 0)
    for (let i = 0; i < inseam.length; i += 5) {
      const v = inseam[i], lift = bend * inseam[i + 1], side = inseam[i + 3]
      let distance = -drift * inseam[i + 4]
      for (let k = 0; k < 3; k++) {
        low[v + k] += lift * (origin[k] - low[v + k]) * 0.51
        distance += axis[k] * (low[v + k] - (L[k] + R[k]) / 2)
      }
      // Smooth contact around a moving mid-plane, with a little space between the two hems.
      const d = 0.002 - side * distance
      const move = (Math.max(0, d) + Math.max(0, 0.016 - Math.abs(d)) ** 2 / 0.064) * inseam[i + 2] * side
      for (let k = 0; k < 3; k++) low[v + k] += move * axis[k]
    }
  }
}
