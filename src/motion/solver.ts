/**
 * One whole-body solver. An action says where the pelvis, feet, hands and eyes should be and where the centre
 * of mass must lie; the solver answers with anatomical angles inside their limits. No action has a trick here.
 */
import { LIMITS, localRotations, type Angles, type Arm, type Leg, type Trunk } from '../body/joints.ts'
import { forward, type Pose, type World } from '../body/pose.ts'
import { inverse, mul, rotate, rx, ry, rz, type Quat } from '../body/quat.ts'
import { restJoints } from '../body/rig.ts'
import { bone } from '../body/skeleton.ts'
import type { Measures } from '../person/measure.ts'
import { clamp } from '../person/person.ts'
import { add, length, sub, type Vec3 } from '../person/vec.ts'

export interface FootGoal {
  /** where the ankle joint goes */
  ankle: Vec3
  /** toes up (+) against the floor, and heading of the foot */
  pitch: number
  yaw: number
  /** bend of the toes, up (+) */
  toes?: number
}

export type ArmGoal = Arm & {
  /** where the wrist goes; flex, abd and elbow are then solved */
  reach?: Vec3
  /** how far the arm has given itself to the reach, 0 to 1 */
  weight?: number
}

export interface Goals {
  pelvis: { position: Vec3; tilt?: number; list?: number; turn?: number }
  spine?: Trunk
  neck?: Trunk
  head?: Trunk
  feet: { l: FootGoal; r: FootGoal }
  hands?: { l?: ArmGoal; r?: ArmGoal }
  /**
   * where the eyes look, as heading and elevation in the world; the neck and head follow, bent sideways by `tilt`.
   * `forward` is how far this person's neck is carried ahead, radians; the eyes stay where they look
   */
  gaze?: { yaw: number; pitch: number; tilt?: number; forward?: number }
  /** keep the centre of mass, loads included, above this floor point */
  balance?: { over: [number, number]; loads?: { at: Vec3; mass: number }[] }
}

export interface Solved { angles: Angles; pose: Pose; world: World }

export interface Rig {
  measures: Measures
  rest: Vec3[]
  /** bend the knee already has in the rest pose */
  restKnee: number
  /** how upper and lower arm are turned at rest from an arm that hangs straight */
  arm: Record<'l' | 'r', { upper: Quat; lower: Quat }>
}

export function createRig(measures: Measures): Rig {
  // the calf rotation at zero knee bend undoes exactly the rest bend (src/body/joints.ts)
  const straight = localRotations(measures, { l: { arm: { elbow: 0 } }, r: { arm: { elbow: 0 } } }), calf = straight[bone('calf_l')]
  const arm = (side: 'l' | 'r') => {
    const upper = straight[bone(`upperarm_${side}`)]
    return { upper, lower: mul(upper, straight[bone(`lowerarm_${side}`)]) }
  }
  return { measures, rest: restJoints(measures), restKnee: -2 * Math.atan2(calf[0], calf[3]), arm: { l: arm('l'), r: arm('r') } }
}

const deg = Math.PI / 180
const within = (v: number, range: readonly number[]) => clamp(v, range[0] * deg, range[1] * deg)

