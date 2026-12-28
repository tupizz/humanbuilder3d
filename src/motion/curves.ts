/**
 * The measured shape of one leg over a stride: thigh from the vertical, knee and ankle, in degrees, from foot
 * contact. Walking, running and stairs are the same kind of curve, so the engine treats them alike.
 */
import { ANKLE, ANKLE_SD, HIP, HIP_SD, KNEE, KNEE_SD, PELVIS_TILT, SPEEDS } from './gaitData.ts'
import { RUNNING, STAIRS } from './studies.ts'

export interface Leg3 { thigh: number; knee: number; ankle: number }

export interface Cycle {
  thigh: number[]
  knee: number[]
  ankle: number[]
  thighSd: number[]
  kneeSd: number[]
  ankleSd: number[]
}

/** Smooth periodic sample of a curve whose last point repeats the first. */
export function sampleCurve(values: number[], phase: number): number {
  const n = values.length - 1
  const x = (((phase % 1) + 1) % 1) * n
  const i = Math.floor(x), t = x - i
  const at = (k: number) => values[((k % n) + n) % n]
  const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2)
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}

const KEYS = ['thigh', 'knee', 'ankle', 'thighSd', 'kneeSd', 'ankleSd'] as const

function blend(a: Cycle, b: Cycle, t: number): Cycle {
  if (t <= 0) return a
  if (t >= 1) return b
  const n = Math.max(a.knee.length, b.knee.length)
  const at = (row: number[], i: number) => sampleCurve(row, i === n - 1 ? 0 : i / (n - 1))
  return Object.fromEntries(KEYS.map((k) => [k, Array.from({ length: n }, (_, i) => at(a[k], i) * (1 - t) + at(b[k], i) * t)])) as unknown as Cycle
}

const WALK: Cycle[] = SPEEDS.map((_, i) => ({
  thigh: HIP[i].map((v) => v - PELVIS_TILT), knee: KNEE[i], ankle: ANKLE[i], thighSd: HIP_SD[i], kneeSd: KNEE_SD[i], ankleSd: ANKLE_SD[i],
}))

const between = (value: number, stops: number[], cycles: Cycle[]): Cycle => {
  let i = 0
  while (i < stops.length - 2 && value > stops[i + 1]) i++
  return blend(cycles[i], cycles[i + 1], (value - stops[i]) / (stops[i + 1] - stops[i]))
}

/** The cycles asked for last: a step keeps its speed and riser and asks for its cycle a dozen times a frame, which took a quarter of the time of somebody on stairs. */
function kept(make: (value: number) => Cycle): (value: number) => Cycle {
  const got = new Map<number, Cycle>()
  return (value) => {
    let cycle = got.get(value)
    if (!cycle) {
      if (got.size >= 64) got.delete(got.keys().next().value!)
      got.set(value, (cycle = make(value)))
    }
    return cycle
  }
}

export const walkCycle = kept((speed) => between(speed, SPEEDS, WALK))

export const runCycle = kept((speed) => between(speed, [2.5, 3.5], [RUNNING['2.5'], RUNNING['3.5']]))

/** One riser of each study in order of height; below the lowest the curve goes over into level walking. */
const climbing = (direction: 'up' | 'down') => {
  const rows = STAIRS.filter((s) => s.direction === direction).sort((a, b) => a.riser - b.riser), stops = [0, ...rows.map((s) => s.riser)], cycles = [walkCycle(SPEEDS[0]), ...rows]
  return kept((riser) => between(Math.min(riser, stops[stops.length - 1]), stops, cycles))
}
const CLIMBING = { up: climbing('up'), down: climbing('down') }
export const stairCycle = (direction: 'up' | 'down', riser: number): Cycle => CLIMBING[direction](riser)

export const legAt = (c: Cycle, phase: number): Leg3 => ({ thigh: sampleCurve(c.thigh, phase), knee: sampleCurve(c.knee, phase), ankle: sampleCurve(c.ankle, phase) })
