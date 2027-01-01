/** Lays trunk, head and arms of a learned moment over the pose the engine made. The legs and the hips stay the engine's. */
import { localRotations, type Angles, type Arm } from '../body/joints.ts'
import { forward, type World } from '../body/pose.ts'
import { BONES } from '../body/skeleton.ts'
import type { Frame } from '../motion/mover.ts'
import { centreOfMass, type Rig } from '../motion/solver.ts'
import { clamp } from '../person/person.ts'
import { deg } from './chance.ts'

/** Radians. The trunk is told from upright and from where the feet face, the head and arms from the chest. */
export interface Upper {
  trunk: { flex: number; side: number; twist: number }
  head: { yaw: number; pitch: number; side: number }
  l: Arm
  r: Arm
}
/** How much of the learned moment is taken, 0 to 1. `head` stands for the look: head, neck and how far the back goes round. */
export interface Taken { trunk: number; head: number; arms: number }

/** the furthest the head tilts on the neck, radians */
const NOD = 27 * deg

const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const mixArm = (own: Arm, learned: Arm, t: number): Arm => {
  const out = { ...own }
  for (const k of Object.keys(learned) as (keyof Arm)[]) out[k] = mix(own[k] ?? 0, learned[k] ?? 0, t)
  return out
}

/** How far the learned chest is turned from the hips. */
const learnedTwist = (frame: Frame, upper: Upper, facing: number) => upper.trunk.twist - ((frame.angles.pelvis?.turn ?? 0) - facing)
/** How far the chest is turned from the hips. */
export const twistOf = (frame: Frame, upper: Upper, facing: number, taken: Taken): number => mix(frame.angles.spine?.twist ?? 0, learnedTwist(frame, upper, facing), taken.head)
/** How far round the engine has the head from the learned one, radians. */
export function apart(frame: Frame, upper: Upper, facing: number): number {
  const { spine, neck, head } = frame.angles
  return Math.abs(learnedTwist(frame, upper, facing) + upper.head.yaw - (spine?.twist ?? 0) - (neck?.twist ?? 0) - (head?.twist ?? 0))
}

export const lay = (rig: Rig, frame: Frame, upper: Upper, facing: number, taken: Taken, twist?: number): Frame => posed(rig, frame, laid(frame, upper, facing, taken, twist))

/** The pelvis, the spine, the head and both thighs, each after the bone it hangs from. */
const TRUNK = BONES.flatMap((name, i) => (/^(root|pelvis|spine_0\d|neck_0\d|head|thigh_[lr])$/.test(name) ? [i] : []))
/** The same for trunk, head and thighs alone: all that arms have to know of their body. */
export function trunkOf(rig: Rig, frame: Frame, upper: Upper, facing: number, taken: Taken, twist?: number): World {
  const { l, r, ...angles } = laid(frame, upper, facing, taken, twist)
  return forward(rig.rest, { ...frame.pose, rotations: localRotations(rig.measures, { ...angles, l: { leg: l?.leg }, r: { leg: r?.leg } }) }, TRUNK)
}

function laid(frame: Frame, upper: Upper, facing: number, taken: Taken, twist = twistOf(frame, upper, facing, taken)): Angles {
  const own = frame.angles, hips = own.pelvis ?? {}, back = own.spine ?? {}, neck = own.neck ?? {}, head = own.head ?? {}
  const flex = upper.trunk.flex * taken.trunk
  const side = mix(back.side ?? 0, upper.trunk.side + (hips.list ?? 0), taken.trunk)
  // a look at something keeps its direction whatever the back does below it
  const nod = mix(-flex, -upper.head.pitch, taken.head) / 2
  const lean = (at: number) => mix(at - (side - (back.side ?? 0)) / 2, upper.head.side / 2, taken.head)
  const round = (at: number) => mix(at - (twist - (back.twist ?? 0)) / 2, upper.head.yaw / 2, taken.head)
  // looking down, the head tilts on top of the neck: the engine bends both, which carries the face ahead
  const down = (hips.tilt ?? 0) + (back.flex ?? 0) + (neck.flex ?? 0) + (head.flex ?? 0)
  const top = clamp((down - 8 * deg) * 0.8, 0, Math.max(0, NOD - (head.flex ?? 0))) * (1 - taken.head)
  return {
    ...own,
    spine: { flex: (back.flex ?? 0) + flex, side, twist },
    neck: { flex: (neck.flex ?? 0) + nod - top, side: lean(neck.side ?? 0), twist: round(neck.twist ?? 0) },
    head: { flex: (head.flex ?? 0) + nod + top, side: lean(head.side ?? 0), twist: round(head.twist ?? 0) },
    l: { leg: own.l?.leg, arm: mixArm(own.l?.arm ?? {}, upper.l, taken.arms) },
    r: { leg: own.r?.leg, arm: mixArm(own.r?.arm ?? {}, upper.r, taken.arms) },
  }
}

/** The same moment in other angles. */
function posed(rig: Rig, frame: Frame, angles: Angles): Frame {
  const pose = { ...frame.pose, rotations: localRotations(rig.measures, angles) }
  const world = forward(rig.rest, pose)
  return { ...frame, angles, pose, world, com: centreOfMass(rig, world) }
}

export const withArms = (rig: Rig, frame: Frame, { l, r }: { l: Arm; r: Arm }): Frame =>
  posed(rig, frame, { ...frame.angles, l: { ...frame.angles.l, arm: l }, r: { ...frame.angles.r, arm: r } })
