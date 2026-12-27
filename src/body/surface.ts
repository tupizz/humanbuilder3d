/**
 * The drawn sections read as continuous surfaces: any height of the trunk and any point along a limb, at any
 * angle. They are the base of the standing form; named curves then pull away from them.
 */
import type { Measures } from '../person/measure.ts'
import { clamp, mix, type Person } from '../person/person.ts'
import { add, lerp, scale, type Vec3 } from '../person/vec.ts'
import { armFrame, legFrame } from './frames.ts'
import { around, armSections, composition, legSections, type LimbSection } from './sections.ts'

/** Factors the fit turns: trunk breadth, front and back reach at four heights, limb radius along the leg. */
export interface Fit {
  /** at buttock, waist, chest, upper chest */
  wide: number[]
  front: number[]
  back: number[]
  /** squareness of the outline, which gives the girth once breadth and depth are held */
  square: number[]
  /** at thigh top, above the knee, calf, ankle */
  leg: number[]
  /** at biceps, forearm, wrist */
  arm: number[]
}

export const neutralFit = (): Fit => ({ wide: [1, 1, 1, 1], front: [1, 1, 1, 1], back: [1, 1, 1, 1], square: [1, 1, 1, 1], leg: [1, 1, 1, 1], arm: [1, 1, 1] })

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
  /** z where the outline is widest */
  side: number
  e: number
  /** which fit factor the level follows */
  at: number
}

/** The survey's breadth of the chest leaves out the muscles beside it, which its girth includes. */
export const chestBreadth = (person: Person, m: Measures) =>
  m.breadth.chest * (1.015 + 0.015 * clamp(composition(person).muscle, 0, 2) + 0.15 * clamp(composition(person).fat, 0, 0.25))

export function trunkProfile(person: Person, m: Measures): Level[] {
  const c = composition(person)
  const s = m.stature / 1.7
  const h = m.heights
  const hip = m.breadth.hip / 2, waist = m.breadth.waist / 2, chest = chestBreadth(person, m) / 2
  const shoulder = m.breadth.biacromial / 2
  const topY = m.joints.shoulder[1] + 0.022 * s
  const holeY = armpitHeight(m)
  const mu = Math.max(-1, c.muscle)
  const pad = 0.08 * clamp(c.fat, 0, 0.3) * s
  // a deeper waist grows forwards, a deeper seat backwards
  const waistBack = 0.088 * s + 0.18 * (m.depth.waist - 0.2 * s)
  const waistFront = m.depth.waist - waistBack
  const seatFront = 0.099 * s + 0.12 * (m.depth.buttock - 0.235 * s)
  const seatBack = m.depth.buttock - seatFront
  const chestFront = 0.51 * m.depth.chest, chestBack = 0.49 * m.depth.chest
  const crest = h.iliocristale - 0.045 * s
  const rows: [number, number, number, number, number, number, number][] = [
    // y, half breadth, front, back, where the side is widest, squareness, fit station
    [h.crotch - 0.09 * s, hip * 0.965, 0.06 * s, -seatBack * 0.7, 0.002 * s, 2.25, 0],
    [h.crotch, hip * 0.988, 0.076 * s, -seatBack * 0.9, 0, 2.3, 0],
    [h.crotch + 0.026 * s, hip * 0.997, seatFront - 0.006 * s, -seatBack * 0.98, 0, 2.3, 0],
    [h.buttock + 0.006 * s, hip, seatFront, -seatBack, 0, 2.3, 0],
    [mix(h.buttock, crest, 0.5), mix(hip, waist, 0.2), seatFront, -mix(seatBack, waistBack, 0.26), 0.002 * s, 2.3, 0],
    [crest, mix(hip, waist, 0.62), waistFront, -mix(seatBack, waistBack, 0.72), 0.006 * s, 2.3, 1],
    [h.waist, waist, waistFront, -waistBack, 0.012 * s, 2.25, 1],
    [h.tenthRib + 0.012 * s, waist * mix(0.5, 0.62, clamp(c.belly * 6, 0, 1)) + chest * mix(0.48, 0.36, clamp(c.belly * 6, 0, 1)), mix(waistFront, chestFront, mix(0.55, 0.35, clamp(c.belly * 6, 0, 1))), -mix(waistBack, chestBack, 0.5), 0.01 * s, 2.3, 1],
    [h.chest - 0.055 * s, chest * 1.0, mix(waistFront, chestFront, mix(0.92, 0.75, clamp(c.belly * 6, 0, 1))), -chestBack * 0.95, 0.004 * s, 2.35, 2],
    [h.chest, chest, chestFront, -chestBack, -0.004 * s, 2.6, 2],
    [holeY, Math.max(chest * 1.07, m.joints.shoulder[0] * 0.95), chestFront * 0.96, -chestBack * 0.94, -0.01 * s, 2.6, 2],
    [(holeY + topY) / 2, shoulder * 0.8 + pad, (0.1 + 0.004 * mu) * s + pad, -0.099 * s - pad, 0.003 * s, 2.4, 3],
    [topY, shoulder * 0.8, 0.07 * s + pad * 0.6, -(0.068 + 0.004 * mu) * s - pad * 0.6, 0, 2.3, 3],
  ]
  return rows.map(([y, a, front, back, side, e, at]) => ({ y, a, front, back, side, e, at }))
}

