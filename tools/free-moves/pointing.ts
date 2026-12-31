/** What 23 people do when they point, one set of numbers per trial. Angles in degrees, times in seconds. */
import { cross, dot, normalize, sub, type Vec3 } from '../../src/person/vec.ts'
import { deg, wrap } from '../../src/motion/real/legs.ts'
import type { PointMeasures, Range } from '../../src/motion/real/point.ts'
import { RATE, type Trial } from './bath.ts'

const bearing = (v: Vec3) => Math.atan2(v[0], v[2]) / deg, height = (v: Vec3) => Math.asin(Math.max(-1, Math.min(1, v[1]))) / deg
const turned = (from: number, to: number) => wrap((to - from) * deg) / deg
const apart = (a: Vec3, b: Vec3) => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b)) / deg
const way = (from: Vec3, to: Vec3) => normalize(sub(to, from))

/** Equal parts of the rise between the points of the curve. The player joins them with straight lines, so the more the smoother. */
export const STEPS = 40

export type Group = 'centre' | 'near' | 'far' | 'across'
/** `near` and `far` lie on the side of the pointing hand, about 35 and 70 degrees out. `across` is any target on the other side. */
export function groupOf({ hand, column }: Trial): Group {
  const left = 2 - column
  if (!left) return 'centre'
  if (left > 0 !== (hand === 'l')) return 'across'
  return Math.abs(left) === 1 ? 'near' : 'far'
}

/** Five samples at a time, which takes out most of the shake and none of the reach. */
const eased = (way: Vec3[]) => way.map((_, i) => {
  const near = way.slice(Math.max(0, i - 2), i + 3)
  return [0, 1, 2].map(k => near.reduce((a, p) => a + p[k], 0) / near.length) as Vec3
})

/** When something sets off: walk back from half its way to where it had come less than a twentieth of it. The recordings
 * shake too much from frame to frame to read this from the speed. */
export function onset(way: Vec3[], end: number) {
  const calm = eased(way), line = sub(calm[end], calm[0]), along = calm.slice(0, end + 1).map(p => dot(sub(p, calm[0]), line) / dot(line, line))
  let i = along.findIndex(x => x >= 0.5)
  while (i > 0 && along[i] >= 0.05) i--
  return i / RATE
}

export function measure(trial: Trial) {
  const { hand, frames, target } = trial, sign = hand === 'l' ? 1 : -1
  const frame = (t: number) => frames[Math.min(frames.length - 1, Math.max(0, Math.round(t * RATE)))]
  // The head can move before the hand does, so the start is the first frame and not the first of the rise.
  const first = frames[0], still = frame((trial.hold[0] + trial.hold[1]) / 2)
  const arm = (f: typeof first) => ({ shoulder: f.bodies[`${hand}_uarm`].at, elbow: f.bodies[`${hand}_larm`].at, wrist: f.bodies[`${hand}_hand`].at })
  const bend = (f: typeof first) => { const a = arm(f); return apart(sub(a.elbow, a.shoulder), sub(a.wrist, a.elbow)) }
  const heading = (f: typeof first, part: 'pelvis' | 'torso' | 'head') => bearing(f.bodies[part].axes.ahead)
  const middle = frames.indexOf(still), looks = frames.map(f => f.bodies.head.axes.ahead)
  const headTravel = apart(first.bodies.head.axes.ahead, still.bodies.head.axes.ahead)
  // A twentieth of 20 degrees is well above the shake. Heads that barely turn say nothing about time.
  const headAt = headTravel >= 20 ? onset(looks, middle) : undefined
  const handAt = onset(frames.map(f => sub(f.bodies[`${hand}_hand`].at, f.bodies.torso.at)), middle)

  // An arm that is already folded when the trial starts, near the face or on the hip, does not show how one is raised.
  const hanging = bend(frame(trial.up[0])) < 45
  const path = eased(frames.map(f => { const a = arm(f); return sub(a.wrist, a.shoulder) }))
  const at = (t: number) => Math.min(frames.length - 1, Math.round(t * RATE)), from = at(trial.up[0]), to = at(trial.up[1])
  let travelled = 0
  const travel = path.slice(from, to + 1).map((p, i) => travelled += i ? Math.hypot(...sub(p, path[from + i - 1])) : 0)

  const { shoulder } = arm(still), tip = still.markers[hand + 'IndexTip'], knuckle = still.markers[hand + 'HandIn'], { eye } = still
  // Where the shoulder is, seen from above in the axes of the chest: 0 straight out to the side, positive ahead.
  const swing = (f: typeof first) => {
    const { torso } = f.bodies, out = sub(arm(f).shoulder, torso.at)
    return Math.atan2(dot(out, torso.axes.ahead), -sign * dot(out, torso.axes.right)) / deg
  }
  const aside = bearing(way(first.bodies.head.at, target)), needed = turned(heading(first, 'head'), aside)
  const finger = knuckle && tip && way(knuckle, tip), line = tip && way(tip, target)
  const lateral = Math.abs(2 - trial.column) > 0
  const turn = (part: 'pelvis' | 'torso' | 'head') => turned(heading(first, part), heading(still, part))
  return {
    group: groupOf(trial), row: trial.row,
    // Where the target was at the start, seen from above: 0 straight ahead of the pelvis, positive on the side of the pointing arm.
    azimuth: sign * turned(heading(first, 'pelvis'), bearing(way(first.bodies.pelvis.at, target))),
    headLead: headAt === undefined ? undefined : handAt - headAt,
    rise: trial.up[1] - trial.up[0], hold: trial.hold[1] - trial.hold[0], fall: trial.down[1] - trial.down[0],
    elbow: bend(still),
    // Positive towards the side of the pointing arm. The first is in the room and the second on top of it.
    pelvis: sign * turn('pelvis'), chest: sign * wrap((turn('torso') - turn('pelvis')) * deg) / deg, clavicle: swing(still) - swing(first),
    headShare: lateral && Math.abs(needed) >= 20 ? wrap((turn('head') - turn('pelvis')) * deg) / deg / needed : undefined,
    fromEye: eye && tip && apart(way(eye, tip), way(eye, target)),
    fromShoulder: tip && apart(way(shoulder, tip), way(shoulder, target)),
    finger: finger && line && apart(finger, line),
    fingerUp: finger && line && height(finger) - height(line),
    fingerOut: finger && line && sign * turned(bearing(line), bearing(finger)),
    curve: hanging ? Array.from({ length: STEPS + 1 }, (_, i) => travel[Math.round((to - from) * i / STEPS)] / travelled) : undefined,
  }
}
export type Measures = ReturnType<typeof measure>

