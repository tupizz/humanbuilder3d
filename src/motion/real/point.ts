/** All angles in a group summary are degrees, times seconds and lengths metres.
 * No body or individual marker path is needed to draw a reach. */
import { clamp, mix } from '../../person/person.ts'
import { createRng } from '../../person/rng.ts'
import { gentle } from './legs.ts'

export type Range = [low: number, median: number, high: number]
interface Timing {
  headLead: Range
  rise: Range
  fall: Range
  curve: Range[] | 'gentle'
  headShare: Range
  clearance: Range
}
export interface PointMeasures extends Timing {
  elbow: Range
  clavicle: Range
  chest: Range
}

/** Only for redirecting an existing presentation take. The gains disappear with that take. */
export interface Presentation extends Timing {
  presentation: {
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
}
export type PointData = PointMeasures | Presentation

function range(r: Range, min = -Infinity, max = Infinity) {
  return Array.isArray(r) && r.length === 3 && r.every(Number.isFinite) &&
    min <= r[0] && r[0] <= r[1] && r[1] <= r[2] && r[2] <= max
}

export function validPoint(data: PointData, clips: number) {
  if (!data || !range(data.headLead, 0) || !range(data.rise, 0) || !range(data.fall, 0) ||
    !data.rise[0] || !data.fall[0] || !range(data.headShare, 0, 1) || !range(data.clearance, 0)) return false
  const { curve } = data
  if (curve !== 'gentle' && !(Array.isArray(curve) && curve.length >= 2 &&
    curve.every((r, i) => range(r, 0, 1) && (!i || r.every((x, j) => x >= curve[i - 1][j]))) &&
    curve[0][2] === 0 && curve.at(-1)![0] === 1)) return false
  if ('presentation' in data) {
    const p = data.presentation
    return p && clips === 1 && [p.duration, p.elbowGain, p.rotationGain, p.clavicleGain, p.clavicleLimit,
      p.chestGain, p.chestLimit, p.headLimit].every(n => Number.isFinite(n) && n > 0) &&
      Array.isArray(p.elbowLimits) && p.elbowLimits.length === 2 &&
      range([p.elbowLimits[0], ...p.elbowLimits], 0, 145)
  }
  return clips === 0 && range(data.elbow, 0, 145) && range(data.clavicle, -90, 90) && range(data.chest, -45, 45)
}

/** One percentile for the whole progress curve, so random draws cannot reverse it. */
export function planPoint(data: PointData, seed: number) {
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
  const rise = sample(data.rise, 'rise')
  return {
    headLead: sample(data.headLead, 'headLead'), rise, fall: sample(data.fall, 'fall'), progress,
    clearance: sample(data.clearance, 'clearance'), headShare: sample(data.headShare, 'headShare'),
    duration: 'presentation' in data ? data.presentation.duration : rise,
    guide: 'presentation' in data ? data.presentation : undefined,
    held: 'presentation' in data ? undefined : {
      elbow: sample(data.elbow, 'elbow'), clavicle: sample(data.clavicle, 'clavicle'), chest: sample(data.chest, 'chest'),
    },
  }
}
export type PointPlan = ReturnType<typeof planPoint>