export const armpitHeight = (m: Measures) => {
  const s = m.stature / 1.7
  return Math.max(m.heights.chest + 0.028 * s, Math.min(m.heights.axilla - 0.004 * s, m.joints.shoulder[1] + 0.022 * s - 0.075 * s))
}

/** Outline of the seat against a plain one: two masses fullest a third of the way out, hollow behind the hip joint. */
const SEAT: [number, number][] = [[0, 0.93], [0.12, 0.95], [0.24, 0.99], [0.36, 1.035], [0.48, 1.065], [0.62, 1.055], [0.76, 1.02], [0.88, 0.96], [1, 0.92]]

type Part = 'a' | 'front' | 'back' | 'side' | 'e'

/** The thigh's outline where it leaves the hip: a rounded ellipse level at `y`. */
export interface Thigh { y: number; x: number; z: number; wide: number; deep: number; gap: number }
export const ROUND = 2.15

/** How the thigh starts to taper under the hip: most behind, not at all in front. `down` is 0 at the crotch, 1 at the thigh's top ring. */
export const under = (phi: number, down: number) => 1 - down * down * (Math.cos(phi) > 0 ? 0.012 * Math.sin(phi) ** 2 : 0.012 + 0.058 * Math.cos(phi) ** 2)

/** Its outer side carries on the line of the hip and its girth is the surveyed one. */
export function thighTop(person: Person, m: Measures, trunk: Trunk, fit: Fit): Thigh {
  const s = m.stature / 1.7
  const outer = trunk.get(m.heights.crotch).a * 0.985
  const lean = Math.max(0, Math.min(1, (0.15 - person.fat) / 0.1))
  const gap = 0.0015 + 0.006 * lean * person.sex
  const wide = (outer - gap) / 2
  const mean = (m.girth.thigh * fit.leg[0]) / (2 * Math.PI * 1.02)
  const deep = Math.max(0.9 * wide, Math.min(1.7 * wide, Math.sqrt(Math.max(0, 2 * mean * mean - wide * wide))))
  return { y: m.heights.crotch - 0.085 * s, x: gap + wide, z: trunk.get(m.heights.buttock).front + 0.007 * s - deep, wide, deep, gap }
}

