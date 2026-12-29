/**
 * Anatomical angles to bone rotations: the only place that knows how one becomes the other.
 * Angles are radians. Rest is the contract's rest pose; an absent angle keeps the limb neutral
 * (arms hanging, legs straight), not at rest.
 */
import type { Measures } from '../person/measure.ts'
import { cross, normalize, sub, type Vec3 } from '../person/vec.ts'
import { mirrorX, SIDES, type Side } from './frames.ts'
import { handLayout } from './extremities.ts'
import { learnedRotations } from './learnedJoints.ts'
import { axisAngle, between, halfOf, IDENTITY, inverse, mul, rotate, rx, ry, rz, type Quat } from './quat.ts'
import { bone, BONES } from './skeleton.ts'

export interface Trunk { flex?: number; side?: number; twist?: number }

export interface Arm {
  /** forward raise of the upper arm; abd is the sideways raise; rot turns it inwards (+) */
  flex?: number
  abd?: number
  rot?: number
  elbow?: number
  /** forearm turn, palm back (+) */
  pronation?: number
  /** wrist bend towards the palm (+) and towards the thumb (+) */
  wrist?: number
  deviation?: number
  /** 0 relaxed hand, 1 closed fist */
  fist?: number
  /** how much more than the fist says one digit is closed */
  thumb?: number
  /** 0 to 1: the thumb out from the palm, as when a hand spans something */
  stretch?: number
  index?: number
  middle?: number
  ring?: number
  pinky?: number
  /** shrug, on top of what raising the arm already does */
  shrug?: number
}

export interface Leg {
  flex?: number
  abd?: number
  rot?: number
  knee?: number
  /** toes up (+) */
  dorsi?: number
  inversion?: number
  /** bend of the toes, up (+) */
  toes?: number
}

export interface Angles {
  /** pelvis orientation: forward tilt, left side up, turn to the left */
  pelvis?: { tilt?: number; list?: number; turn?: number }
  spine?: Trunk
  neck?: Trunk
  head?: Trunk
  l?: { arm?: Arm; leg?: Leg }
  r?: { arm?: Arm; leg?: Leg }
}

/** Range of each angle, degrees. Solvers and sliders stay inside. */
export const LIMITS = {
  arm: { flex: [-60, 180], abd: [-20, 180], rot: [-90, 90], elbow: [0, 145], pronation: [-85, 85], wrist: [-70, 80], deviation: [-30, 20], fist: [0, 1], shrug: [-10, 30] },
  leg: { flex: [-20, 130], abd: [-25, 45], rot: [-45, 45], knee: [0, 150], dorsi: [-55, 38], inversion: [-20, 35], toes: [-30, 70] },
  spine: { flex: [-25, 80], side: [-35, 35], twist: [-45, 45] },
  // head on trunk measured whole: 61 forward and back, 40 to a side, 75 round (docs/SOURCES.md); each takes half
  neck: { flex: [-30.5, 30.5], side: [-20, 20], twist: [-37.5, 37.5] },
  head: { flex: [-30.5, 30.5], side: [-20, 20], twist: [-37.5, 37.5] },
} as const

export const trunkRotation = (t: Trunk, share: number) => mul(ry((t.twist ?? 0) * share), rx((t.flex ?? 0) * share), rz(-(t.side ?? 0) * share))

