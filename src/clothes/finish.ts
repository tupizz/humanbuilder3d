/** The learned poses do not include head motion. The ribbed fold yields to the chin after the rest of the shirt has settled. */
import type { Vec3 } from '../person/vec.ts'
import type { Pose } from '../body/pose.ts'
import { mul, rotate } from '../body/quat.ts'
import { at, smooth } from './drape.ts'
import type { Outfit } from './outfit.ts'

const shoulders = ['clavicle_l', 'clavicle_r'].map(at)
const neckBones = ['neck_01', 'neck_02', 'head'].map(at)

const facing = ({ rotations }: Pose) => rotate(mul(...neckBones.map((k) => rotations[k])), [0, 0, 1])
const bowing = (y: number) => smooth(0.015, 0.6, -y)

const turning = (x: number) => smooth(0.18, 0.66, Math.abs(x))
const roomForTurn = 0.008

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
  let last: Vec3 = [0, 0, 1]
  // Compare with the last fold, independently of when the torso was fitted.
  function shift(pose: Pose) {
    const [x, y] = facing(pose)
    return 0.036 * Math.abs(bowing(y) - bowing(last[1]))
      + roomForTurn * Math.abs(turning(x) - turning(last[0]))
      + 0.032 * bowing(y) * Math.abs(x - last[0])
      + 0.002 * Math.abs(smooth(0.24, 0.6, y) - smooth(0.24, 0.6, last[1]))
  }
  function fold(cloth: Float32Array, pose: Pose) {
    if (!long) return
    last = facing(pose)
    const { rotations } = pose, [x, y, z] = last
    const turn = turning(x)
    const bow = bowing(y)
    // Looking up from a deep squat compresses the neck against the fold.
    const sideEase = 0.0045 + 0.002 * smooth(0.24, 0.6, y)
    const lift = shoulders.map((b) => smooth(0.008, 0.037, 1 - Math.abs(rotations[b][3])))

    for (let i = 0; i < band.length; i += 4) {
      const v = band[i], amount = bow * band[i + 1]
      const ahead = smooth(0.004, 0.075, band[i + 3]) * smooth(-0.02, 0.055, band[i + 2] * x + band[i + 3] * z)
      const throat = band[i + 1] * smooth(0.018, 0.069, band[i + 3])
      cloth[v + 1] -= amount * ahead * 0.032 + excess * throat * 1.24
      cloth[v + 2] += amount * ahead * 0.016 + turn * band[i + 1] * smooth(0.028, 0.069, band[i + 3]) * roomForTurn
      const dx = band[i + 2], dz = band[i + 3] - 0.012
      const nape = 0.006 * bow * smooth(0.055, -0.03, dz)
      const ease = sideEase * smooth(0.025, 0.055, Math.abs(dx)) * smooth(0.055, 0.02, dz)
      // When a clavicle rises it also picks up the side of the collar.
      const raised = lift[+(dx < 0)]
      cloth[v + 1] += raised * 0.004 * band[i + 1] * smooth(0.04, 0.1, Math.abs(dx))
      const room = (raised * 0.012 + nape + ease) * band[i + 1] / Math.max(0.04, Math.hypot(dx, dz))
      cloth[v] += dx * room
      cloth[v + 2] += dz * room
    }
  }
  return Object.assign(fold, { shift })
}

/** A padded tongue and counter take more room than the original low shoe. Let the trouser leg out at the hem. */
export function legOpening({ trousers, rest, ankle }: Outfit) {
  const extra = new Float32Array(trousers.positions.length), p = trousers.positions
  const inside = new Float32Array(p.length / 3)
  const leftFoot = at('foot_l'), rightFoot = at('foot_r'), leftKnee = at('calf_l'), rightKnee = at('calf_r')
  function distance(a: Vec3, b: Vec3, c: Vec3) {
    const x = c[0] - b[0], y = c[1] - b[1], z = c[2] - b[2]
    const u = a[0] - b[0], v = a[1] - b[1], w = a[2] - b[2]
    const t = Math.min(1, Math.max(0, (x * u + y * v + z * w) / (x * x + y * y + z * z)))
    return Math.hypot(u - t * x, v - t * y, w - t * z)
  }
  for (let v = 0; v < p.length; v += 3) {
    if (p[v + 1] > ankle[0] + 0.4) continue
    const axis = rest[at(p[v] > 0 ? 'foot_l' : 'foot_r')], x = p[v] - axis[0], z = p[v + 2] - axis[2]
    const ease = smooth(ankle[0] + 0.4, ankle[0] + 0.025, p[v + 1]) / (Math.hypot(x, z) || 1)
    if (x * p[v] < 0) {
      const h = p[v + 1] - ankle[0]
      inside[v / 3] = Math.sign(p[v]) * Math.min(1, Math.abs(x) / 0.045) * smooth(0.36, 0.26, h) * (0.009 + 0.008 * smooth(0.054, 0.107, h))
    }
    extra[v] = x * ease * 0.011
    extra[v + 2] = z * ease * (z > 0 ? 0.03 : 0.011)
  }
  return (leg: Float32Array, joints?: Vec3[]) => {
    for (let i = 0; i < leg.length; i++) leg[i] += extra[i]
    if (joints) {
      // The loose inner panels flatten when one ankle passes the other
      // shin. Leave the front, the outside and the standing fit unchanged.
      const a = joints[leftFoot], b = joints[rightFoot]
      const gap = Math.min(distance(a, b, joints[rightKnee]), distance(b, a, joints[leftKnee]))
      const pass = smooth(0.225, 0.16, gap) * smooth(0.01, 0.065, Math.hypot(a[1] - b[1], a[2] - b[2]))
      if (pass) for (let i = 0; i < inside.length; i++) leg[i * 3] += inside[i] * pass
    }
    return leg
  }
}
