/** A ball that rolls across the floor to a place, round whoever stands in its way, and slows down as it goes. */
import { clamp } from '../person/person.ts'

export const RADIUS = 0.11
/** metres from the middle of a person's feet: the least to pass at, and to stop at */
const PASS = 0.42, STOP = 0.72
const SLOWING = 0.9, FASTEST = 2.6
type Point = [number, number]

const away = (p: Point, from: Point, least: number): Point => {
  const d = Math.hypot(p[0] - from[0], p[1] - from[1])
  if (d >= least) return p
  const k = d > 1e-3 ? least / d : 0
  return k ? [from[0] + (p[0] - from[0]) * k, from[1] + (p[1] - from[1]) * k] : [from[0], from[1] + least]
}

/** The nearest place to `to` where a ball may stop. */
export function stopAt(to: Point, people: Point[]): Point {
  let p = to
  for (let i = 0; i < 40; i++) for (const c of people) p = away(p, c, STOP)
  return p
}

/** A smooth way from one place to another that keeps clear of everybody: a string pulled tight round them. */
export function way(from: Point, to: Point, people: Point[]): Point[] {
  const n = Math.max(8, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.04))
  const across: Point = [to[1] - from[1], from[0] - to[0]]
  const points = Array.from({ length: n + 1 }, (_, i): Point => {
    // off the straight line by a hair, so that somebody right in the middle is passed on one side
    const u = i / n, bow = 0.01 * Math.sin(Math.PI * u)
    return [from[0] + (to[0] - from[0]) * u + across[0] * bow, from[1] + (to[1] - from[1]) * u + across[1] * bow]
  })
  for (let round = 0; round < 300; round++) {
    for (let i = 1; i < n; i++) {
      let p: Point = [(points[i - 1][0] + points[i + 1][0]) / 2, (points[i - 1][1] + points[i + 1][1]) / 2]
      for (const c of people) p = away(p, c, PASS)
      points[i] = p
    }
  }
  return points
}

export class Ball {
  at: Point
  velocity: Point = [0, 0]
  /** seconds in its present state, moving or still */
  since = 0
  private path: Point[] = []
  private gone: number[] = []
  private done = 0
  private slowing = SLOWING

  constructor(at: Point) {
    this.at = at
  }

  roll(to: Point, people: Point[]) {
    this.path = way(this.at, stopAt(to, people), people)
    this.gone = this.path.map(() => 0)
    for (let i = 1; i < this.path.length; i++) this.gone[i] = this.gone[i - 1] + Math.hypot(this.path[i][0] - this.path[i - 1][0], this.path[i][1] - this.path[i - 1][1])
    this.done = 0
    // a long way is rolled no faster, only with less slowing
    this.slowing = Math.min(SLOWING, FASTEST ** 2 / (2 * this.length))
    this.since = 0
  }

  private get length() {
    return Math.max(1e-6, this.gone.at(-1) ?? 0)
  }

  step(dt: number) {
    this.since += dt
    if (!this.path.length) return
    const left = this.length - this.done
    const speed = Math.sqrt(2 * this.slowing * left)
    if (left < 0.002) {
      this.path = []
      this.velocity = [0, 0]
      this.since = 0
      return
    }
    this.done += Math.min(left, speed * dt - Math.min(speed * dt, (this.slowing * dt * dt) / 2))
    let i = 1
    while (i < this.path.length - 1 && this.gone[i] < this.done) i++
    const a = this.path[i - 1], b = this.path[i]
    const u = clamp((this.done - this.gone[i - 1]) / (this.gone[i] - this.gone[i - 1] || 1), 0, 1)
    const to: Point = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]
    this.velocity = [(to[0] - this.at[0]) / dt, (to[1] - this.at[1]) / dt]
    this.at = to
  }
}
