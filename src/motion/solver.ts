/**
 * One whole-body solver. An action says where the pelvis, feet, hands and eyes should be, what should stay
 * balanced; the solver answers with anatomical angles inside their limits. No action has a trick of its own.
 */
import { LIMITS, localRotations, type Angles, type Arm, type Leg, type Trunk } from '../body/joints.ts'
import { forward, type Pose, type World } from '../body/pose.ts'
import { inverse, mul, rotate, rx, ry, type Quat } from '../body/quat.ts'
import { restJoints } from '../body/rig.ts'
import { bone } from '../body/skeleton.ts'
import type { Measures } from '../person/measure.ts'
import { clamp } from '../person/person.ts'
import { length, sub, type Vec3 } from '../person/vec.ts'

export interface FootGoal {
  /** where the ankle joint goes */
  ankle: Vec3
  /** toes up (+) against the floor, and toe-out heading */
  pitch: number
  yaw: number
  /** bend of the toes, up (+) */
  toes?: number
}

export type ArmGoal = Arm & { /** where the wrist goes; flex, abd and elbow are then solved */ reach?: Vec3 }

export interface Goals {
  pelvis: { position: Vec3; tilt?: number; list?: number; turn?: number }
  spine?: Trunk
  neck?: Trunk
  head?: Trunk
  feet: { l: FootGoal; r: FootGoal }
  hands?: { l?: ArmGoal; r?: ArmGoal }
  /** where the eyes look, as heading and elevation in the world; the neck and head follow */
  gaze?: { yaw: number; pitch: number }
  /** keep the centre of mass, loads included, above this floor point */
  balance?: { over: [number, number]; loads?: { at: Vec3; mass: number }[] }
}

export interface Solved { angles: Angles; pose: Pose; world: World }

export interface Rig { measures: Measures; rest: Vec3[] }

export const createRig = (measures: Measures): Rig => ({ measures, rest: restJoints(measures) })

const deg = Math.PI / 180
const within = (v: number, range: readonly number[]) => clamp(v, range[0] * deg, range[1] * deg)

/**
 * Damped Newton on three angles until a joint reaches a point. The rest skeleton is not perfectly straight,
 * so the answer is searched on the real chain instead of assumed from two lengths.
 */
function reach(start: number[], ranges: (readonly number[])[], at: (x: number[]) => Vec3, target: Vec3): number[] {
  const x = start.map((v, i) => within(v, ranges[i]))
  for (let step = 0; step < 14; step++) {
    const p = at(x)
    const error = sub(target, p)
    if (length(error) < 2e-5) break
    const columns = x.map((v, i) => {
      const probe = [...x]
      probe[i] = v + 1e-4
      const q = at(probe)
      return [(q[0] - p[0]) / 1e-4, (q[1] - p[1]) / 1e-4, (q[2] - p[2]) / 1e-4]
    })
    // (JtJ + damping) dx = Jt e
    const a = columns.map((ci, i) => columns.map((cj, j) => ci[0] * cj[0] + ci[1] * cj[1] + ci[2] * cj[2] + (i === j ? 2e-4 : 0)))
    const b = columns.map((c) => c[0] * error[0] + c[1] * error[1] + c[2] * error[2])
    const det = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
    const d = det(a)
    for (let i = 0; i < 3; i++) {
      const dx = det(a.map((row, r) => row.map((v, c) => (c === i ? b[r] : v)))) / d
      x[i] = within(x[i] + clamp(dx, -0.5, 0.5), ranges[i])
    }
  }
  return x
}

/** Splits a rotation into a turn about X then about Z, the order the ankle uses. */
function ankleAngles(q: Quat): [number, number] {
  const [x, y, z, w] = q
  const m00 = 1 - 2 * (y * y + z * z), m01 = 2 * (x * y - z * w), m12 = 2 * (y * z - x * w), m22 = 1 - 2 * (x * x + y * y)
  return [Math.atan2(-m12, m22), Math.atan2(-m01, m00)]
}

/** Segment masses as shares of body mass, de Leva (1996), and where each centre lies between two joints. */
const SEGMENTS: [string, string, number, number][] = [
  ['pelvis', 'spine_01', 0.5, 0.117],
  ['spine_01', 'spine_03', 0.5, 0.165],
  ['spine_03', 'neck_01', 0.5, 0.153],
  ['neck_01', 'head', 1.3, 0.068],
  ...(['l', 'r'] as const).flatMap((s): [string, string, number, number][] => [
    [`upperarm_${s}`, `lowerarm_${s}`, 0.57, 0.027],
    [`lowerarm_${s}`, `hand_${s}`, 0.46, 0.016],
    [`hand_${s}`, `middle_01_${s}`, 0.8, 0.006],
    [`thigh_${s}`, `calf_${s}`, 0.41, 0.142],
    [`calf_${s}`, `foot_${s}`, 0.44, 0.043],
    [`foot_${s}`, `ball_${s}`, 0.5, 0.014],
  ]),
]

