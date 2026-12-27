/**
 * The drawn sections read as continuous surfaces: any height of the trunk and any point along a limb, at any
 * angle. They are the base of the standing form; named curves then pull away from them.
 */
import type { Measures } from '../person/measure.ts'
import { mix, type Person } from '../person/person.ts'
import { add, scale, type Vec3 } from '../person/vec.ts'
import { armFrame, legFrame } from './frames.ts'
import { around, armSections, composition, legSections, type LimbSection } from './sections.ts'

/** Factors the fit turns: trunk breadth, front and back reach at four heights, limb radius along the leg. */
export interface Fit {
  /** at buttock, waist, chest, upper chest */
  wide: number[]
  front: number[]
  back: number[]
  /** at thigh top, above the knee, calf, ankle */
  leg: number[]
  /** at biceps, forearm, wrist */
  arm: number[]
}

export const neutralFit = (): Fit => ({ wide: [1, 1, 1, 1], front: [1, 1, 1, 1], back: [1, 1, 1, 1], leg: [1, 1, 1, 1], arm: [1, 1, 1] })

/** Smooth cubic through [x, value] keys, each slope taken from the two neighbours; clamped outside them. */
export function curve(keys: [number, number][], x: number): number {
  const n = keys.length
  if (x <= keys[0][0]) return keys[0][1]
  if (x >= keys[n - 1][0]) return keys[n - 1][1]
  let i = 1
  while (x > keys[i][0]) i++
  const [x1, v1] = keys[i - 1], [x2, v2] = keys[i]
  const slope = (k: number) => {
    const a = keys[Math.max(0, k - 1)], b = keys[Math.min(n - 1, k + 1)]
    return (b[1] - a[1]) / (b[0] - a[0])
  }
  const h = x2 - x1, t = (x - x1) / h
  return (2 * t ** 3 - 3 * t * t + 1) * v1 + (t ** 3 - 2 * t * t + t) * h * slope(i - 1) + (3 * t * t - 2 * t ** 3) * v2 + (t ** 3 - t * t) * h * slope(i)
}

export interface Level {
  y: number
  /** half breadth, front and back reach along z, and squareness of the outline */
  a: number
  front: number
  back: number
  e: number
  /** which fit factor the level follows */
  at: number
}

export function trunkProfile(person: Person, m: Measures): Level[] {
  const c = composition(person)
  const s = m.stature / 1.7
  const h = m.heights
  const hip = m.breadth.hip / 2, waist = m.breadth.waist / 2, chest = m.breadth.chest / 2
  const shoulder = m.breadth.biacromial / 2
  const topY = m.joints.shoulder[1] + 0.022 * s
  const holeY = armpitHeight(m)
  const f = c.female, mu = Math.max(-1, c.muscle)
  const belly = c.belly, low = c.low
  const rows: [number, number, number, number, number, number][] = [
    // y, half breadth, front, back, squareness, fit station
    [h.crotch - 0.03 * s, hip * 0.86, 0.078 * s, -0.092 * s - 0.02 * low, 2.2, 0],
    [h.crotch + 0.05 * s, hip * 0.985, (0.097 + 0.02 * belly) * s, -(0.126 + 0.04 * low + 0.006 * f) * s, 2.3, 0],
    [h.buttock, hip, (0.104 + 0.02 * belly) * s, -(0.132 + 0.045 * low + 0.006 * f) * s, 2.3, 0],
    [h.iliocristale - 0.035 * s, hip * mix(0.5, 0.42, f) + waist * mix(0.5, 0.58, f), (0.102 + 0.14 * belly) * s, -(0.092 + 0.02 * low) * s, 2.3, 1],
    [h.waist, waist, (0.092 + 0.14 * belly) * s, -(0.086 + 0.012 * belly) * s, 2.25, 1],
    [h.tenthRib + 0.012 * s, waist * 0.45 + chest * 0.52, (0.1 + 0.07 * belly) * s, -0.096 * s, 2.3, 1],
    [h.chest - 0.055 * s, chest * 0.95, (0.117 + 0.02 * c.fat) * s, -0.108 * s, 2.35, 2],
    [h.chest, chest, (0.118 + 0.02 * c.fat) * s, -0.115 * s, 2.4, 2],
    [holeY, chest, (0.114 + 0.008 * mu) * s, -0.112 * s, 2.45, 2],
    [(holeY + topY) / 2, shoulder * 0.74, (0.102 + 0.004 * mu) * s, -0.096 * s, 2.4, 3],
    [topY, shoulder * 0.8, 0.07 * s, -(0.068 + 0.004 * mu) * s, 2.3, 3],
  ]
  return rows.map(([y, a, front, back, e, at]) => ({ y, a, front, back, e, at }))
}

