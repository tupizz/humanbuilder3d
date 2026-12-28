/** What moves one person of a tab, and goes on moving them while their body changes. */
import { forward, type Pose } from '../../body/pose.ts'
import { inverse, mul, type Quat } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import { Mover, type Command, type Frame } from '../../motion/mover.ts'
import { createRig } from '../../motion/solver.ts'
import type { Person } from '../../person/person.ts'
import type { Measures } from '../../person/targets.ts'
import type { Vec3 } from '../../person/vec.ts'

const FEET = ['foot_l', 'foot_r'].map(bone), LEGS = ['thigh_l', 'calf_l', 'thigh_r', 'calf_r'].map(bone)
/** seconds in which somebody made again goes over from how they stood to how they stand */
const EASE = 0.35
/** steps of 1/60 s in which a new mover settles, and in which a walk surely comes by the same place of the stride */
const SETTLED = 60, STRIDE = 140

/** How far apart two poses hold their legs: 0 the same. */
const apart = (a: Pose, b: Pose) => LEGS.reduce((sum, i) => sum + 1 - Math.abs(a.rotations[i].reduce((s, v, k) => s + v * b.rotations[i][k], 0)), 0)
/** `share` of a turn. */
const part = (q: Quat, share: number): Quat => {
  const side = q[3] < 0 ? -share : share, out: Quat = [q[0] * side, q[1] * side, q[2] * side, 1 - share + q[3] * side], long = Math.hypot(...out)
  return out.map((v) => v / long) as Quat
}

/** How much higher a body on `other` bones has to be put, so that in the same pose its lower foot stands on the floor as the one it was made for does. */
export function liftOf(rest: Vec3[], other: Vec3[], pose: Pose): number {
  const [low, now] = [rest, other].map((bones) => { const { position } = forward(bones, pose); return Math.min(...FEET.map((f) => position[f][1] - bones[f][1])) })
  return low - now
}

export function createPace(measures: Measures, person: Person, command?: Command) {
  let rig = createRig(measures), mover = new Mover(rig, person), frame: Frame, lift = 0, other: Vec3[] | undefined
  let ease: { turns: Quat[]; by: Vec3; left: number } | undefined
  if (command) mover.command(command)

  /** where the hips are over the floor under the person */
  const over = ({ pose: { translation: [x, y, z] }, com }: Frame): Vec3 => [x - com[0], y, z - com[2]]
  const eased = (now: Frame): Frame => {
    if (!ease) return now
    const share = ease.left * ease.left * (3 - 2 * ease.left), { turns, by } = ease, { rotations, translation } = now.pose
    return { ...now, pose: { rotations: rotations.map((q, i) => mul(part(turns[i], share), q)), translation: translation.map((v, k) => v + share * by[k]) as Vec3 } }
  }
  return {
    get mover() { return mover },
    /** how much higher the body stands than the mover thinks, who still moves the one it began with */
    get lift() { return lift },
    command(next: Command) {
      command = next
      mover.command(next)
    },
    advance(delta: number): Frame {
      if (ease && (ease.left -= delta / EASE) <= 0) ease = undefined
      frame = eased(mover.advance(delta))
      lift = other ? liftOf(rig.rest, other, frame.pose) : 0
      return frame
    },
    /** The same person on other bones, in the middle of what they do. */
    reshape(measures: Measures) {
      other = measures.rest as Vec3[]
    },
    /** The same person made again: they take up what they were doing at the same place of the stride. */
    again(measures: Measures, person: Person) {
      const was = frame, fresh = createRig(measures), next = new Mover(fresh, person)
      // how somebody stands and shifts their weight goes by the clock
      next.time = Math.max(0, mover.time - SETTLED / 60)
      if (command) next.command(command)
      const walks = !!command && command.action !== 'stop'
      let now = next.advance(0), before = Infinity
      for (let i = 0; i < (walks ? STRIDE : SETTLED); i++) {
        now = next.advance(1 / 60)
        const far = apart(was.pose, now.pose)
        if (i > SETTLED && far > before && before < 0.02) break
        before = far
      }
      now = next.advance(0)
      const from = over(was), to = over(now)
      ease = { turns: was.pose.rotations.map((q, i) => mul(q, inverse(now.pose.rotations[i]))), by: [from[0] - to[0], from[1] + lift - to[1], from[2] - to[2]], left: 1 }
      ;[rig, mover, lift, frame, other] = [fresh, next, 0, eased(now), undefined]
    },
  }
}
export type Pace = ReturnType<typeof createPace>
