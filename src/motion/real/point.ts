/** All angles in a group summary are degrees, times seconds and lengths metres.
 * No body or individual marker path is needed to draw a reach. */
import { clamp, mix } from '../../person/person.ts'
import { createRng } from '../../person/rng.ts'
import { deg, gentle } from './legs.ts'
import type { Take } from './gesture.ts'

export type Range = [low: number, median: number, high: number]
export interface PointMeasures {
  headLead: Range
  rise: Range
  fall: Range
  curve: Range[] | 'gentle'
  headShare: Range
  clearance: Range
  elbow: Range
  clavicle: Range
  chest: Range
  chestLine?: { min: number; max: number; intercept: number; slope: number }
  eyeError?: Range
  index?: { up: number; out: number }
  presentation?: Presentation
}

/** Only for redirecting an existing presentation take. The gains disappear with that take. */
export interface Presentation {
  duration: number
  elbowGain: number
  elbowLimits: [number, number]
  rotationGain: number
  clavicleGain: number
  clavicleLimit: number
  chestGain: number
  chestLimit: number
  headLimit: number
}

function range(r: Range, min = -Infinity, max = Infinity) {
  return Array.isArray(r) && r.length === 3 && r.every(Number.isFinite) &&
    min <= r[0] && r[0] <= r[1] && r[1] <= r[2] && r[2] <= max
}

export function validPoint(data: PointMeasures | undefined, clips: number) {
  if (!data || !range(data.headLead, 0) || !range(data.rise, 0) || !range(data.fall, 0) ||
    !data.rise[0] || !data.fall[0] || !range(data.headShare, 0, 1) || !range(data.clearance, 0)) return false
  if (!range(data.elbow, 0, 145) || !range(data.clavicle, -90, 90) || !range(data.chest, -45, 45)) return false
  if ('index' in data && (!data.index || ![data.index.up, data.index.out].every(n => Number.isFinite(n) && Math.abs(n) <= 90))) return false
  if ('eyeError' in data && !range(data.eyeError!, 0, 90)) return false
  if ('chestLine' in data) {
    const line = data.chestLine
    if (!line || ![line.min, line.max, line.intercept, line.slope].every(Number.isFinite) ||
      line.min >= line.max || line.min < -180 || line.max > 180) return false
  }
  const { curve } = data
  if (curve !== 'gentle' && !(Array.isArray(curve) && curve.length >= 2 &&
    curve.every((r, i) => range(r, 0, 1) && (!i || r.every((x, j) => x >= curve[i - 1][j]))) &&
    curve[0][2] === 0 && curve.at(-1)![0] === 1)) return false
  if ('presentation' in data) {
    const p = data.presentation
    return !!p && clips === 1 && [p.duration, p.elbowGain, p.rotationGain, p.clavicleGain, p.clavicleLimit,
      p.chestGain, p.chestLimit, p.headLimit].every(n => Number.isFinite(n) && n > 0) &&
      Array.isArray(p.elbowLimits) && p.elbowLimits.length === 2 &&
      range([p.elbowLimits[0], ...p.elbowLimits], 0, 145)
  }
  return clips === 0
}

// Preserve the shape of a presentation around its last frame. With aggregate
// measurements the requested hold angles apply directly, with no calibration.
const elbowOf = (p: Presentation, radians: number) => clamp(radians * p.elbowGain, p.elbowLimits[0] * deg, p.elbowLimits[1] * deg)
const shoulderOf = (p: Presentation, x: number) => clamp(x * (p.clavicleGain / 10), 0, p.clavicleLimit)
const chestOf = (p: Presentation, x: number) => p.chestLimit * Math.tanh(p.chestGain * x / (10 * p.chestLimit))

export function presentationHold(p: Presentation, take: Take) {
  const row = take.rows.at(-1)!, body = take.body.at(-1)!
  return {
    elbow: elbowOf(p, row[take.side === 'l' ? 3 : 10] * deg / 10) / deg,
    clavicle: shoulderOf(p, body[6]),
    chest: chestOf(p, body[2]),
  }
}

/** One percentile for the whole progress curve, so random draws cannot reverse it. */
export function planPoint(data: PointMeasures, seed: number, take?: Take) {
  const sample = ([low, middle, high]: Range, key: string) => {
    if (low === high) return middle
    const q = createRng(seed, 'gesture.point.' + key).next() * 2
    return q < 1 ? mix(low, middle, q) : mix(middle, high, q - 1)
  }
  const knots = data.curve === 'gentle' ? undefined : data.curve.map(r => sample(r, 'curve'))
  const progress = (t: number) => {
    if (!knots) return gentle(t)
    if (t <= 0 || t >= 1) return clamp(t, 0, 1)
    const x = t * (knots.length - 1), i = Math.floor(x)
    return mix(knots[i], knots[i + 1], x - i)
  }
  const rise = sample(data.rise, 'rise'), guide = data.presentation
  const anchor = guide ? presentationHold(guide, take!) : { elbow: 0, clavicle: 0, chest: 0 }
  const elbow = sample(data.elbow, 'elbow') - anchor.elbow
  const clavicle = sample(data.clavicle, 'clavicle') - anchor.clavicle
  const line = data.chestLine
  const chest = sample(data.chest, 'chest') - (line ? data.chest[1] : anchor.chest)
  return {
    headLead: sample(data.headLead, 'headLead'), rise, fall: sample(data.fall, 'fall'), progress,
    clearance: sample(data.clearance, 'clearance'), headShare: sample(data.headShare, 'headShare'),
    sight: data.eyeError && { miss: data.eyeError[1], up: data.index?.up ?? 0, out: data.index?.out ?? 0 },
    guide, duration: guide?.duration ?? rise,
    elbow: (radians: number) => elbow * deg + (guide ? elbowOf(guide, radians) : 0),
    clavicle: (x: number) => clavicle + (guide ? shoulderOf(guide, x) : 0),
    chest: (x: number, azimuth = 0) => chest + (line ? line.intercept + line.slope * clamp(azimuth, line.min, line.max) :
      guide ? chestOf(guide, x) : 0),
  }
}
export type PointPlan = ReturnType<typeof planPoint>
