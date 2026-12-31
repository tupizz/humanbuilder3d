/** The learned poses do not include head motion. The ribbed fold yields to the chin after the rest of the shirt has settled. */
import type { Pose } from '../body/pose.ts'
import { mul, rotate } from '../body/quat.ts'
import { at, smooth } from './drape.ts'
import type { Outfit } from './outfit.ts'

const shoulders = ['clavicle_l', 'clavicle_r'].map(at)
export const neckBones = ['neck_01', 'neck_02', 'head'].map(at)

/** Weights in rest space survive skinning, including a turn as well as a nod. */
export function neckFold({ shirt, long, rest }: Outfit) {
  const neck = rest[neckBones[0]], jaw = rest[neckBones[2]]
  // The distance from the last neck joint to the skull varies independently of
  // height. Leave room for the jaw on a short body with a long neck.
  const excess = Math.max(0, jaw[1] - neck[1] - 0.067 - 0.05 * jaw[1])
  const band: number[] = []
  if (long) for (let v = 0; v < shirt.positions.length; v += 3) {
    const x = shirt.positions[v], y = shirt.positions[v + 1], z = shirt.positions[v + 2]
    const fall = smooth(jaw[1] - 0.135, jaw[1] - 0.062, y) * smooth(0.147, 0.086, Math.abs(x))
    if (fall) band.push(v, fall, x, z - neck[2])
  }
  return (cloth: Float32Array, { rotations }: Pose) => {
    if (!long) return
    const [x, y, z] = rotate(mul(...neckBones.map((k) => rotations[k])), [0, 0, 1])
    const turn = smooth(0.18, 0.52, Math.abs(x))
    const bow = smooth(0.015, 0.6, -y)
    const lift = shoulders.map((b) => smooth(0.008, 0.037, 1 - Math.abs(rotations[b][3])))

    for (let i = 0; i < band.length; i += 4) {
      const v = band[i], amount = bow * band[i + 1]
      const ahead = smooth(0.004, 0.075, band[i + 3]) * smooth(-0.02, 0.055, band[i + 2] * x + band[i + 3] * z)
      const throat = band[i + 1] * smooth(0.018, 0.069, band[i + 3])
      cloth[v + 1] -= amount * ahead * 0.032 + excess * throat * 1.24
      cloth[v + 2] += amount * ahead * 0.016 + turn * band[i + 1] * smooth(0.035, 0.081, band[i + 3]) * 0.003
      const dx = band[i + 2], dz = band[i + 3] - 0.012
      const nape = 0.006 * bow * smooth(0.055, -0.03, dz)
      const ease = 0.0045 * smooth(0.025, 0.055, Math.abs(dx)) * smooth(0.055, 0.02, dz)
      const room = (lift[+(dx < 0)] * 0.012 + nape + ease) * band[i + 1] / Math.max(0.04, Math.hypot(dx, dz))
      cloth[v] += dx * room
      cloth[v + 2] += dz * room
    }
  }
}

/** A padded tongue and counter take more room than the original low shoe. Let the trouser leg out at the hem. */
export function legOpening({ trousers, rest, ankle }: Outfit) {
  const extra = new Float32Array(trousers.positions.length), p = trousers.positions
  for (let v = 0; v < p.length; v += 3) {
    if (p[v + 1] > ankle[0] + 0.18) continue
    const axis = rest[at(p[v] > 0 ? 'foot_l' : 'foot_r')], x = p[v] - axis[0], z = p[v + 2] - axis[2]
    const ease = smooth(ankle[0] + 0.18, ankle[0] + 0.025, p[v + 1]) / (Math.hypot(x, z) || 1)
    extra[v] = x * ease * 0.011
    extra[v + 2] = z * ease * (z > 0 ? 0.03 : 0.011)
  }
  return (leg: Float32Array) => {
    for (let i = 0; i < leg.length; i++) leg[i] += extra[i]
    return leg
  }
}