export class Trunk {
  private keys: Record<Part, [number, number][]>
  private seat: { high: number; full: number; crotch: number; s: number; cleft: number }
  /** the belly over the pelvis: from `low` it swells to the waist, in a slope on a lean person and in a dome on a heavy one */
  readonly belly: { low: number; high: number; heavy: number; power: number }
  constructor(levels: Level[], fit: Fit, m: Measures, person: Person) {
    const pick = (k: Part, factor: (l: Level) => number) => levels.map((l): [number, number] => [l.y, l[k] * factor(l)])
    this.keys = { a: pick('a', (l) => fit.wide[l.at]), front: pick('front', (l) => fit.front[l.at]), back: pick('back', (l) => fit.back[l.at]), side: pick('side', () => 1), e: pick('e', (l) => fit.square[l.at]) }
    const s = m.stature / 1.7
    this.waist = this.get(m.heights.waist).front
    this.seat = { high: m.heights.iliocristale - 0.045 * s, full: m.heights.buttock + 0.012 * s, crotch: m.heights.crotch, s, cleft: 0.034 * s }
    this.below = this.get(this.seat.full - 0.006 * s).front
    const t = Math.max(0, Math.min(1, (composition(person).belly - 0.02) / 0.16)), heavy = t * t * (3 - 2 * t)
    this.belly = { low: m.heights.crotch + mix(0.05, 0.1, heavy) * s, high: m.heights.waist, heavy, power: mix(1.35, 2.8, heavy) }
  }
  private last = { y: NaN, a: 0, front: 0, back: 0, side: 0, e: 0 }
  private waist = 0
  private below = 0
  /** asked many times in a row for the same height */
  get(y: number) {
    if (y === this.last.y) return this.last
    const k = this.keys
    return (this.last = { y, a: curve(k.a, y), front: curve(k.front, y), back: curve(k.back, y), side: curve(k.side, y), e: curve(k.e, y) })
  }
  /** reach in the middle; `lift` is how much higher the belly starts in the asked column */
  front(y: number, lift = 0): number {
    const { low, high, power } = this.belly
    if (y >= high) return this.get(y).front
    const top = this.seat.full - 0.006 * this.seat.s
    const below = y <= top ? this.get(y).front : this.below
    const t = Math.max(0, (y - low - lift) / (high - low - lift))
    return below + (this.waist - below) * (1 - (1 - t) ** power) ** (1 / power)
  }
  /** z of the outline at height `y` and distance `x` from the middle, in front (1) or behind (-1) */
  z(y: number, x: number, sign: 1 | -1, lift = 0): number {
    const { a, back, side, e } = this.get(y)
    const u = Math.min(0.9999, Math.abs(x) / a)
    if (sign > 0) return side + (this.front(y, lift) - side) * (1 - u ** e) ** (1 / e)
    const { high, full, crotch, s, cleft } = this.seat
    const t = Math.max(0, Math.min(1, (high - y) / (high - full)))
    const two = t * t * (3 - 2 * t)
    // the seat keeps its round sides however square the hips are
    const round = mix(e, 2.3 + 0.7 * (e - 2.3), two)
    const plain = (1 - u ** round) ** (1 / round)
    const z = side + (back - side) * plain * (1 + two * (curve(SEAT, u) - 1))
    // the cleft opens under the flat of the sacrum and deepens towards the crotch; above it runs the furrow of the spine
    const down = Math.max(0, Math.min(1, (full + 0.055 * s - y) / (full + 0.055 * s - crotch)))
    const near = Math.max(0, 1 - Math.abs(x) / (0.034 * s))
    const furrow = 0.007 * s * (1 - two) * Math.exp(-((x / (0.02 * s)) ** 2))
    return z + cleft * down ** 0.7 * near * near + furrow
  }
  /** point at height y and angle `t` from the front towards the person's left */
  at(y: number, t: number): Vec3 {
    const { a, e } = this.get(y)
    const sin = Math.sin(t)
    const x = a * Math.sign(sin) * Math.abs(sin) ** (2 / e)
    return [x, y, this.z(y, x, Math.cos(t) >= 0 ? 1 : -1)]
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

export function legOf(person: Person, m: Measures, fit: Fit, thigh: Thigh): Limb {
  const list = legSections(person, m)
  // the leg starts from the thigh's own outline, seen from its bone
  const hip = m.joints.hip, knee = m.joints.knee
  const s = (hip[1] - thigh.y) / (hip[1] - knee[1])
  const bone = lerp(hip, knee, s)
  const r = m.girth.thigh / (2 * Math.PI)
  const top = Array.from({ length: 8 }, (_, i) => {
    const phi = (i * Math.PI) / 4
    let low = 0, high = 0.4
    for (let k = 0; k < 20; k++) {
      const q = (low + high) / 2
      const u = Math.abs(bone[0] + q * Math.sin(phi) - thigh.x) / thigh.wide, v = Math.abs(bone[2] + q * Math.cos(phi) - thigh.z) / thigh.deep
      if (u ** ROUND + v ** ROUND < 1) low = q
      else high = q
    }
    return low / (r * fit.leg[0])
  })
  // from there it narrows to the muscles above the knee, later in front than behind
  const above = list[0]
  const between = (at: number, name: string, share: (front: number) => number): LimbSection => ({
    name, s: at, r, reach: top.map((v, i) => mix(v, (above.reach[i] * above.r) / r, share(Math.cos((i * Math.PI) / 4)))),
  })
  list.unshift(
    { name: 'thighTop', s, r, reach: top.map((v, i) => v * under((i * Math.PI) / 4, 1)) },
    between(0.5, 'thighMiddle', (front) => 0.18 - 0.1 * front),
    between(0.65, 'thighLow', (front) => 0.52 - 0.14 * front),
  )
  return new Limb(m, list, 'leg', [[0.3, fit.leg[0]], [0.9, fit.leg[1]], [1.3, fit.leg[2]], [1.85, fit.leg[3]]])
}

export function armOf(person: Person, m: Measures, fit: Fit): Limb {
  const list = armSections(person, m)
  return new Limb(m, list, 'arm', [[0.5, fit.arm[0]], [1.2, fit.arm[1]], [1.95, fit.arm[2]]])
}
