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

/** Where every bone stands in the list: a name put together in each frame costs more than the turn it is for. */
const named = <T extends string>(names: readonly T[], full: (name: T) => string = (name) => name) => Object.fromEntries(names.map((name) => [name, bone(full(name))])) as Record<T, number>
const MIDDLE = named(['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'neck_02', 'head'])
const AT = Object.fromEntries(SIDES.map((side) => {
  const all = (name: string, count: number) => Array.from({ length: count }, (_, i) => bone(`${name}_0${i + 1}_${side}`))
  return [side, {
    ...named(['clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball'], (name) => `${name}_${side}`),
    ...(Object.fromEntries(DIGITS.map((digit) => [digit, all(digit, 3)])) as Record<(typeof DIGITS)[number], number[]>),
    upperTwists: all('upperarm_twist', 4), lowerTwists: all('lowerarm_twist', 5), thighTwists: all('thigh_twist', 3),
  }]
})) as Record<(typeof SIDES)[number], Record<'clavicle' | 'upperarm' | 'lowerarm' | 'hand' | 'thigh' | 'calf' | 'foot' | 'ball', number> & Record<(typeof DIGITS)[number] | 'upperTwists' | 'lowerTwists' | 'thighTwists', number[]>>

export function learnedRotations(a: Angles, trunk: (t: Trunk, share: number) => Quat): Quat[] {
  const out: Quat[] = BONES.map(() => IDENTITY)
  out[MIDDLE.pelvis] = mul(ry(a.pelvis?.turn ?? 0), rz(a.pelvis?.list ?? 0), rx(a.pelvis?.tilt ?? 0))
  out[MIDDLE.spine_01] = trunk(a.spine ?? {}, 0.4)
  out[MIDDLE.spine_02] = trunk(a.spine ?? {}, 0.35)
  out[MIDDLE.spine_03] = trunk(a.spine ?? {}, 0.25)
  const neck = mul(trunk(a.neck ?? {}, 0.6), trunk(a.neck ?? {}, 0.4)), half = axisAngle(NECK_AXIS, near(twistAbout(neck, NECK_AXIS)) / 2)
  out[MIDDLE.neck_01] = mul(neck, inverse(half))
  out[MIDDLE.neck_02] = half
  out[MIDDLE.head] = trunk(a.head ?? {}, 1)

  for (const side of SIDES) {
    const sign = side === 'l' ? 1 : -1, arm = a[side]?.arm ?? {}, leg = a[side]?.leg ?? {}, rest = LIMBS[side], at = AT[side]

    const elevation = Math.acos(Math.max(-1, Math.min(1, Math.cos(arm.flex ?? 0) * Math.cos(arm.abd ?? 0))))
    const girdle = rz(sign * (Math.min(1, Math.max(0, elevation - GIRDLE.from) / GIRDLE.over) * GIRDLE.most + (arm.shrug ?? 0)))
    out[at.clavicle] = girdle
    const target = mul(rx(-(arm.flex ?? 0)), rz(sign * (arm.abd ?? 0)), ry(-sign * (arm.rot ?? 0)))
    const upper = mul(inverse(girdle), target, rest.upperarm)
    out[at.upperarm] = upper
    // the skin at the shoulder does not turn with the arm about itself, further down it does more and more
    const turned = near(about(rest.turns.upperarm, upper) - rest.turns.upperarm.still)
    for (let i = 0; i < 4; i++) out[at.upperTwists[i]] = axisAngle(rest.turns.upperarm.axis, -(1 - i / 4) * turned)

    out[at.lowerarm] = mul(inverse(rest.upperarm), rx(-(arm.elbow ?? 0.2)), rest.lowerarm)
    const pronation = axisAngle(DOWN, sign * (arm.pronation ?? 0))
    out[at.hand] = mul(inverse(rest.lowerarm), pronation, rz(-sign * (arm.wrist ?? 0)), rx(-(arm.deviation ?? 0)), rest.hand)
    for (let i = 1; i <= 5; i++) out[at.lowerTwists[i - 1]] = axisAngle(rest.fore, 0.2 * i * (sign * (arm.pronation ?? 0) - rest.pronation))

    for (const digit of DIGITS) {
      const closed = (arm.fist ?? 0) + (arm[digit] ?? 0)
      if (closed) rest.fingers[digit].forEach(({ axis, bend }, k) => (out[at[digit][k]] = axisAngle(v3(axis), closed * (FIST[digit === 'thumb' ? 'thumb' : 'finger'][k] - bend))))
    }
    if (arm.stretch) out[at.thumb[0]] = mul(inverse(rest.hand), rx(-arm.stretch * STRETCHED.apart), ry(sign * arm.stretch * STRETCHED.up), rest.hand, out[at.thumb[0]])

    const thigh = mul(rx(-(leg.flex ?? 0)), rz(sign * (leg.abd ?? 0)), ry(-sign * (leg.rot ?? 0)))
    out[at.thigh] = thigh
    const swung = near(about(rest.turns.thigh, thigh) - rest.turns.thigh.still)
    for (let i = 0; i < 3; i++) out[at.thighTwists[i]] = axisAngle(rest.turns.thigh.axis, -(0.75 - i / 4) * swung)
    out[at.calf] = rx(leg.knee ?? 0)
    out[at.foot] = mul(rx(-(leg.dorsi ?? 0)), rz(-sign * (leg.inversion ?? 0)))
    out[at.ball] = rx(-(leg.toes ?? 0))
  }
  return out
}
