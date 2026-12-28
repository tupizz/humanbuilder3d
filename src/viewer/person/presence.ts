/** Eyes and lids of somebody whose body is already moved by the engine: they aim from where the head really is. */
import { forward, type Pose } from '../../body/pose.ts'
import { axisAngle, inverse, mul, rotate, type Quat } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import { createGaze, type Gaze, type Look, type Sight } from '../../head/gaze.ts'
import type { Vec3 } from '../../person/vec.ts'
import type { Person } from '../../person/person.ts'
import type { Whole } from '../../person/whole.ts'
import type { Figure } from './figure.ts'

const DEG = Math.PI / 180, HEAD = bone('head')
/** A turn of the head is shared by the two neck bones and the head itself. */
const SHARES = [['neck_01', 0.25], ['neck_02', 0.3], ['head', 0.45]] as const

export function turnHead(rotations: Quat[], { yaw, pitch, roll }: Look['head']): Quat[] {
  const out = rotations.slice()
  for (const [name, share] of SHARES) {
    const turn = mul(axisAngle([0, 1, 0], yaw * share * DEG), mul(axisAngle([1, 0, 0], -pitch * share * DEG), axisAngle([0, 0, 1], roll * share * DEG)))
    out[bone(name)] = mul(turn, out[bone(name)])
  }
  return out
}

export function createPresence() {
  let gaze: Gaze | undefined, seed: number | undefined, figure: Figure, rest: Vec3[]
  return {
    /** The same person, made again, goes on with what they were doing. */
    meet(person: Person, { head, measures }: Pick<Whole, 'head' | 'measures'>, shown: Figure) {
      if (seed !== person.seed) gaze = createGaze(person.seed, { eyes: [head.eyes[0], head.eyes[1]], pivot: [0, head.origin[1] - 0.01, head.origin[2] - 0.022] }, Math.max(0, person.age - 40) / 40)
      seed = person.seed
      figure = shown
      rest = measures.rest as Vec3[]
    },
    /** `sight` is in the frame the person moves in, like the pose. */
    show(pose: Pose, delta: number, sight: Sight = {}, weights?: Record<string, number>) {
      const { position, rotation } = forward(rest, pose), from = position[HEAD], back = inverse(rotation[HEAD])
      const still = (at?: Vec3) => at && (rotate(back, [at[0] - from[0], at[1] - from[1], at[2] - from[2]]).map((v, k) => v + rest[HEAD][k]) as Vec3)
      const look = gaze!.advance(delta, { viewer: still(sight.viewer), finger: still(sight.finger) })
      figure.pose({ ...pose, rotations: turnHead(pose.rotations, look.head) }, weights)
      figure.look(look)
    },
  }
}
