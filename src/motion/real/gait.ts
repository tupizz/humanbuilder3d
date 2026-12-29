/** The measured strides of many people as a few numbers (learn.py), and one person's own among them. */
import { clamp, type Person } from '../../person/person.ts'
import { SIDES, TAU, type Side } from './legs.ts'

export interface Curves {
  harmonics: number
  samples: number
  body: string[]
  foot: string[]
  scale: string[]
  [gait: string]: any
}
/** curves that do the same on the left and on the right step, and those that change sides */
const EVEN = ['height', 'ahead', 'tilt', 'flex', 'look'], ODD = ['aside', 'list', 'turn', 'side', 'twist', 'roll', 'face']

/** Share of the recorded unevenness that a stride gets. All of it, on top of what the planner adds, set one stride 40 mm and
 *  7 degrees apart from the next; 1503 pairs of strides of 137 people differ by 29 mm and 3.9 degrees (raw.py). */
const UNEVEN = 0.45
/** the same for how long a foot stands: from one stride to the next people change that by 10 thousandths of a second, and
 *  the planner brings most of it */
const TIMING = 0.2

const BENT = (5 * Math.PI) / 180
/** One gait of one person: a row of numbers for any speed, and its curves. */
export class Gait {
  private readonly c: Curves
  private readonly gait: { steer: number[][]; people: number[][]; speeds: number[]; sides?: number[][]; changes?: number[][]; strides?: number[][]; hand?: number[][]; pace?: { by: number[]; spread: number } }
  /** half of what the left does and the right does not */
  private readonly half: Float64Array
  /** how the present stride of each side differs from the usual one, and where that is going */
  private readonly now: Record<Side, Float64Array>
  private readonly next: Record<Side, Float64Array>
  private readonly fixed: Float64Array
  readonly row: Float64Array
  constructor(c: Curves, name: string, person: Person, bmi: number, stature: number, draw: number[]) {
    this.c = c
    this.gait = c[name]
    const n = this.gait.steer[0].length
    this.fixed = new Float64Array(n)
    this.row = new Float64Array(n)
    const old = Math.max(0, person.age - 55) / 20
    this.old = old
    const by = [1, 0, 0, (person.age - 45) / 20, old, clamp((bmi - 24) / 5, -1.5, 4), person.sex - 0.5, clamp((stature - 1.7) / 0.1, -2.2, 2.2), 0]
    this.gait.steer.forEach((r, k) => r.forEach((v, i) => (this.fixed[i] += v * by[k])))
    // nobody is drawn who lands on a knee more bent than nine of ten people do: 5 degrees over the middle one
    const lands = c.body.length * (2 * c.harmonics + 1) + (c.foot.indexOf('swingKnee') + 1) * c.samples - 1
    const bent = this.gait.people.reduce((a, r, k) => a + r[lands] * (draw[k] ?? 0), 0), kept = Math.min(1, BENT / Math.max(1e-6, bent))
    this.gait.people.forEach((r, k) => r.forEach((v, i) => (this.fixed[i] += v * (draw[k] ?? 0) * (name === 'walk' && bent > 0 ? kept : 1))))
    this.standing = n - c.scale.length + c.scale.indexOf('stance')
    this.half = new Float64Array(n)
    this.gait.sides?.forEach((r, k) => r.forEach((v, i) => (this.half[i] += v * (draw[k + 5] ?? 0))))
    this.now = { l: new Float64Array(n), r: new Float64Array(n) }
    this.next = { l: new Float64Array(n), r: new Float64Array(n) }
    this.stride = Math.abs(Math.round((draw[0] ?? 0) * 40))
    const pace = this.gait.pace
    if (pace) this.chosen = clamp([1, by[3], old, by[5], by[6], by[7]].reduce((a, v, k) => a + v * pace.by[k], 0) + pace.spread * 0.6 * (draw[8] ?? 0), 0.7, 1.7)
    this.at(0.43)
  }
  /** the speed this person takes when nobody asks for one, metres a second */
  readonly chosen: number = 1.26
  private froude = 0.43
  /** where the row says how long a foot stands */
  private readonly standing: number
  private stride: number
  /** A new stride of one side begins: the next of the measured ones, in the order somebody walked them. */
  begin(side: Side) {
    const { changes, strides } = this.gait
    if (!changes || !strides) return
    const by = strides[this.stride++ % strides.length], to = this.next[side].fill(0)
    changes.forEach((r, k) => r.forEach((v, i) => (to[i] += v * by[k] * (i === this.standing ? TIMING : UNEVEN))))
  }
  settle(dt: number) {
    const k = 1 - Math.exp(-9 * dt)
    for (const side of SIDES) for (let i = 0; i < this.row.length; i++) this.now[side][i] += (this.next[side][i] - this.now[side][i]) * k
  }
  private own(i: number, side?: Side) {
    return side ? this.row[i] + (side === 'l' ? this.half[i] : -this.half[i]) + this.now[side][i] : this.row[i]
  }
  private readonly old: number
  /** `froude` = speed / sqrt(g * leg). Outside the measured speeds the nearest measured one is used. */
  at(froude: number) {
    const s = this.gait.steer, v = (clamp(froude, this.gait.speeds[0], this.gait.speeds[1]) - 0.43) / 0.1
    this.froude = v
    for (let i = 0; i < this.row.length; i++) this.row[i] = this.fixed[i] + s[1][i] * v + (s[2] ? s[2][i] * v * v + s[8][i] * this.old * v : 0)
    return this
  }
  get slowest() {
    return this.gait.speeds[0]
  }
  body(name: string, phase: number, swing = 1, side: Side = 'l'): number {
    const H = this.c.harmonics, o = this.c.body.indexOf(name) * (2 * H + 1)
    const first = ODD.includes(name) ? 1 : EVEN.includes(name) ? 2 : 1, step = first === 1 && !ODD.includes(name) ? 1 : 2
    let y = ODD.includes(name) ? 0 : this.row[o]
    for (let h = first; h <= H; h += step) y += swing * (this.row[o + h] * Math.cos(TAU * h * phase) + this.row[o + H + h] * Math.sin(TAU * h * phase))
    // the uneven part has every harmonic: it is what makes the second half of a stride unlike the first
    const u = (i: number) => this.own(i, side) - this.row[i]
    y += swing * u(o)
    for (let h = 1; h <= H; h++) y += swing * (u(o + h) * Math.cos(TAU * h * phase) + u(o + H + h) * Math.sin(TAU * h * phase))
    return y
  }
  /** how far the hand swings ahead of the line of the forearm, seen from the side */
  hand(phase: number): number {
    const H = this.c.harmonics, h = this.gait.hand
    if (!h) return 0
    let y = 0
    for (let k = 1; k <= H; k++) y += (h[0][k] + h[1][k] * this.froude) * Math.cos(TAU * k * phase) + (h[0][H + k] + h[1][H + k] * this.froude) * Math.sin(TAU * k * phase)
    return y
  }
  mean(name: string): number {
    return this.row[this.c.body.indexOf(name) * (2 * this.c.harmonics + 1)]
  }
  foot(name: string, u: number, side?: Side): number {
    const M = this.c.samples, o = this.c.body.length * (2 * this.c.harmonics + 1) + this.c.foot.indexOf(name) * M
    // Catmull-Rom through the samples
    const x = clamp(u, 0, 1) * (M - 1), i = Math.min(M - 2, Math.floor(x)), t = x - i
    const q = (k: number) => this.own(o + k, side)
    const p = (k: number) => (k < 0 ? 2 * q(0) - q(1) : k >= M ? 2 * q(M - 1) - q(M - 2) : q(k))
    const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)]
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  }
  scale(name: string, side?: Side): number {
    return this.own(this.row.length - this.c.scale.length + this.c.scale.indexOf(name), side)
  }
}

/** Ten steady numbers of one person: how they differ from everybody else. */
export function drawOf(seed: number, n = 10): number[] {
  let s = (seed * 2654435761) >>> 0
  const next = () => ((s = (Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5) >>> 0), ((s ^ (s >>> 14)) >>> 0) / 4294967296)
  return Array.from({ length: n }, () => clamp(Math.sqrt(-2 * Math.log(next() + 1e-9)) * Math.cos(TAU * next()), -1.6, 1.6))
}
