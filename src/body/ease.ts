/** Somebody goes over from how they stood to how they stand, while both of them may move. */
import type { Vec3 } from '../person/vec.ts'
import { forward, type Pose } from './pose.ts'
import { inverse, mul, type Quat } from './quat.ts'
import { bone } from './skeleton.ts'

const FEET = ['foot_l', 'foot_r'].map(bone)

/** seconds that takes */
export const EASE = 0.35

/** `share` of a turn. */
const part = (q: Quat, share: number): Quat => {
  const side = q[3] < 0 ? -share : share, out: Quat = [q[0] * side, q[1] * side, q[2] * side, 1 - share + q[3] * side], long = Math.hypot(...out)
  return out.map((v) => v / long) as Quat
}

/** From `was` to `now`, two poses of one moment, with the hips off by `by`. It gives any later pose as much of what lay between them as `left` says: 1 at first, 0 at the end. */
export function easing(was: Pose, now: Pose, by: Vec3): (pose: Pose, left: number) => Pose {
  const turns = was.rotations.map((q, i) => mul(q, inverse(now.rotations[i])))
  return ({ rotations, translation }, left) => {
    const share = left * left * (3 - 2 * left)
    return { rotations: rotations.map((q, i) => mul(part(turns[i], share), q)), translation: translation.map((v, k) => v + share * by[k]) as Vec3 }
  }
}

/** How much higher a body on `other` bones has to be put, so that in the same pose its lower foot stands on the floor as the one it was made for does. */
export function liftOf(rest: Vec3[], other: Vec3[], pose: Pose): number {
  const [low, now] = [rest, other].map((bones) => { const { position } = forward(bones, pose); return Math.min(...FEET.map((f) => position[f][1] - bones[f][1])) })
  return low - now
}
