/** Rest position of every bone for a measured person. */
import type { Measures } from '../person/measure.ts'
import { lerp, type Vec3 } from '../person/vec.ts'
import { mirrorX, SIDES } from './frames.ts'
import { handLayout } from './extremities.ts'
import { bone, BONES } from './skeleton.ts'

export function restJoints(m: Measures): Vec3[] {
  if (m.rest) return m.rest.map((p) => [...p])
  const j = m.joints
  const out: Vec3[] = BONES.map(() => [0, 0, 0])
  const set = (name: string, p: Vec3) => (out[bone(name)] = p)
  for (const name of ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'neck_02', 'head', 'jaw'] as const) set(name, j[name])
  set('eye_l', j.eye)
  set('eye_r', mirrorX(j.eye))
  for (const side of SIDES) {
    const flip = (p: Vec3) => (side === 'r' ? mirrorX(p) : p)
    const s = (name: string, p: Vec3) => set(`${name}_${side}`, flip(p))
    s('clavicle', j.clavicle)
    s('scapula', j.scapula)
    s('upperarm', j.shoulder)
    s('upperarm_twist_01', j.shoulder)
    s('lowerarm', j.elbow)
    s('lowerarm_twist_01', lerp(j.elbow, j.wrist, 0.35))
    s('lowerarm_twist_02', lerp(j.elbow, j.wrist, 0.7))
    s('hand', j.wrist)
    s('thigh', j.hip)
    s('hip_half', j.hip)
    s('shoulder_half', j.shoulder)
    s('thigh_twist_01', j.hip)
    s('calf', j.knee)
    s('calf_twist_01', lerp(j.knee, j.ankle, 0.55))
    s('foot', j.ankle)
    s('ball', j.ball)
    for (const digit of handLayout(m, side).digits) {
      if (digit.name === 'thumb') digit.joints.slice(0, 3).forEach((p, i) => set(`thumb_0${i + 1}_${side}`, p))
      else digit.joints.slice(0, 4).forEach((p, i) => set(`${digit.name}_${i === 0 ? 'metacarpal' : `0${i}`}_${side}`, p))
    }
  }
  return out
}