/** Damped Newton on three angles until a joint reaches a point, on the real chain. */
function reach(start: number[], ranges: (readonly number[])[], at: (x: number[]) => Vec3, target: Vec3): number[] {
  const x = start.map((v, i) => within(v, ranges[i]))
  for (let step = 0; step < 16; step++) {
    const p = at(x)
    const error = sub(target, p)
    if (length(error) < 2e-5) break
    const columns = x.map((v, i) => {
      const probe = [...x]
      probe[i] = v + 1e-4
      const q = at(probe)
      return [(q[0] - p[0]) / 1e-4, (q[1] - p[1]) / 1e-4, (q[2] - p[2]) / 1e-4]
    })
    // a joint at its limit and pushed further is left out, and the others are solved for what remains
    const free = [true, true, true]
    for (let round = 0; round < 3; round++) {
      // (JtJ + damping) dx = Jt e
      const a = columns.map((ci, i) => columns.map((cj, j) => (i === j ? ci[0] * ci[0] + ci[1] * ci[1] + ci[2] * ci[2] + 2e-4 : free[i] && free[j] ? ci[0] * cj[0] + ci[1] * cj[1] + ci[2] * cj[2] : 0)))
      const b = columns.map((c, i) => (free[i] ? c[0] * error[0] + c[1] * error[1] + c[2] * error[2] : 0))
      const det = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
      const d = det(a)
      const dx = x.map((_, i) => det(a.map((row, r) => row.map((v, c) => (c === i ? b[r] : v)))) / d)
      let pinned = false
      for (let i = 0; i < 3; i++) {
        if (!free[i]) continue
        const [low, high] = [ranges[i][0] * deg, ranges[i][1] * deg]
        if ((x[i] <= low + 1e-6 && dx[i] < 0) || (x[i] >= high - 1e-6 && dx[i] > 0)) (free[i] = false), (pinned = true)
      }
      if (pinned) continue
      for (let i = 0; i < 3; i++) x[i] = within(x[i] + clamp(dx[i], -0.5, 0.5), ranges[i])
      break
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

const PELVIS = bone('pelvis')
const legOf = (side: 'l' | 'r') => ({ thigh: bone(`thigh_${side}`), calf: bone(`calf_${side}`), foot: bone(`foot_${side}`) })
const LEG = { l: legOf('l'), r: legOf('r') }

/**
 * One leg alone, the same rotations as src/body/joints.ts composes for hip and knee (a test holds the two
 * together): where the ankle is, and how the shin is turned in the world.
 */
export function legChain(rig: Rig, pelvisAt: Vec3, pelvis: Quat, side: 'l' | 'r', leg: Leg): { ankle: Vec3; shin: Quat } {
  const sign = side === 'l' ? 1 : -1
  const r = rig.rest
  const { thigh, calf, foot } = LEG[side]
  const hip = add(pelvisAt, rotate(pelvis, sub(r[thigh], r[PELVIS])))
  const upper = mul(pelvis, rx(-(leg.flex ?? 0)), rz(sign * (leg.abd ?? 0)), ry(-sign * (leg.rot ?? 0)))
  const knee = add(hip, rotate(upper, sub(r[calf], r[thigh])))
  const shin = mul(upper, rx((leg.knee ?? 0) - rig.restKnee))
  return { ankle: add(knee, rotate(shin, sub(r[foot], r[calf]))), shin }
}

/** The collarbone lifts with the arm: from here on, over so much more, up to so much, radians (src/body/learnedJoints.ts). */
const GIRDLE = { from: 0.52, over: 1.6, most: 0.57 }

/** One arm alone, the same rotations as the whole body gives it (a test holds the two together): the wrist for a shoulder that flexes, spreads and an elbow that bends. */
export function armChain(rig: Rig, world: World, side: 'l' | 'r', { rot = 0, shrug = 0 }: Arm): (flex: number, abd: number, elbow: number) => Vec3 {
  const sign = side === 'l' ? 1 : -1, r = rig.rest, { upper, lower } = rig.arm[side]
  const chest = bone('spine_03'), collar = bone(`clavicle_${side}`), shoulder = bone(`upperarm_${side}`), fore = bone(`lowerarm_${side}`), hand = bone(`hand_${side}`)
  const turn = world.rotation[chest], root = add(world.position[chest], rotate(turn, sub(r[collar], r[chest])))
  const girdle = sub(r[shoulder], r[collar]), long = rotate(upper, sub(r[fore], r[shoulder])), short = rotate(lower, sub(r[hand], r[fore])), about = ry(-sign * rot)
  return (flex, abd, elbow) => {
    const elevation = Math.acos(clamp(Math.cos(flex) * Math.cos(abd), -1, 1))
    const lift = rz(sign * (clamp((elevation - GIRDLE.from) / GIRDLE.over, 0, 1) * GIRDLE.most + shrug))
    const arm = add(long, rotate(rx(-elbow), short)), hung = mul(rx(-flex), rz(sign * abd), about)
    return add(root, rotate(turn, add(rotate(lift, girdle), rotate(hung, arm))))
  }
}

function solveLeg(rig: Rig, pelvisAt: Vec3, pelvis: Quat, pelvisTurn: number, side: 'l' | 'r', goal: FootGoal, before?: Leg): Leg {
  const sign = side === 'l' ? 1 : -1
  const leg: Leg = { rot: within(-sign * (goal.yaw - pelvisTurn), LIMITS.leg.rot), toes: goal.toes ?? 0 }
  const wanted = mul(ry(goal.yaw), rx(-goal.pitch))
  let found = [before?.flex ?? 0.2, before?.abd ?? 0, Math.max(0.15, before?.knee ?? 0.3)]
  // the ankle has no axis to turn the foot about the vertical; the hip does, so the two are solved in turns
  let last: { off: number; rot: number } | undefined, gain = 1
  for (let turn = 0; ; turn++) {
    found = reach(found, [LIMITS.leg.flex, LIMITS.leg.abd, LIMITS.leg.knee], ([flex, abd, knee]) => legChain(rig, pelvisAt, pelvis, side, { flex, abd, knee, rot: leg.rot }).ankle, goal.ankle)
    Object.assign(leg, { flex: found[0], abd: found[1], knee: found[2] })
    // the foot takes its own orientation in the world, whatever the leg does
    const { shin } = legChain(rig, pelvisAt, pelvis, side, leg)
    const [aboutX, aboutZ] = ankleAngles(mul(inverse(shin), wanted))
    leg.dorsi = within(-aboutX, LIMITS.leg.dorsi)
    leg.inversion = within(-sign * aboutZ, LIMITS.leg.inversion)
    // how far the foot is still turned from where it should be, about the vertical: the heading of a foot on its toes says little
    const [, y, , w] = mul(wanted, inverse(mul(shin, rx(-leg.dorsi), rz(-sign * leg.inversion)))), off = 2 * Math.atan2(y, w)
    const turned = Math.atan2(Math.sin(off), Math.cos(off))
    // the last word is where the ankle is: a hip turned after it would leave the foot beside its place
    if (Math.abs(turned) < 0.0003 || turn === 4) break
    // a bent knee swings the shin round with the hip, and the foot turns by less than the hip did: the last turn tells by how
    // much. On its toes it does not turn with the hip at all, and there the hip is left alone
    if (last && Math.abs(leg.rot! - last.rot) > 1e-4) gain = (turned - last.off) / (sign * (leg.rot! - last.rot))
    last = { off: turned, rot: leg.rot! }
    // and with the toes straight down its heading says nothing at all: asked for one, the hip swung from one end of its way to the other
    const tells = Math.min(1, Math.abs(Math.cos(goal.pitch)) / 0.5)
    leg.rot = within(leg.rot! - (sign * turned * gain * tells) / (gain * gain + 0.02), LIMITS.leg.rot)
  }
  return leg
}

/** Segment masses as shares of body mass, de Leva (1996), and where each centre lies between two joints. */
const SEGMENTS: [number, number, number, number][] = ([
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
] as [string, string, number, number][]).map(([a, b, share, mass]) => [bone(a), bone(b), share, mass])

export function centreOfMass(rig: Rig, world: World, loads: { at: Vec3; mass: number }[] = []): Vec3 {
  let x = 0, y = 0, z = 0, total = 0
  for (const [from, to, share, mass] of SEGMENTS) {
    const a = world.position[from], b = world.position[to], m = mass * rig.measures.weight
    x += (a[0] + (b[0] - a[0]) * share) * m
    y += (a[1] + (b[1] - a[1]) * share) * m
    z += (a[2] + (b[2] - a[2]) * share) * m
    total += m
  }
  for (const load of loads) {
    x += load.at[0] * load.mass
    y += load.at[1] * load.mass
    z += load.at[2] * load.mass
    total += load.mass
  }
  return [x / total, y / total, z / total]
}

export function solve(rig: Rig, goals: Goals, previous?: Angles): Solved {
  const { measures, rest } = rig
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
    const turned = goals.gaze.yaw - (angles.pelvis!.turn ?? 0) - (angles.spine!.twist ?? 0)
    const yaw = clamp(Math.atan2(Math.sin(turned), Math.cos(turned)), -1.2, 1.2)
    const flex = -goals.gaze.pitch - (angles.pelvis!.tilt ?? 0) - (angles.spine!.flex ?? 0)
    const level = -(angles.spine!.side ?? 0) + (angles.pelvis!.list ?? 0)
    const side = goals.gaze.tilt === undefined ? level : level + goals.gaze.tilt
    // the neck stands the head up again over a bent trunk; a small nod is the head's alone, a deep one takes the neck along
    const trunk = (angles.pelvis!.tilt ?? 0) + (angles.spine!.flex ?? 0), down = -goals.gaze.pitch, deep = clamp((Math.abs(down) - 0.09) / 0.26, 0, 1)
    const neck = clamp(-trunk, -0.25, 0.25) + (goals.gaze.forward ?? 0) + down * 0.5 * deep * deep * (3 - 2 * deep)
    const nod = clamp(flex - neck, -0.45, 0.45)
    angles.neck = { twist: yaw * 0.5, flex: flex - nod, side: side * 0.5 }
    angles.head = { twist: yaw * 0.5, flex: nod, side: side * 0.5 }
  }
  const translation: Vec3 = sub(goals.pelvis.position, rest[bone('pelvis')])
  const { tilt, list, turn } = angles.pelvis!, pelvisRotation = mul(ry(turn!), rz(list!), rx(tilt!))

  for (const side of ['l', 'r'] as const) {
    const hand = goals.hands?.[side]
    if (!hand) continue
    const { reach: _, ...arm } = hand
    angles[side]!.arm = arm
  }
  const legs = () => {
    const at = add(rest[bone('pelvis')], translation)
    for (const side of ['l', 'r'] as const) angles[side]!.leg = solveLeg(rig, at, pelvisRotation, turn!, side, goals.feet[side], angles[side]!.leg ?? previous?.[side]?.leg)
  }
  const run = (): World => forward(rest, { rotations: localRotations(measures, angles), translation })
  legs()
  // the body as it stands now, thrown away when something moves
  let now: World | undefined
  if (goals.balance) {
    for (let pass = 0; pass < 3; pass++) {
      const com = centreOfMass(rig, (now = run()), goals.balance.loads)
      const dx = goals.balance.over[0] - com[0], dz = goals.balance.over[1] - com[2]
      if (Math.hypot(dx, dz) < 2e-4) break
      translation[0] += dx
      translation[2] += dz
      legs()
      now = undefined
    }
  }
  // the trunk does not hear the arms, so one look at it serves both
  let trunk = now
  for (const side of ['l', 'r'] as const) {
    const hand = goals.hands?.[side]
    if (!hand?.reach) continue
    const { reach: point, weight = 1, ...arm } = hand
    const wrist = armChain(rig, (trunk ??= run()), side, arm)
    const start = previous?.[side]?.arm
    const found = reach(
      [start?.flex ?? 0.6, start?.abd ?? 0.2, start?.elbow ?? 0.9],
      [LIMITS.arm.flex, LIMITS.arm.abd, LIMITS.arm.elbow],
      ([flex, abd, elbow]) => wrist(flex, abd, elbow),
      point,
    )
    const [flex, abd, elbow] = [arm.flex ?? 0, arm.abd ?? 0, arm.elbow ?? 0].map((v, i) => v + (found[i] - v) * weight)
    angles[side]!.arm = { ...arm, flex, abd, elbow }
    now = undefined
  }
  const pose = { rotations: localRotations(measures, angles), translation }
  return { angles, pose, world: now ?? forward(rest, pose) }
}
