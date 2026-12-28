/** The hand of the learned body as its own bones lie: which way its fingers and its palm look, and the angles that turn it as asked. */
import { inverse, mul, type Quat } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import type { Rig } from '../solver.ts'
import { BODY_TABLE } from '../../person/bodyTable.ts'
import { clamp } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vec3): Vec3 => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n] }

/** the palm in wrist-to-knuckle lengths, as the places of `PALM` and `PINCH` on it were found */
const LONG = 1.38

/** At rest: along the fingers, out of the back of the hand, and the length of the palm. */
export function handFrame(rig: Rig, side: 'l' | 'r'): { d: Vec3; u: Vec3; palm: number } {
  const at = (n: string) => rig.rest[bone(`${n}_${side}`)], less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const fingers = less(at('middle_01'), at('hand')), d = unit(fingers), u = unit(cross(d, less(at('pinky_01'), at('index_01'))))
  return { d, u: side === 'l' ? u : (u.map((v) => -v) as Vec3), palm: Math.hypot(...fingers) * LONG }
}

/** Forearm and wrist for a hand turned to `hand` on a forearm turned to `fore`, both in the world: the way src/body/learnedJoints.ts composes them, undone. */
export function wristAngles(side: 'l' | 'r', fore: Quat, hand: Quat): { pronation: number; wrist: number; deviation: number } {
  const t = BODY_TABLE.limbs[side], q = (v: readonly number[]) => v as unknown as Quat, sign = side === 'l' ? 1 : -1
  const [x, y, z, w] = mul(q(t.lowerarm), mul(inverse(fore), hand), inverse(q(t.hand)))
  const b = Math.asin(clamp(2 * (x * y + z * w), -1, 1)), c = Math.atan2(-2 * (y * z - x * w), 1 - 2 * (x * x + z * z)), a = Math.atan2(-2 * (x * z - y * w), 1 - 2 * (y * y + z * z))
  return { pronation: -sign * a, wrist: -sign * b, deviation: -c }
}