/** The value a share of the people stay under, between the two nearest. */
export function quantile(values: number[], p: number) {
  if (!values.length || !values.every(Number.isFinite)) throw new RangeError('No numbers to summarise')
  const v = values.toSorted((a, b) => a - b), x = p * (v.length - 1), i = Math.floor(x)
  return v[i] + (v[Math.min(v.length - 1, i + 1)] - v[i]) * (x - i)
}

/** The same progress without corners: its speed starts and ends at nothing and passes softly from one point to the next. */
export function smoothed(curve: number[]) {
  let speed = curve.map((_, i) => i && i < curve.length - 1 ? (curve[i + 1] - curve[i - 1]) / 2 : 0)
  // Each pass takes a quarter from either neighbour. Twelve reach about a sixteenth of the rise to each side.
  for (let pass = 0; pass < 12; pass++) speed = speed.map((v, i) => i && i < speed.length - 1 ? (speed[i - 1] + 2 * v + speed[i + 1]) / 4 : 0)
  let sum = 0
  const way = speed.map((v, i) => sum += i ? (speed[i - 1] + v) / 2 : 0)
  return way.map(x => x / sum)
}

/** First the median of each person's own trials, then how it spreads over the people: 10%, half and 90%. */
export function across(trials: { person: string; value: number | undefined }[], digits = 3): Range {
  const own = new Map<string, number[]>()
  for (const { person, value } of trials) if (value !== undefined) own.set(person, [...own.get(person) ?? [], value])
  const middles = Array.from(own.values(), values => quantile(values, 0.5))
  return [0.1, 0.5, 0.9].map(p => Number(quantile(middles, p).toFixed(digits))) as Range
}

/** More than this and the arm is not reaching out but folded with the hand near the face. */
export const FOLDED = 45

/** Each person contributes one pair of medians per column, however many times they reached for it. */
export function cellsOf<T extends { person: string; group: Group; azimuth: number }>(rows: T[], read: (r: T) => number) {
  const own = new Map<string, T[]>()
  for (const r of rows) own.set(r.person + ':' + r.group, [...own.get(r.person + ':' + r.group) ?? [], r])
  return Array.from(own.values(), list => ({
    person: list[0].person, x: quantile(list.map(r => r.azimuth), 0.5), y: quantile(list.map(read), 0.5),
  }))
}

export function fit(points: { x: number; y: number }[]) {
  const mean = (f: (p: (typeof points)[number]) => number) => points.reduce((a, p) => a + f(p), 0) / points.length
  const mx = mean(p => p.x), my = mean(p => p.y)
  const slope = mean(p => (p.x - mx) * (p.y - my)) / mean(p => (p.x - mx) ** 2)
  return (x: number) => my + slope * (x - mx)
}

/** What `point.json` holds. The library always points with the arm on the side of the target, so reaches across the body stay out. */
export function summary(trials: { person: string; measures: Measures }[]): PointMeasures {
  const kept = trials.filter(t => t.measures.group !== 'across')
  const of = (read: (m: Measures) => number | undefined, digits?: number) => across(kept.map(t => ({ person: t.person, value: read(t.measures) })), digits)
  const cells = cellsOf(kept.map(({ person, measures }) => ({ person, ...measures })), r => r.chest)
  const line = fit(cells), angles = cells.map(c => c.x)
  const none: Range = [0, 0, 0]
  const lead = of(m => m.headLead), spread = Array.from({ length: STEPS + 1 }, (_, i) => of(m => m.curve?.[i], 6))
  const lines = [0, 1, 2].map(k => smoothed(spread.map(r => r[k])))
  return {
    headLead: [Math.max(0, lead[0]), lead[1], lead[2]], rise: of(m => m.rise), fall: of(m => m.fall),
    curve: spread.map((_, i) => lines.map(line => Number(line[i].toFixed(4))) as Range),
    elbow: of(m => m.elbow < FOLDED ? m.elbow : undefined, 1), chest: of(m => m.chest, 1), headShare: of(m => m.headShare),
    // Without a marker on the body the shoulder hardly leaves the chest, and the panel was out of everybody's reach.
    clavicle: none, clearance: none,
    chestLine: {
      min: Math.round(Math.min(...angles)), max: Math.round(Math.max(...angles)),
      intercept: Number(line(0).toFixed(2)), slope: Number((line(1) - line(0)).toFixed(4)),
    },
    eyeError: of(m => m.elbow < FOLDED ? m.fromEye : undefined, 1),
    index: {
      up: of(m => m.elbow < FOLDED ? m.fingerUp : undefined, 1)[1],
      out: of(m => m.elbow < FOLDED ? m.fingerOut : undefined, 1)[1],
    },
  }
}