export const armpitHeight = (m: Measures) => {
  const s = m.stature / 1.7
  return Math.max(m.heights.chest + 0.028 * s, Math.min(m.heights.axilla - 0.004 * s, m.joints.shoulder[1] + 0.022 * s - 0.075 * s))
}

export class Trunk {
  private keys: Record<'a' | 'front' | 'back' | 'e', [number, number][]>
  constructor(levels: Level[], fit: Fit) {
    const pick = (k: 'a' | 'front' | 'back' | 'e', factor: (l: Level) => number) => levels.map((l): [number, number] => [l.y, l[k] * factor(l)])
    this.keys = { a: pick('a', (l) => fit.wide[l.at]), front: pick('front', (l) => fit.front[l.at]), back: pick('back', (l) => fit.back[l.at]), e: pick('e', () => 1) }
  }
  get(y: number) {
    const k = this.keys
    return { a: curve(k.a, y), front: curve(k.front, y), back: curve(k.back, y), e: curve(k.e, y) }
  }
  /** point at height y and angle `t` from the front towards the person's left */
  at(y: number, t: number): Vec3 {
    const { a, front, back, e } = this.get(y)
    const sin = Math.sin(t), cos = Math.cos(t)
    const zc = (front + back) / 2
    const half = cos >= 0 ? front - zc : zc - back
    return [a * Math.sign(sin) * Math.abs(sin) ** (2 / e), y, zc + half * Math.sign(cos) * Math.abs(cos) ** (2 / e)]
  }
}

/** A limb as one surface: `s` along the two bones, `phi` in degrees around them. */
export class Limb {
  private radius: [number, number][]
  private reach: [number, number][][]
  private frame
  private kind: 'arm' | 'leg'
  constructor(m: Measures, sections: LimbSection[], kind: 'arm' | 'leg', factors: [number, number][]) {
    this.kind = kind
    this.frame = kind === 'arm' ? armFrame(m, 'l') : legFrame(m, 'l')
    this.radius = sections.map((q) => [q.s, q.r * curve(factors, q.s)])
    this.reach = Array.from({ length: 8 }, (_, i) => sections.map((q): [number, number] => [q.s, q.reach[i]]))
  }
  /** left limb; the right one is its mirror */
  at(s: number, phi: number, grow = 1): Vec3 {
    const eight = this.reach.map((keys) => curve(keys, s))
    const r = curve(this.radius, s) * around(eight, phi / 360) * grow
    const a = (phi * Math.PI) / 180
    // legs: angle zero in front, ninety outwards; arms: zero outwards, ninety in front
    const u = this.kind === 'arm' ? this.frame.u(s) : [0, 0, 1] as Vec3
    let w: Vec3
    if (this.kind === 'arm') w = this.frame.w(s)
    else {
      const u0 = this.frame.u(s)
      w = u0[0] >= 0 ? u0 : scale(u0, -1)
    }
    return add(add(this.frame.at(s), scale(u, r * Math.cos(a))), scale(w, r * Math.sin(a)))
  }
  centre(s: number): Vec3 {
    return this.frame.at(s)
  }
}

export function legOf(person: Person, m: Measures, fit: Fit): Limb {
  const list = legSections(person, m)
  return new Limb(m, list, 'leg', [[0.3, fit.leg[0]], [0.9, fit.leg[1]], [1.3, fit.leg[2]], [1.85, fit.leg[3]]])
}

export function armOf(person: Person, m: Measures, fit: Fit): Limb {
  const list = armSections(person, m)
  return new Limb(m, list, 'arm', [[0.5, fit.arm[0]], [1.2, fit.arm[1]], [1.95, fit.arm[2]]])
}
