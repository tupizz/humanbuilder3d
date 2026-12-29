/** The hard poses a body has to hold, and how to stand a posed skeleton on the floor. */
import type { Measures } from '../person/measure.ts'
import type { Vec3 } from '../person/vec.ts'
import { mirrorX, SIDES } from './frames.ts'
import { localRotations, type Angles } from './joints.ts'
import { forward, type Pose } from './pose.ts'
import { rotate, type Quat } from './quat.ts'
import { restJoints } from './rig.ts'
import { bone } from './skeleton.ts'

const d = (v: number) => (v * Math.PI) / 180
const both = (part: NonNullable<Angles['l']>): Angles => ({ l: part, r: part })

export const POSES: Record<string, Angles> = {
  rest: both({ arm: { abd: d(45), elbow: d(11) } }),
  stand: both({ arm: { abd: d(7), elbow: d(14) } }),
  armsUp: both({ arm: { flex: d(172), rot: d(60), elbow: d(6) } }),
  armsHigh: both({ arm: { abd: d(165), rot: d(-45), elbow: d(10) } }),
  armsSide: both({ arm: { abd: d(150), rot: d(-45), elbow: d(6) } }),
  handsBehindHead: both({ arm: { flex: d(30), abd: d(140), rot: d(-90), elbow: d(140) } }),
  armsForward: both({ arm: { flex: d(90), elbow: d(6) } }),
  squat: {
    ...both({ leg: { flex: d(116), knee: d(128), dorsi: d(38), inversion: d(14), abd: d(14), rot: d(14) }, arm: { flex: d(85), elbow: d(12) } }),
    pelvis: { tilt: d(26) },
    spine: { flex: d(12) },
    neck: { flex: d(-18) },
  },
  trunk: { spine: { flex: d(38), side: d(24), twist: d(38) }, neck: { twist: d(10) }, ...both({ arm: { abd: d(16), elbow: d(20) } }) },
  kneeUp: { l: { leg: { flex: d(122), knee: d(145) }, arm: { abd: d(30), elbow: d(20) } }, r: { arm: { abd: d(12), elbow: d(14) } } },
  forearm: { l: { arm: { flex: d(20), elbow: d(92), pronation: d(80) } }, r: { arm: { flex: d(20), elbow: d(92), pronation: d(-75) } } },
  fist: { l: { arm: { flex: d(25), elbow: d(110), fist: 1 } }, r: { arm: { flex: d(25), elbow: d(110), fist: 1, pronation: d(60) } } },
}

/** A pose with the pelvis set so that the lowest heel or toe touches the floor. */
export const grounded = (m: Measures, angles: Angles): Pose => onFloor(m, restJoints(m), localRotations(m, angles))

export function onFloor(m: Measures, rest: Vec3[], rotations: Quat[]): Pose {
  const pose: Pose = { rotations, translation: [0, 0, 0] }
  const world = forward(rest, pose)
  let lowest = Infinity, footZ = 0, touching = 0
  for (const side of SIDES) {
    const flip = (p: Vec3) => (side === 'r' ? mirrorX(p) : p)
    const soles: [string, Vec3][] = [['foot', flip([m.joints.heel[0], 0, m.joints.heel[2] + 0.012])], ['ball', flip([m.joints.ball[0], 0, m.joints.ball[2]])], ['ball', flip([m.joints.toe[0], 0, m.joints.toe[2]])]]
    for (const [name, point] of soles) {
      const i = bone(`${name}_${side}`)
      const offset = rotate(world.rotation[i], [point[0] - rest[i][0], point[1] - rest[i][1], point[2] - rest[i][2]])
      const y = world.position[i][1] + offset[1]
      if (y < lowest - 0.01) (lowest = y), (footZ = 0), (touching = 0)
      if (y < lowest + 0.01) (footZ += world.position[i][2] + offset[2]), touching++
    }
  }
  // feet stay where they stand
  pose.translation = [0, -lowest, touching ? (m.joints.ankle[2] + m.joints.ball[2]) / 2 - footZ / touching : 0]
  return pose
}
