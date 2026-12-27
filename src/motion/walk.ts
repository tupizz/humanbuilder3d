/**
 * Walking at any speed, generated: footsteps are planned on the floor, the pelvis rides them, the legs are
 * solved to reach them, and the trunk and arms answer. Nothing is played back from a clip.
 */
import { localRotations, type Angles } from '../body/joints.ts'
import { forward, type World } from '../body/pose.ts'
import { rx, rotate } from '../body/quat.ts'
import { bone } from '../body/skeleton.ts'
import { clamp, type Person } from '../person/person.ts'
import { add, length, lerp, sub, type Vec3 } from '../person/vec.ts'
import { ANKLE, curve, HIP, KNEE, PELVIS_TILT } from './gaitData.ts'
import { solve, type FootGoal, type Rig, type Solved } from './solver.ts'

const deg = Math.PI / 180
const TAU = Math.PI * 2
export const SPEED_RANGE = [0.5, 1.9] as const

/** Shape constants of the gait, tuned against the measured joint angles (tools/gait-tune.ts). */
export const SHAPE = {
  /** the ankle lands this share of a stride ahead of the pelvis */
  lead: 0.26,
  /** foot angle at heel strike, degrees, at rest and per m/s */
  strike: 13,
  strikeSpeed: 6,
  /** share of the stance until the foot is flat */
  flat: 0.15,
  /** share of the stride when the heel starts to rise, and how far it has risen at toe-off, degrees */
  heelOff: 0.24,
  rise: 21,
  /** share of the stride until which the landing leg carries the height of the pelvis */
  carry: 0.5,
  /** the support leg is held this much straighter or more bent than the mean knee, degrees */
  support: 3,
}

export interface Gait {
  speed: number
  /** two steps: metres and seconds */
  stride: number
  period: number
  /** share of the stride each foot spends on the floor */
  stance: number
  halfWidth: number
  toeOut: number
  armSwing: number
}

/** Step length and rhythm follow leg length and speed, then age and build. */
export function gait(person: Person, rig: Rig, speed: number): Gait {
  const m = rig.measures
  const leg = m.joints.hip[1]
  const older = clamp((person.age - 55) / 30, 0, 1)
  const heavy = clamp(m.bmi - 27, 0, 18)
  const froude = speed / Math.sqrt(9.81 * leg)
  const stride = 2.52 * leg * froude ** 0.6 * (1 - 0.11 * older) * (1 - 0.006 * heavy)
  return {
    speed,
    stride,
    period: stride / speed,
    stance: clamp(0.62 - 0.035 * (speed - 1.26) + 0.0022 * heavy + 0.015 * older, 0.57, 0.69),
    halfWidth: 0.052 * (m.stature / 1.7) + 0.0028 * heavy,
    toeOut: (6 + 0.25 * heavy) * deg,
    armSwing: (5 + 12 * Math.min(speed, 1.9)) * deg * (1 - 0.35 * older),
  }
}

