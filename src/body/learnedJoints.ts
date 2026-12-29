/**
 * Anatomical angles to bone rotations on the learned body. Its limbs rest their own way, so each has a fixed turn
 * that takes it to the neutral the angles start from: arm hanging, elbow straight, thumb ahead.
 */
import { BODY_TABLE } from '../person/bodyTable.ts'
import type { Vec3 } from '../person/vec.ts'
import { SIDES } from './frames.ts'
import type { Angles, Trunk } from './joints.ts'
import { axisAngle, IDENTITY, inverse, mul, rx, ry, rz, type Quat } from './quat.ts'
import { bone, BONES } from './skeleton.ts'

const v3 = (v: readonly number[]) => v as unknown as Vec3
const q4 = (v: readonly number[]) => v as unknown as Quat

/** How far this turn goes about the bone itself, the first axis of the model's joint. */
const about = (frame: { parent: Quat; rest: Quat }, q: Quat) => {
  const [x, y, z, w] = mul(inverse(frame.parent), q, frame.rest)
  return Math.atan2(2 * (y * z + x * w), 1 - 2 * (x * x + y * y))
}
/** the angle of `q` about a unit axis */
const twistAbout = (q: Quat, axis: Vec3) => 2 * Math.atan2(q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2], q[3])
const near = (angle: number) => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI))

const NECK_AXIS = v3(BODY_TABLE.neckAxis)
const DOWN: Vec3 = [0, -1, 0]
export const DIGITS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const
/** how far each joint of a digit is bent in a fist */
const FIST = { thumb: [0.55, 0.6, 0.85], finger: [1.45, 1.65, 1] }
/** radians that a thumb stretched all the way out goes from the index, and from under the palm into its plane */
const STRETCHED = { apart: 0.8, up: 0.45 }

const LIMBS = Object.fromEntries(SIDES.map((side) => {
  const t = BODY_TABLE.limbs[side], turn = (name: 'upperarm' | 'thigh') => {
    const f = { parent: q4(t.turns[name].parent), rest: q4(t.turns[name].rest) }
    return { ...f, axis: v3(t.turns[name].axis), still: about(f, IDENTITY) }
  }
  const lowerarm = q4(t.lowerarm), hand = q4(t.hand)
  return [side, {
    upperarm: q4(t.upperarm), lowerarm, hand, fore: v3(t.fore), fingers: t.fingers, turns: { upperarm: turn('upperarm'), thigh: turn('thigh') },
    pronation: near(twistAbout(mul(lowerarm, inverse(hand)), DOWN)),
  }]
})) as Record<(typeof SIDES)[number], { upperarm: Quat; lowerarm: Quat; hand: Quat; fore: Vec3; fingers: (typeof BODY_TABLE.limbs)['l']['fingers'] | (typeof BODY_TABLE.limbs)['r']['fingers']; turns: Record<'upperarm' | 'thigh', { parent: Quat; rest: Quat; axis: Vec3; still: number }>; pronation: number }>

/** The girdle: full at 0.57 rad once the arm is 1.6 rad above where it starts to follow. */
const GIRDLE = { from: 0.52, over: 1.6, most: 0.57 }

export function learnedRotations(a: Angles, trunk: (t: Trunk, share: number) => Quat): Quat[] {
  const out: Quat[] = BONES.map(() => IDENTITY), set = (name: string, q: Quat) => (out[bone(name)] = q)
  set('pelvis', mul(ry(a.pelvis?.turn ?? 0), rz(a.pelvis?.list ?? 0), rx(a.pelvis?.tilt ?? 0)))
  set('spine_01', trunk(a.spine ?? {}, 0.4))
  set('spine_02', trunk(a.spine ?? {}, 0.35))
  set('spine_03', trunk(a.spine ?? {}, 0.25))
  const neck = mul(trunk(a.neck ?? {}, 0.6), trunk(a.neck ?? {}, 0.4)), half = axisAngle(NECK_AXIS, near(twistAbout(neck, NECK_AXIS)) / 2)
  set('neck_01', mul(neck, inverse(half)))
  set('neck_02', half)
  set('head', trunk(a.head ?? {}, 1))

  for (const side of SIDES) {
    const sign = side === 'l' ? 1 : -1, arm = a[side]?.arm ?? {}, leg = a[side]?.leg ?? {}, rest = LIMBS[side]

    const elevation = Math.acos(Math.max(-1, Math.min(1, Math.cos(arm.flex ?? 0) * Math.cos(arm.abd ?? 0))))
    const girdle = rz(sign * (Math.min(1, Math.max(0, elevation - GIRDLE.from) / GIRDLE.over) * GIRDLE.most + (arm.shrug ?? 0)))
    set(`clavicle_${side}`, girdle)
    const target = mul(rx(-(arm.flex ?? 0)), rz(sign * (arm.abd ?? 0)), ry(-sign * (arm.rot ?? 0)))
    const upper = mul(inverse(girdle), target, rest.upperarm)
    set(`upperarm_${side}`, upper)
    // the skin at the shoulder does not turn with the arm about itself, further down it does more and more
    const turned = near(about(rest.turns.upperarm, upper) - rest.turns.upperarm.still)
    ;[1, 0.75, 0.5, 0.25].forEach((share, i) => set(`upperarm_twist_0${i + 1}_${side}`, axisAngle(rest.turns.upperarm.axis, -share * turned)))

    set(`lowerarm_${side}`, mul(inverse(rest.upperarm), rx(-(arm.elbow ?? 0.2)), rest.lowerarm))
    const pronation = axisAngle(DOWN, sign * (arm.pronation ?? 0))
    set(`hand_${side}`, mul(inverse(rest.lowerarm), pronation, rz(-sign * (arm.wrist ?? 0)), rx(-(arm.deviation ?? 0)), rest.hand))
    for (let i = 1; i <= 5; i++) set(`lowerarm_twist_0${i}_${side}`, axisAngle(rest.fore, 0.2 * i * (sign * (arm.pronation ?? 0) - rest.pronation)))

    for (const digit of DIGITS) {
      const closed = (arm.fist ?? 0) + (arm[digit] ?? 0)
      if (closed) rest.fingers[digit].forEach(({ axis, bend }, k) => set(`${digit}_0${k + 1}_${side}`, axisAngle(v3(axis), closed * (FIST[digit === 'thumb' ? 'thumb' : 'finger'][k] - bend))))
    }
    if (arm.stretch) set(`thumb_01_${side}`, mul(inverse(rest.hand), rx(-arm.stretch * STRETCHED.apart), ry(sign * arm.stretch * STRETCHED.up), rest.hand, out[bone(`thumb_01_${side}`)]))

    const thigh = mul(rx(-(leg.flex ?? 0)), rz(sign * (leg.abd ?? 0)), ry(-sign * (leg.rot ?? 0)))
    set(`thigh_${side}`, thigh)
    const swung = near(about(rest.turns.thigh, thigh) - rest.turns.thigh.still)
    ;[0.75, 0.5, 0.25].forEach((share, i) => set(`thigh_twist_0${i + 1}_${side}`, axisAngle(rest.turns.thigh.axis, -share * swung)))
    set(`calf_${side}`, rx(leg.knee ?? 0))
    set(`foot_${side}`, mul(rx(-(leg.dorsi ?? 0)), rz(-sign * (leg.inversion ?? 0))))
    set(`ball_${side}`, rx(-(leg.toes ?? 0)))
  }
  return out
}