export function centreOfMass(rig: Rig, world: World, loads: { at: Vec3; mass: number }[] = []): Vec3 {
  const sum: Vec3 = [0, 0, 0]
  let total = 0
  const put = (p: Vec3, mass: number) => {
    for (let c = 0; c < 3; c++) sum[c] += p[c] * mass
    total += mass
  }
  for (const [from, to, share, mass] of SEGMENTS) {
    const a = world.position[bone(from)], b = world.position[bone(to)]
    put([a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share], mass * rig.measures.weight)
  }
  for (const load of loads) put(load.at, load.mass)
  return [sum[0] / total, sum[1] / total, sum[2] / total]
}

export function solve(rig: Rig, goals: Goals, previous?: Angles): Solved {
  const { measures, rest } = rig
  const pelvisRest = rest[bone('pelvis')]
  const angles: Angles = {
    pelvis: { tilt: goals.pelvis.tilt ?? 0, list: goals.pelvis.list ?? 0, turn: goals.pelvis.turn ?? 0 },
    spine: goals.spine ?? {},
    neck: goals.neck ?? {},
    head: goals.head ?? {},
    l: {},
    r: {},
  }
  if (goals.gaze) {
    // what the eyes want, less what pelvis and spine already turned, shared by neck and head
    const yaw = goals.gaze.yaw - (angles.pelvis!.turn ?? 0) - (angles.spine!.twist ?? 0)
    const flex = -goals.gaze.pitch - (angles.pelvis!.tilt ?? 0) - (angles.spine!.flex ?? 0)
    const side = -(angles.spine!.side ?? 0) + (angles.pelvis!.list ?? 0)
    angles.neck = { twist: yaw * 0.5, flex: flex * 0.5, side: side * 0.5 }
    angles.head = { twist: yaw * 0.5, flex: flex * 0.5, side: side * 0.5 }
  }
  const translation: Vec3 = sub(goals.pelvis.position, pelvisRest)
  const run = (): World => forward(rest, { rotations: localRotations(measures, angles), translation })

  const limbs = () => {
    for (const side of ['l', 'r'] as const) {
      const sign = side === 'l' ? 1 : -1
      const goal = goals.feet[side]
      const leg: Leg = { rot: within(-sign * (goal.yaw - (angles.pelvis!.turn ?? 0)), LIMITS.leg.rot), toes: goal.toes ?? 0 }
      angles[side]!.leg = leg
      const wanted = mul(ry(goal.yaw), rx(-goal.pitch))
      const before = previous?.[side]?.leg
      let found = [before?.flex ?? 0.2, before?.abd ?? 0, Math.max(0.15, before?.knee ?? 0.3)]
      // the ankle has no axis to turn the foot about the vertical; the hip does, so the two are solved in turns
      for (let turn = 0; turn < 4; turn++) {
        found = reach(
          found,
          [LIMITS.leg.flex, LIMITS.leg.abd, LIMITS.leg.knee],
          ([flex, abd, knee]) => {
            angles[side]!.leg = { ...leg, flex, abd, knee }
            return run().position[bone(`foot_${side}`)]
          },
          goal.ankle,
        )
        angles[side]!.leg = { ...leg, flex: found[0], abd: found[1], knee: found[2] }
        // the foot takes its own orientation in the world, whatever the leg does
        const shin = run().rotation[bone(`calf_${side}`)]
        const [aboutX, aboutZ] = ankleAngles(mul(inverse(shin), wanted))
        angles[side]!.leg!.dorsi = within(-aboutX, LIMITS.leg.dorsi)
        angles[side]!.leg!.inversion = within(-sign * aboutZ, LIMITS.leg.inversion)
        const ahead = rotate(run().rotation[bone(`foot_${side}`)], [0, 0, 1])
        const off = goal.yaw - Math.atan2(ahead[0], ahead[2])
        if (Math.abs(off) < 0.002) break
        leg.rot = within(leg.rot! - sign * off, LIMITS.leg.rot)
      }

      const hand = goals.hands?.[side]
      if (!hand) continue
      const { reach: point, ...arm } = hand
      angles[side]!.arm = arm
      if (!point) continue
      const start = previous?.[side]?.arm
      const solved = reach(
        [start?.flex ?? 0.6, start?.abd ?? 0.2, start?.elbow ?? 0.9],
        [LIMITS.arm.flex, LIMITS.arm.abd, LIMITS.arm.elbow],
        ([flex, abd, elbow]) => {
          angles[side]!.arm = { ...arm, flex, abd, elbow }
          return run().position[bone(`hand_${side}`)]
        },
        point,
      )
      angles[side]!.arm = { ...arm, flex: solved[0], abd: solved[1], elbow: solved[2] }
    }
  }
  limbs()
  if (goals.balance) {
    for (let pass = 0; pass < 4; pass++) {
      const com = centreOfMass(rig, run(), goals.balance.loads)
      translation[0] += goals.balance.over[0] - com[0]
      translation[2] += goals.balance.over[1] - com[2]
      limbs()
    }
  }
  const pose = { rotations: localRotations(measures, angles), translation }
  return { angles, pose, world: forward(rest, pose) }
}