const smooth = (t: number) => {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

/** Contact points of a foot relative to its ankle, in the foot's own frame. */
function soles(rig: Rig) {
  const j = rig.measures.joints
  const ankle = j.ankle
  return {
    heel: [0, -ankle[1], j.heel[2] + 0.018 - ankle[2]] as Vec3,
    ball: [0, -ankle[1], j.ball[2] - ankle[2]] as Vec3,
  }
}

/** Where the ankle and foot are when a footstep, flat ankle at (x, z), is turned by `pitch`, toes up positive. */
function planted(rig: Rig, g: Gait, x: number, z: number, side: number, pitch: number): FootGoal {
  const height = rig.measures.joints.ankle[1]
  const yaw = side * g.toeOut
  const { heel, ball } = soles(rig)
  // turn about whichever end is on the floor: heel rocker first, forefoot rocker last
  const pivot = pitch >= 0 ? heel : ball
  const offset: Vec3 = sub(pivot, rotate(rx(-pitch), pivot))
  const heading: Vec3 = [offset[2] * Math.sin(yaw), offset[1], offset[2] * Math.cos(yaw)]
  return { ankle: add([x, height, z], heading), pitch, yaw, toes: pitch < 0 ? -pitch : 0 }
}

/** Distance from hip to ankle of a leg bent by `bend` radians. */
function legLength(rig: Rig, bend: number): number {
  const j = rig.measures.joints
  const thigh = Math.hypot(j.knee[0] - j.hip[0], j.knee[1] - j.hip[1], j.knee[2] - j.hip[2])
  const shin = Math.hypot(j.ankle[0] - j.knee[0], j.ankle[1] - j.knee[1], j.ankle[2] - j.knee[2])
  return Math.sqrt(thigh * thigh + shin * shin + 2 * thigh * shin * Math.cos(bend))
}

/** Heel, ball and toe of a posed foot, on the sole. */
export function sole(rig: Rig, world: World, side: 'l' | 'r'): { heel: Vec3; ball: Vec3; toe: Vec3 } {
  const j = rig.measures.joints
  const at = (name: string, from: Vec3): Vec3 => {
    const k = bone(`${name}_${side}`)
    // contact points are given in the rest frame of the left foot
    const rest = rig.rest[k]
    const d: Vec3 = [0, from[1] - rest[1], from[2] - rest[2]]
    const turned = rotate(world.rotation[k], d)
    const p = world.position[k]
    return [p[0] + turned[0], p[1] + turned[1], p[2] + turned[2]]
  }
  const ankle = j.ankle
  return {
    heel: at('foot', [ankle[0], 0, j.heel[2] + 0.018]),
    ball: at('foot', [ankle[0], 0, j.ball[2]]),
    toe: at('ball', [ankle[0], 0, j.toe[2]]),
  }
}

interface Body { position: Vec3; tilt: number; list: number; turn: number; spineTwist: number }

/** The pelvis and rib cage at time `t`; `phase` 0 is the left heel strike. */
function trunk(g: Gait, t: number): Omit<Body, 'position'> & { x: number; z: number } {
  const phase = t / g.period
  const v = g.speed
  const turn = -(4 + 2.6 * v) * deg * Math.cos(TAU * phase)
  return {
    x: (0.03 - 0.008 * v) * Math.sin(TAU * (phase + 0.02)),
    z: v * t,
    tilt: (1 + 1.6 * v) * deg + 0.8 * deg * Math.cos(2 * TAU * phase),
    list: (2.8 + 1.8 * v) * deg * Math.sin(TAU * (phase + 0.1)),
    turn,
    // the rib cage turns against the pelvis, a little past facing forward
    spineTwist: -turn * 1.65,
  }
}

export interface Frame extends Solved {
  feet: { l: FootGoal; r: FootGoal }
  /** 1 while each foot is on the floor */
  contact: { l: boolean; r: boolean }
  phase: number
  /** how far the person has gone */
  travelled: number
}

export function walk(rig: Rig, person: Person, speed: number, time: number, previous?: Angles): Frame {
  const g = gait(person, rig, speed)
  const j = rig.measures.joints
  const pelvisRest = rig.rest[bone('pelvis')]
  const longest = legLength(rig, 3 * deg)
  const step = (side: 'l' | 'r', t: number) => {
    const sign = side === 'l' ? 1 : -1
    const shift = side === 'l' ? 0 : 0.5
    const cycle = t / g.period - shift
    const k = Math.floor(cycle)
    const z = (n: number) => g.speed * (n + shift) * g.period + SHAPE.lead * g.stride
    return { sign, shift, k, phase: cycle - k, z, x: sign * g.halfWidth }
  }
  const strike = (SHAPE.strike + SHAPE.strikeSpeed * g.speed) * deg
  /** heel rocker, flat, then the heel rises; late in the stance the leg may ask for more (stanceFoot) */
  const landing = (phase: number) => strike * (1 - smooth(phase / g.stance / SHAPE.flat)) - SHAPE.rise * deg * clamp((phase - SHAPE.heelOff) / (g.stance - SHAPE.heelOff), 0, 1) ** 2

  /** where each hip joint is from the pelvis position, and where the pelvis is across and along */
  const hips = (t: number) => {
    const body = trunk(g, t)
    const q = localRotations(rig.measures, { pelvis: { tilt: body.tilt, list: body.list, turn: body.turn } })[bone('pelvis')]
    const at = (side: 'l' | 'r'): Vec3 => {
      const offset = rotate(q, sub(rig.rest[bone(`thigh_${side}`)], pelvisRest))
      return [body.x + offset[0], offset[1], body.z + pelvisRest[2] + offset[2]]
    }
    return { body, l: at('l'), r: at('r') }
  }

  const supportHeight = (t: number) => {
    const at = hips(t)
    let sum = 0, total = 0, highest = Infinity
    for (const side of ['l', 'r'] as const) {
      const s = step(side, t)
      const load = smooth(s.phase / 0.12 + 0.05) * smooth((SHAPE.carry - s.phase) / 0.12)
      if (load <= 0) continue
      const foot = planted(rig, g, s.x, s.z(s.k), s.sign, landing(s.phase))
      const d = legLength(rig, Math.max(3, curve(KNEE, g.speed, s.phase) + SHAPE.support) * deg)
      const flat = Math.hypot(foot.ankle[0] - at[side][0], foot.ankle[2] - at[side][2])
      sum += load * (foot.ankle[1] + Math.sqrt(Math.max(d * d - flat * flat, (d * 0.6) ** 2)) - at[side][1])
      total += load
      // a leg that has just landed cannot be longer than straight
      if (s.phase < 0.5) highest = Math.min(highest, foot.ankle[1] + Math.sqrt(Math.max(longest * longest - flat * flat, 0)) - at[side][1])
    }
    const wanted = sum / total
    // smooth minimum, 8 mm wide
    const h = clamp(0.5 + (highest - wanted) / 0.016, 0, 1)
    return highest * (1 - h) + wanted * h - 0.008 * h * (1 - h)
  }
  // a short moving average: the mass of the body does not follow corners
  const pelvisY = (t: number) => (supportHeight(t - 0.035 * g.period) + supportHeight(t) * 2 + supportHeight(t + 0.035 * g.period)) / 4

  /**
   * The stance foot at a moment. Late in the stance the heel rises about the ball of the foot by exactly what
   * leaves the knee as bent as measured knees are, so the trailing leg is never asked to stretch.
   */
  const stanceFoot = (side: 'l' | 'r', t: number, x: number, z: number, phase: number): FootGoal => {
    const foot = planted(rig, g, x, z, step(side, t).sign, landing(phase))
    if (phase < 0.25) return foot
    const hip = add(hips(t)[side], [0, pelvisY(t), 0])
    const wanted = Math.min(longest, legLength(rig, Math.max(3, curve(KNEE, g.speed, phase)) * deg))
    const far = (f: FootGoal) => Math.hypot(f.ankle[0] - hip[0], f.ankle[1] - hip[1], f.ankle[2] - hip[2])
    if (far(foot) <= wanted) return foot
    // but no heel stands higher than about 50 degrees at toe-off
    let low = Math.min(foot.pitch, -(38 + 10 * g.speed) * deg), high = foot.pitch
    for (let i = 0; i < 24; i++) {
      const middle = (low + high) / 2
      if (far(planted(rig, g, x, z, step(side, t).sign, middle)) > wanted) high = middle
      else low = middle
    }
    return planted(rig, g, x, z, step(side, t).sign, high)
  }

  const height = pelvisY(time)
  const body = trunk(g, time)
  const now = hips(time)
  const position: Vec3 = [body.x, height, body.z + pelvisRest[2]]

  const feet = {} as { l: FootGoal; r: FootGoal }
  const contact = { l: false, r: false }
  for (const side of ['l', 'r'] as const) {
    const s = step(side, time)
    if (s.phase < g.stance) {
      feet[side] = stanceFoot(side, time, s.x, s.z(s.k), s.phase)
      contact[side] = true
      continue
    }
    // swing: the leg moves like a measured leg, corrected so that it leaves and lands where planned
    const share = (s.phase - g.stance) / (1 - g.stance)
    const measured = (phase: number) => {
      const at = 0.62 + ((phase - g.stance) / (1 - g.stance)) * 0.38
      const tilt = body.tilt
      const angles: Angles = { pelvis: { tilt }, [side]: { leg: { flex: (curve(HIP, g.speed, at) - PELVIS_TILT) * deg + tilt, knee: curve(KNEE, g.speed, at) * deg, dorsi: curve(ANKLE, g.speed, at) * deg } } }
      const world = forward(rig.rest, { rotations: localRotations(rig.measures, angles), translation: [0, 0, 0] })
      const ahead = rotate(world.rotation[bone(`foot_${side}`)], [0, 0, 1])
      return { offset: sub(world.position[bone(`foot_${side}`)], world.position[bone(`thigh_${side}`)]), pitch: Math.asin(clamp(ahead[1], -1, 1)) }
    }
    const lift = (s.k + s.shift + g.stance) * g.period
    const land = (s.k + s.shift + 1) * g.period
    const off = stanceFoot(side, lift, s.x, s.z(s.k), g.stance - 1e-6)
    const on = planted(rig, g, s.x, s.z(s.k + 1), s.sign, strike)
    const here = measured(s.phase), first = measured(g.stance), last = measured(0.999999)
    const ease = smooth(share)
    const hipAt = (t: number) => add(hips(t)[side], [0, pelvisY(t), 0])
    const hip = add(now[side], [0, height, 0])
    const free = add(hip, here.offset)
    const startError = sub(off.ankle, add(hipAt(lift), first.offset))
    const endError = sub(on.ankle, add(hipAt(land), last.offset))
    const ankle = add(free, lerp(startError, endError, ease))
    ankle[0] = s.x + (free[0] - hip[0]) * 0.1
    // the angle the foot left with is forgotten early in the swing
    const pitch = here.pitch + (off.pitch - first.pitch) * (1 - smooth(share * 3)) + (on.pitch - last.pitch) * ease
    feet[side] = { ankle, pitch, yaw: s.sign * g.toeOut, toes: (off.toes ?? 0) * (1 - smooth(share * 3)) }
    // neither end of the sole goes through the floor in mid swing
    const ends = soles(rig)
    const lowest = Math.min(ankle[1] + rotate(rx(-pitch), ends.heel)[1], ankle[1] + rotate(rx(-pitch), [0, -j.ankle[1], j.toe[2] - j.ankle[2]])[1])
    const clear = 0.014 * smooth(share * 5) * smooth((1 - share) * 5)
    if (lowest < clear) ankle[1] += clear - lowest
  }

  const phase = time / g.period
  const arm = (side: 'l' | 'r') => {
    // each arm swings with the opposite leg, a little late
    const swing = -Math.cos(TAU * (phase - 0.04 + (side === 'l' ? 0 : 0.5)))
    const wide = clamp(rig.measures.bmi - 24, 0, 20) * 0.55
    // hands hang half closed, as a relaxed hand does
    return { flex: -2 * deg + swing * g.armSwing * 0.75, abd: (11 + wide) * deg, rot: 4 * deg, elbow: (12 + 3 * g.speed) * deg + Math.max(0, swing) * g.armSwing * 0.45, wrist: 2 * deg, fist: 0.22 }
  }

  const attempt = () => solve(
    rig,
    {
      pelvis: { position, tilt: body.tilt, list: body.list, turn: body.turn },
      spine: { twist: body.spineTwist, side: body.list * 0.75, flex: -body.tilt * 0.62 },
      feet,
      hands: { l: arm('l'), r: arm('r') },
      gaze: { yaw: 0, pitch: -3 * deg },
    },
    previous,
  )
  // what the plan could not know: a sole that would sink is raised, and a leg that cannot reach lowers the pelvis
  let solved = attempt()
  for (let pass = 0; pass < 10; pass++) {
    let drop = 0, again = false
    for (const side of ['l', 'r'] as const) {
      const points = sole(rig, solved.world, side)
      const low = Math.min(points.heel[1], points.ball[1], points.toe[1])
      if (low < -0.001) {
        feet[side] = { ...feet[side], ankle: add(feet[side].ankle, [0, -low * 1.25, 0]) }
        again = true
      }
      const miss = length(sub(solved.world.position[bone(`foot_${side}`)], feet[side].ankle))
      // a trailing foot is about to leave the floor, so a few millimetres short just lifts it early
      const trailing = step(side, time).phase > 0.52
      if (contact[side] && miss > (trailing ? 0.007 : 0.002)) drop = Math.max(drop, trailing ? miss - 0.005 : miss * 1.5)
    }
    position[1] -= drop
    if (!again && !drop) break
    solved = attempt()
  }
  return { ...solved, feet, contact, phase: phase - Math.floor(phase), travelled: g.speed * time }
}
