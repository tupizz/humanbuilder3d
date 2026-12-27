/**
 * The surface as drawn: named cross-sections of the trunk, legs and arms, each shaped from anatomy. Muscle
 * and fat move these sections; the tape and the calipers then scale the measured ones onto their targets.
 */
import type { Measures } from '../person/measure.ts'
import { clamp, mix, type Person } from '../person/person.ts'

export interface Build {
  /** muscle above (positive) or below the usual for the sex, about one unit per standard deviation */
  muscle: number
  /** fat above the usual for a lean adult of the sex, as a share of body mass */
  fat: number
  female: number
  belly: number
  low: number
  /** 1 for a body whose muscles show, 0 when fat hides them */
  defined: number
}

export function composition(person: Person): Build {
  const female = 1 - person.sex
  const muscle = clamp((person.muscle - (16.3 + 3.7 * person.sex)) / (1.4 + 0.4 * person.sex), -2, 2.6)
  const fat = clamp(person.fat - (0.2 - 0.07 * person.sex), -0.1, 0.32)
  const defined = clamp(1 - fat * 6 + female * -0.3, 0, 1)
  return { muscle, fat, female, belly: Math.max(0, fat) * (0.45 + person.fatPattern), low: Math.max(0, fat) * (1.45 - person.fatPattern), defined }
}

/** Value of a closed curve through `values`, evenly spaced around the circle, at angle `t` in turns. */
export function around(values: number[], t: number): number {
  const n = values.length
  const x = ((t % 1) + 1) % 1 * n
  const i = Math.floor(x), f = x - i
  const at = (k: number) => values[(k + n) % n]
  const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2)
  return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f)
}

/** How far a limb section reaches from the bone, in units of the radius its girth would have as a circle. */
export interface LimbSection {
  name: string
  /** 0 at the top joint, 1 at the middle one, 2 at the end */
  s: number
  /** metres of the unit */
  r: number
  /** front, outer front, outer, outer back, back, inner back, inner, inner front */
  reach: number[]
}

/** A section from its four sides; a diagonal not given lies on the ellipse through its two neighbours. */
function reach(front: number, outer: number, back: number, inner: number, diagonal: (number | undefined)[] = []): number[] {
  const ellipse = (a: number, b: number) => Math.SQRT2 / Math.hypot(1 / a, 1 / b)
  const d = [ellipse(front, outer), ellipse(outer, back), ellipse(back, inner), ellipse(inner, front)].map((v, i) => diagonal[i] ?? v)
  return [front, d[0], outer, d[1], back, d[2], inner, d[3]]
}

export function legSections(person: Person, m: Measures): LimbSection[] {
  const c = composition(person)
  const turn = 2 * Math.PI
  const thigh = m.girth.thigh / turn
  const knee = (m.girth.lowerThigh * mix(0.93, 0.92, person.sex)) / turn
  const calf = m.girth.calf / turn
  const ankle = m.girth.ankle / turn
  const above = m.girth.lowerThigh / turn
  const j = m.joints
  // the fold of the groin, where the leg leaves the trunk
  const fold = (j.hip[1] - (m.heights.crotch - 0.028 * (m.stature / 1.7))) / (j.hip[1] - j.knee[1])
  const mu = 0.045 * c.muscle * (0.4 + 0.6 * c.defined)
  const d = c.defined
  const soft = clamp(c.low * 2, 0, 0.5)
  const list: [string, number, number, number[]][] = [
    ['groin', fold * 0.72, thigh, reach(0.62, 0.92, 1.3, 0.92 + soft * 0.1)],
    ['thighTop', fold * 1.1, thigh, reach(0.72, 1.0 + 0.2 * soft * c.female, 1.16, 1.0 + soft * 0.3)],
    ['thighHigh', 0.34, thigh, reach(1.02 + mu, 0.99 + soft * 0.25 * c.female, 0.91 + mu * 0.5, 0.94 + soft * 0.3)],
    ['thighMiddle', 0.5, thigh, reach(0.99 + mu, 0.9 + mu, 0.85 + mu * 0.5, 0.82 + soft * 0.3)],
    ['thighLow', 0.66, thigh, reach(0.84 + mu * 0.5, 0.77 + mu * 0.7, 0.73, 0.73 + soft * 0.2)],
    ['teardrop', 0.8, above, reach(1.0, 0.98, 0.95, 1.02 + soft * 0.3, [0.96, 0.95, 0.96, 1.08 + 0.07 * d + mu])],
    ['abovePatella', 0.9, knee, reach(1.04, 0.95, 0.92, 1.02 + soft * 0.4, [0.96, 0.93, 0.93, 1.05])],
    ['patella', 0.99, knee, reach(1.15 - soft * 0.2, 0.99, 0.82 + soft * 0.3, 1.06 + soft * 0.4, [0.93, 0.99, 0.99, 0.95])],
    ['joint', 1.07, knee, reach(0.94, 0.93, 0.84 + soft * 0.3, 0.98 + soft * 0.3, [0.82, 0.95, 0.95, 0.83])],
    ['tubercle', 1.14, calf, reach(0.87, 0.9, 0.94, 0.87, [0.83, 0.94, 0.9, 0.79])],
    ['calfHead', 1.25, calf, reach(0.74, 0.93 + mu, 1.17 + mu, 0.98 + mu, [0.8, 1.08 + mu, 1.1 + mu, 0.73])],
    ['calfMiddle', 1.36, calf, reach(0.68, 0.88 + mu * 0.5, 1.13 + mu * 0.5, 1.02 + mu, [0.77, 0.98, 1.12 + mu, 0.74])],
    ['calfEnd', 1.5, calf, reach(0.63, 0.77, 0.86, 0.82, [0.71, 0.77, 0.86, 0.67])],
    ['soleus', 1.65, calf, reach(0.56, 0.6, 0.67, 0.58, [0.62, 0.59, 0.63, 0.54])],
    ['tendon', 1.79, ankle, reach(0.93, 0.88, 1.13, 0.86, [0.96, 0.73 + soft * 0.3, 0.73 + soft * 0.3, 0.9])],
    ['malleoli', 1.91, ankle, reach(0.99, mix(0.92, 1.04, person.sex), 1.15, mix(0.93, 1.05, person.sex), [1.0, 0.72 + soft * 0.3, 0.74 + soft * 0.3, 1.05])],
  ]
  return list.map(([name, s, r, to]) => ({ name, s, r, reach: to }))
}

