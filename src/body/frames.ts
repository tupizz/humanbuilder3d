/** Frames along the two-bone limbs. */
import type { Measures } from '../person/measure.ts'
import { cross, lerp, normalize, scale, sub, type Vec3 } from '../person/vec.ts'

export const SIDES = ['l', 'r'] as const
export type Side = (typeof SIDES)[number]
export const mirrorX = (p: Vec3): Vec3 => [-p[0], p[1], p[2]]

export interface LimbFrame { at(s: number): Vec3; u(s: number): Vec3; w(s: number): Vec3 }

/** Frame along a two-bone limb; `s` is 0 at the top joint, 1 at the middle one, 2 at the end. */
export function limbFrame(top: Vec3, middle: Vec3, end: Vec3, front: Vec3): LimbFrame {
  const d1 = normalize(sub(middle, top)), d2 = normalize(sub(end, middle))
  const dir = (s: number) => normalize(lerp(d1, d2, Math.max(0, Math.min(1, (s - 0.82) / 0.36))))
  const w = (s: number) => {
    const d = dir(s)
    const k = d[0] * front[0] + d[1] * front[1] + d[2] * front[2]
    return normalize(sub(front, scale(d, k)))
  }
  return {
    at: (s) => (s <= 1 ? lerp(top, middle, s) : lerp(middle, end, s - 1)),
    u: (s) => normalize(cross(w(s), dir(s))),
    w,
  }
}

export function armFrame(m: Measures, side: Side): LimbFrame {
  const flip = (p: Vec3) => (side === 'r' ? mirrorX(p) : p)
  const f = limbFrame(flip(m.joints.shoulder), flip(m.joints.elbow), flip(m.joints.wrist), [0, 0, 1])
  // angle zero points up and out (the back of the hand), ninety to the front (the thumb)
  // the mirrored frame turns the other way round, so the outer direction flips back
  return { at: f.at, u: (s) => (side === 'r' ? scale(f.u(s), -1) : f.u(s)), w: f.w }
}

export function legFrame(m: Measures, side: Side): LimbFrame {
  const flip = (p: Vec3) => (side === 'r' ? mirrorX(p) : p)
  return limbFrame(flip(m.joints.hip), flip(m.joints.knee), flip(m.joints.ankle), [0, 0, 1])
}