export function localRotations(m: Measures, a: Angles): Quat[] {
  if (m.rest) return learnedRotations(a, trunkRotation)
  const out: Quat[] = BONES.map(() => IDENTITY)
  const set = (name: string, q: Quat) => (out[bone(name)] = q)
  const j = m.joints

  set('pelvis', mul(ry(a.pelvis?.turn ?? 0), rz(a.pelvis?.list ?? 0), rx(a.pelvis?.tilt ?? 0)))
  set('spine_01', trunkRotation(a.spine ?? {}, 0.4))
  set('spine_02', trunkRotation(a.spine ?? {}, 0.35))
  set('spine_03', trunkRotation(a.spine ?? {}, 0.25))
  set('neck_01', trunkRotation(a.neck ?? {}, 0.6))
  set('neck_02', trunkRotation(a.neck ?? {}, 0.4))
  set('head', trunkRotation(a.head ?? {}, 1))

  for (const side of SIDES) {
    const sign = side === 'l' ? 1 : -1
    const arm = a[side]?.arm ?? {}
    const leg = a[side]?.leg ?? {}
    const flip = (p: Vec3) => (side === 'r' ? mirrorX(p) : p)
    const shoulder = flip(j.shoulder), elbow = flip(j.elbow), wrist = flip(j.wrist)

    // the whole arm relative to the chest, from hanging straight down
    const target = mul(rx(-(arm.flex ?? 0)), rz(sign * (arm.abd ?? 0)), ry(-sign * (arm.rot ?? 0)))
    const rest = between([0, -1, 0], sub(elbow, shoulder))
    // the shoulder girdle takes about a third of the raise above 30 degrees
    const elevation = Math.acos(Math.max(-1, Math.min(1, Math.cos(arm.flex ?? 0) * Math.cos(arm.abd ?? 0))))
    const girdle = Math.min(1, Math.max(0, elevation - 0.52) / 2.3) * 0.85
    const shrug = arm.shrug ?? 0
    const clavicle = rz(sign * (girdle * 0.32 + shrug))
    const scapula = rz(sign * girdle * 0.68)
    set(`clavicle_${side}`, clavicle)
    set(`scapula_${side}`, scapula)
    const upper = mul(inverse(mul(clavicle, scapula)), target, inverse(rest))
    set(`upperarm_${side}`, upper)
    set(`shoulder_half_${side}`, halfOf(upper))

    // the skin near the shoulder follows the swing of the arm but only a little of its turn about itself
    const upperAxis = normalize(sub(elbow, shoulder))
    const swing = between(upperAxis, rotate(upper, upperAxis))
    const turned = mul(inverse(swing), upper)
    let about = 2 * Math.atan2(turned[0] * upperAxis[0] + turned[1] * upperAxis[1] + turned[2] * upperAxis[2], turned[3])
    if (about > Math.PI) about -= 2 * Math.PI
    if (about < -Math.PI) about += 2 * Math.PI
    set(`upperarm_twist_01_${side}`, axisAngle(upperAxis, -about * 0.65))

    const foreAxis = normalize(sub(wrist, elbow))
    const restBend = Math.acos(Math.min(1, upperAxis[0] * foreAxis[0] + upperAxis[1] * foreAxis[1] + upperAxis[2] * foreAxis[2]))
    set(`lowerarm_${side}`, axisAngle(cross(upperAxis, [0, 0, 1]), (arm.elbow ?? 0.2) - restBend))
    const turn = (share: number) => axisAngle(foreAxis, sign * (arm.pronation ?? 0) * share)
    set(`lowerarm_twist_01_${side}`, turn(0.35))
    set(`lowerarm_twist_02_${side}`, turn(0.75))

    const hand = handLayout(m, side)
    const palmward: Vec3 = [-hand.u[0], -hand.u[1], -hand.u[2]]
    set(`hand_${side}`, mul(turn(1), axisAngle(cross(hand.d, palmward), arm.wrist ?? 0), axisAngle(cross(hand.d, hand.w), arm.deviation ?? 0)))

    const fist = arm.fist ?? 0
    for (const digit of hand.digits) {
      const dir = normalize(sub(digit.joints[digit.joints.length - 1], digit.joints[0]))
      if (digit.name === 'thumb') {
        const across = normalize([palmward[0] - hand.w[0] * 0.9, palmward[1] - hand.w[1] * 0.9, palmward[2] - hand.w[2] * 0.9])
        const axis = cross(dir, across)
        set(`thumb_01_${side}`, axisAngle(axis, 0.55 * fist))
        set(`thumb_02_${side}`, axisAngle(axis, 0.6 * fist))
        set(`thumb_03_${side}`, axisAngle(axis, 0.85 * fist))
      } else {
        const axis = cross(dir, palmward)
        set(`${digit.name}_01_${side}`, axisAngle(axis, 1.45 * fist))
        set(`${digit.name}_02_${side}`, axisAngle(axis, 1.65 * fist))
        set(`${digit.name}_03_${side}`, axisAngle(axis, 1.0 * fist))
      }
    }

    set(`thigh_${side}`, mul(rx(-(leg.flex ?? 0)), rz(sign * (leg.abd ?? 0)), ry(-sign * (leg.rot ?? 0))))
    set(`hip_half_${side}`, halfOf(out[bone(`thigh_${side}`)]))
    set(`thigh_twist_01_${side}`, ry(sign * (leg.rot ?? 0) * 0.5))
    const thighDir = sub(j.knee, j.hip), shinDir = sub(j.ankle, j.knee)
    const restKnee = Math.atan2(thighDir[2], -thighDir[1]) - Math.atan2(shinDir[2], -shinDir[1])
    set(`calf_${side}`, rx((leg.knee ?? 0) - restKnee))
    set(`foot_${side}`, mul(rx(-(leg.dorsi ?? 0)), rz(-sign * (leg.inversion ?? 0))))
    set(`ball_${side}`, rx(-(leg.toes ?? 0)))
  }
  return out
}

export type { Side }