/** Arm sections; angle zero is the outer side (back of the hand), a quarter turn is the front. */
export function armSections(person: Person, m: Measures): LimbSection[] {
  const c = composition(person)
  const turn = 2 * Math.PI
  const upper = (m.girth.biceps * 0.915) / turn
  const fore = (m.girth.forearm * 0.93) / turn
  const wrist = m.girth.wrist / turn
  const elbow = wrist * 0.75 + upper * 0.42 + 0.004 * person.fat
  const mu = 0.05 * c.muscle * (0.4 + 0.6 * c.defined)
  const d = c.defined
  const soft = clamp(c.fat * 1.5, 0, 0.3)
  // out, front, in, back
  const list: [string, number, number, [number, number, number, number]][] = [
    ['shoulderCap', 0.05, upper, [1.28 + mu, 1.24 + mu, 0.85, 1.24 + mu]],
    ['deltoid', 0.19, upper, [1.2 + mu, 1.1 + mu, 0.9, 1.1 + mu]],
    ['deltoidEnd', 0.36, upper, [1.04 + mu * 0.5, 1.02, 0.95 + soft, 1.02 + soft]],
    ['biceps', 0.52, upper, [0.95, 1.08 + mu, 0.94, 1.04 + mu + soft]],
    ['upperLow', 0.68, upper, [0.91, 0.99 + mu, 0.9, 0.99 + soft]],
    ['aboveElbow', 0.82, upper, [0.85, 0.86, 0.85, 0.87 + soft * 0.5]],
    ['epicondyles', 0.94, elbow, [1.06, 0.93, 1.1, 0.96]],
    ['elbow', 1.01, elbow, [1.05, 0.9, 1.06, 1.1 - soft * 0.3]],
    ['belowElbow', 1.1, fore, [0.99, 0.92, 0.94, 0.88]],
    ['forearmHigh', 1.21, fore, [1.02 + mu * 0.6, 1.13 + mu * 0.5, 0.99 + mu * 0.5, 0.9]],
    ['forearmMiddle', 1.38, fore, [0.88, 1.06, 0.87, 0.82]],
    ['forearmLow', 1.56, fore, [0.72, 0.86, 0.7, 0.7]],
    ['beforeWrist', 1.74, wrist, [0.86, 1.08, 0.84, 0.86]],
    ['wristBone', 1.9, wrist, [0.82 + 0.06 * d, 1.12, 0.74, 0.8]],
    ['wrist', 2.0, wrist, [0.77, 1.15, 0.75, 0.77]],
  ]
  return list.map(([name, s, r, [out, front, inner, back]]) => ({ name, s, r, reach: reach(out, front, inner, back) }))
}

/** One level of the trunk: its outline is a superellipse, pushed or pulled at named columns. */
export interface TrunkLevel {
  name: string
  y: number
  /** half breadth, and how far the front and back reach along z */
  a: number
  front: number
  back: number
  e: number
  garment?: boolean
  /** [angle in degrees from the front, metres outwards along the radius] */
  marks: [number, number][]
}

/** Columns of the trunk ring, 15 degrees apart: how far a mark at `angle` reaches a column at `at`. */
export const mark = (level: TrunkLevel, at: number): number =>
  level.marks.reduce((sum, [angle, amount]) => sum + amount * Math.exp(-(((Math.abs(at) - angle) / 17) ** 2)), 0)

