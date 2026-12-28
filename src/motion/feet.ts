/** The sole of a foot: where it touches, how it rolls, and where the ankle is while it does. */
import type { World } from '../body/pose.ts'
import { rotate, rx } from '../body/quat.ts'
import { bone } from '../body/skeleton.ts'
import type { Measures } from '../person/measure.ts'
import type { Vec3 } from '../person/vec.ts'
import type { FootGoal, Rig } from './solver.ts'

export interface FootShape {
  /** ankle and toe joint above the sole, and how far heel, ball and toe tip lie from the ankle along the foot */
  ankle: number
  joint: number
  heel: number
  ball: number
  toe: number
  halfWidth: number
}

export function footShape(m: Measures): FootShape {
  const j = m.joints
  return { ankle: j.ankle[1], joint: j.ball[1], heel: j.ankle[2] - j.heel[2] - 0.018, ball: j.ball[2] - j.ankle[2], toe: j.toe[2] - j.ankle[2], halfWidth: m.breadth.foot / 2 }
}

/** from about here on the push goes over the tips of the toes, and how far to either side of it that begins, radians */
const TIPS = 0.55, SOFT = 0.3

/**
 * Where ankle and toes are when a foot whose flat ankle stands over (x, z) on a floor at `y` is turned by
 * `pitch`, toes up positive. It turns about the heel when the toes are up and about the ball when the heel is
 * up; far into the push the ball leaves the floor too and the foot rolls on the tips of the toes.
 */
export function planted(f: FootShape, x: number, y: number, z: number, yaw: number, pitch: number): FootGoal {
  // angle of the toes against the floor: they begin to rise softly, or the ankle changes its speed in one tick
  const past = Math.max(0, SOFT - (pitch + TIPS)), tip = pitch < 0 ? -0.9 * (past < 2 * SOFT ? past ** 2 / (4 * SOFT) : past - SOFT) : 0
  let ankle: Vec3
  if (pitch >= 0) {
    const pivot: Vec3 = [0, -f.ankle, -f.heel]
    ankle = sub3(pivot, rotate(rx(-pitch), pivot))
  } else {
    // the toe joint stays where it was, unless the toes themselves have begun to rise onto their tips
    const reach: Vec3 = [0, -f.joint, f.toe - f.ball]
    const turned = rotate(rx(-tip), reach)
    const joint: Vec3 = [0, -f.ankle + f.joint + reach[1] - turned[1], f.ball + reach[2] - turned[2]]
    ankle = sub3(joint, rotate(rx(-pitch), [0, -f.ankle + f.joint, f.ball]))
  }
  return { ankle: [x + ankle[2] * Math.sin(yaw), y + f.ankle + ankle[1], z + ankle[2] * Math.cos(yaw)], pitch, yaw, toes: pitch < 0 ? tip - pitch : 0 }
}

const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]

export interface Sole { heel: Vec3; ball: Vec3; toe: Vec3 }

/**
 * The three sole points of a foot goal, before any solving. The ball is the pad under the toe joint, which
 * stays put while the foot turns about that joint.
 */
export function goalSole(f: FootShape, g: FootGoal): Sole {
  const place = (p: Vec3): Vec3 => [g.ankle[0] + p[2] * Math.sin(g.yaw), g.ankle[1] + p[1], g.ankle[2] + p[2] * Math.cos(g.yaw)]
  const q = rx(-g.pitch)
  const joint = rotate(q, [0, -f.ankle + f.joint, f.ball])
  const tip = rotate(rx(-g.pitch - (g.toes ?? 0)), [0, -f.joint, f.toe - f.ball])
  return {
    heel: place(rotate(q, [0, -f.ankle, -f.heel])),
    ball: place([0, joint[1] - f.joint, joint[2]]),
    toe: place([0, joint[1] + tip[1], joint[2] + tip[2]]),
  }
}

/** Heel, ball and toe of a posed foot, on the sole. */
export function sole(rig: Rig, world: World, side: 'l' | 'r'): Sole {
  const j = rig.measures.joints
  const at = (name: string, y: number, z: number): Vec3 => {
    const k = bone(`${name}_${side}`)
    // contact points are given in the rest frame of the foot
    const turned = rotate(world.rotation[k], [0, y - rig.rest[k][1], z - rig.rest[k][2]])
    const p = world.position[k]
    return [p[0] + turned[0], p[1] + turned[1], p[2] + turned[2]]
  }
  const joint = world.position[bone(`ball_${side}`)]
  return { heel: at('foot', 0, j.heel[2] + 0.018), ball: [joint[0], joint[1] - j.ball[1], joint[2]], toe: at('ball', 0, j.toe[2]) }
}