export function trunkLevels(person: Person, m: Measures): TrunkLevel[] {
  const c = composition(person)
  const s = m.stature / 1.7
  const h = m.heights
  const hip = m.breadth.hip / 2, waist = m.breadth.waist / 2, chest = m.breadth.chest / 2
  const shoulder = m.breadth.biacromial / 2
  const topY = m.joints.shoulder[1] + 0.022 * s
  const holeY = Math.max(h.chest + 0.028 * s, Math.min(h.axilla - 0.004 * s, topY - 0.075 * s))
  const f = c.female, mu = Math.max(-1, c.muscle), d = c.defined
  const belly = c.belly, low = c.low
  const bust = f * clamp(0.55 + 2.6 * (c.fat + 0.02), 0.3, 1.5)
  const pec = (1 - f) * (0.001 + 0.002 * Math.max(0, mu) + 0.02 * Math.max(0, c.fat))
  type Row = Omit<TrunkLevel, 'marks' | 'a' | 'front' | 'back'> & { a: number; front: number; back: number; marks?: [number, number][] }
  const rows: Row[] = [
    // under the buttocks: tucked in behind, which makes the fold
    { name: 'root', y: h.crotch + 0.012 * s, a: hip * 0.985, front: 0.092, back: -0.122 - 0.03 * low - 0.006 * f, e: 2.3, garment: true, marks: [[180, -0.028], [148, 0.012 + 0.006 * f]] },
    { name: 'buttock', y: h.buttock, a: hip, front: 0.106 + 0.02 * belly, back: -0.132 - 0.045 * low - 0.006 * f, e: 2.35, garment: true, marks: [[180, -0.034], [148, 0.016 + 0.004 * f], [45, -0.004]] },
    { name: 'hip', y: Math.max(h.buttock + 0.045 * s, h.trochanter + 0.045 * s), a: hip * 0.975, front: 0.104 + 0.05 * belly, back: -0.118 - 0.03 * low, e: 2.3, garment: true, marks: [[180, -0.018], [148, 0.008]] },
    { name: 'belly', y: h.iliocristale - 0.035 * s, a: hip * mix(0.5, 0.42, f) + waist * mix(0.5, 0.58, f), front: 0.098 + 0.17 * belly, back: -0.09 - 0.02 * low, e: 2.3, garment: true, marks: [[180, -0.008], [155, 0.004], [105, 0.012 * low + 0.04 * belly]] },
    { name: 'waist', y: h.waist, a: waist, front: 0.092 + 0.14 * belly, back: -0.086 - 0.012 * belly, e: 2.25, marks: [[180, -0.009 - 0.002 * mu], [155, 0.006], [0, -0.003], [105, 0.03 * belly]] },
    { name: 'rib', y: h.tenthRib + 0.012 * s, a: waist * 0.45 + chest * 0.52, front: 0.1 + 0.07 * belly, back: -0.096, e: 2.3, marks: [[180, -0.007 - 0.002 * mu], [155, 0.005], [45, 0.004 * (1 - f)], [0, -0.004 * d], [90, 0.004 * Math.max(0, mu)]] },
    { name: 'underchest', y: h.chest - 0.055 * s, a: chest * 0.95, front: 0.119 + 0.02 * c.fat, back: -0.108, e: 2.35, garment: true, marks: [[180, -0.006], [155, 0.004], [35, 0.004 * bust - 0.004 * f], [0, -0.0015]] },
    { name: 'chest', y: h.chest, a: chest, front: 0.118 + 0.02 * c.fat, back: -0.115, e: 2.4, garment: true, marks: [[35, pec + 0.044 * bust], [0, -0.0015 - 0.006 * bust], [180, -0.005], [130, 0.003]] },
    { name: 'axilla', y: holeY, a: chest * 1.0, front: 0.119 + 0.008 * mu + 0.008 * bust, back: -0.112, e: 2.45, garment: true, marks: [[30, pec + 0.008 * bust], [0, -0.002], [180, -0.005], [135, 0.006 + 0.004 * mu]] },
    { name: 'upperChest', y: (holeY + topY) / 2, a: shoulder * 0.74, front: 0.104 + 0.004 * mu, back: -0.096, e: 2.4, garment: true, marks: [[180, -0.004], [135, 0.006], [0, -0.001]] },
    { name: 'acromion', y: topY, a: shoulder * 0.8, front: 0.07, back: -0.068 - 0.004 * mu, e: 2.3, garment: true, marks: [[180, -0.004], [145, 0.008 + 0.005 * mu], [35, 0.01], [0, -0.008]] },
  ]
  return rows.map((r) => ({ ...r, front: r.front * s, back: r.back * s, marks: (r.marks ?? []).map(([at, v]) => [at, v * s]) }))
}
