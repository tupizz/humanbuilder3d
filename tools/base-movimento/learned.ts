/**
 * Road B: curves learned from measured people, laid over our own engine.
 *
 * The engine (src/motion/mover.ts) goes on deciding where and when each foot lands, how the centre of mass travels
 * and which way to go. The curves say what the body does meanwhile: height and angles of the pelvis, bend of the
 * trunk, arms, roll of the foot on the floor and its path through the air. One solver joins the two.
 */
import type { Angles } from '../../src/body/joints.ts'
import { localRotations } from '../../src/body/joints.ts'
import { handLayout } from '../../src/body/extremities.ts'
import { axisAngle, inverse, mul, rotate, type Quat } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import { footShape, goalSole, planted, type FootShape } from '../../src/motion/feet.ts'
import { Mover, type Command, type Frame, type Step } from '../../src/motion/mover.ts'
import { centreOfMass, solve, type ArmGoal, type FootGoal, type Rig } from '../../src/motion/solver.ts'
import type { Person } from '../../src/person/person.ts'
import { clamp, mix } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'

const G = 9.81, deg = Math.PI / 180, TAU = Math.PI * 2
const SIDES = ['l', 'r'] as const
type Side = 'l' | 'r'
const smooth = (t: number) => ((t = clamp(t, 0, 1)), t * t * (3 - 2 * t))
/** Hips up and ahead of the plan, shares of the leg: a steady part and, in the walk, one that comes and goes with every step.
 *  A run has none: with both feet off the floor nothing can hurry the body or hold it back.
 *  It is what makes hip and knee bend as in the recordings once feet and mass are the engine's; found by fit.ts. */
export const FIT = { walk: { up: 0.0036, ahead: 0.0157, cos: 0.0052, sin: -0.03 }, run: { up: -0.006, ahead: 0.15 } }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** How long a leg lets itself be pulled: it never comes quite straight, and gets there without a corner. */
export const stretch = (d: number, L: number) => {
  const soft = 0.992 * L, room = 0.0072 * L
  return d < soft ? d : soft + room * (1 - Math.exp(-(d - soft) / room))
}

/** How far a hip has to come down for its ankle to be `far` away. */
export const lower = (ankle: Vec3, hip: Vec3, far: number) => {
  const flat = Math.hypot(ankle[0] - hip[0], ankle[2] - hip[2]), high = hip[1] - ankle[1]
  return Math.max(0, high - Math.sqrt(Math.max(0.2, far * far - flat * flat)))
}

/** How much further its toes point down than asked: a shin that leans more than the ankle bends lifts the heel. */
export const heelLift = (world: Frame['world'], side: 'l' | 'r', goal: FootGoal) => goal.pitch - Math.asin(clamp(rotate(world.rotation[bone(`foot_${side}`)], [0, 0, 1])[1], -1, 1))

export interface Curves {
  harmonics: number
  samples: number
  body: string[]
  foot: string[]
  scale: string[]
  [gait: string]: any
}
/** Height, speed and acceleration at `t` on the way from one state to another, `T` seconds later. */
function between(a: Fall, b: Fall, T: number, t: number): Fall {
  const u = clamp(t / T, 0, 1), d = b.y - a.y - a.v * T - (a.a * T * T) / 2, dv = (b.v - a.v - a.a * T) * T, da = (b.a - a.a) * T * T
  const c3 = 10 * d - 4 * dv + da / 2, c4 = -15 * d + 7 * dv - da, c5 = 6 * d - 3 * dv + da / 2
  return {
    y: a.y + a.v * T * u + (a.a * (T * u) ** 2) / 2 + c3 * u ** 3 + c4 * u ** 4 + c5 * u ** 5,
    v: a.v + a.a * T * u + (3 * c3 * u ** 2 + 4 * c4 * u ** 3 + 5 * c5 * u ** 4) / T,
    a: a.a + (6 * c3 * u + 12 * c4 * u ** 2 + 20 * c5 * u ** 3) / (T * T),
  }
}
interface Fall { y: number; v: number; a: number }
/** how quickly the height of the body follows the treads, a second */
const CARRY = 14

/** curves that do the same on the left and on the right step, and those that change sides */
const EVEN = ['height', 'ahead', 'tilt', 'flex', 'look'], ODD = ['aside', 'list', 'turn', 'side', 'twist', 'roll', 'face']

/** Share of the recorded unevenness that a stride gets. All of it, on top of what the planner adds, set one stride 40 mm and
 *  7 degrees apart from the next; 1503 pairs of strides of 137 people differ by 29 mm and 3.9 degrees (raw.py). */
const UNEVEN = 0.6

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
    this.gait.people.forEach((r, k) => r.forEach((v, i) => (this.fixed[i] += v * (draw[k] ?? 0))))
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
  private stride: number
  /** A new stride of one side begins: the next of the measured ones, in the order somebody walked them. */
  begin(side: Side) {
    const { changes, strides } = this.gait
    if (!changes || !strides) return
    const by = strides[this.stride++ % strides.length], to = this.next[side].fill(0)
    changes.forEach((r, k) => r.forEach((v, i) => (to[i] += v * by[k] * UNEVEN)))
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

/** Keeps forearms and hands out of the trunk and the thighs of bodies unlike the measured ones, without a jerk. */
export class Clearance {
  private readonly rig: Rig
  readonly out: Record<Side, number> = { l: 0, r: 0 }
  constructor(rig: Rig) {
    this.rig = rig
  }
  free(arm: ArmGoal, side: Side): ArmGoal {
    const by = this.out[side]
    return { ...arm, abd: (arm.abd ?? 0) + by, rot: (arm.rot ?? 0) - by * 1.2 }
  }
  /** Lifts an arm that went in by as much as it takes; true if the pose has to be solved again. */
  lift(posed: { world: Frame['world'] }, sides: readonly Side[] = SIDES): boolean {
    const m = this.rig.measures, at = (n: string) => posed.world.position[bone(n)]
    const r = (girth: number) => girth / TAU
    let again = false
    for (const side of sides) {
      const shoulder = at(`upperarm_${side}`), elbow = at(`lowerarm_${side}`), wrist = at(`hand_${side}`), tip = at(`middle_01_${side}`)
      let by = 0
      const limbs: [Vec3, Vec3, number][] = [[at('pelvis'), at('spine_03'), Math.min(m.depth.waist, m.breadth.waist) / 2], ...SIDES.map((s): [Vec3, Vec3, number] => [at(`thigh_${s}`), at(`calf_${s}`), r(m.girth.lowerThigh)])]
      for (const [a, b, thick] of limbs)
        for (let i = 0; i <= 8; i++) {
          const u = i / 4, p = [0, 1, 2].map((k) => (u <= 1 ? mix(elbow[k], wrist[k], u) : mix(wrist[k], tip[k], u - 1)))
          const d = [0, 1, 2].map((k) => b[k] - a[k]), t = clamp(d.reduce((s, v, k) => s + v * (p[k] - a[k]), 0) / d.reduce((s, v) => s + v * v, 0), 0, 1)
          const deep = thick + r(m.girth.wrist) + 0.004 - Math.hypot(...p.map((v, k) => v - a[k] - d[k] * t))
          if (deep > 0.001) by = Math.max(by, deep / Math.max(0.2, shoulder[1] - p[1]))
        }
      if (by > 0 && this.out[side] < 0.7) (this.out[side] = Math.min(0.7, this.out[side] + by)), (again = true)
    }
    return again
  }
  /** back slowly, so that the arm does not flap once a stride */
  rest(dt: number) {
    for (const side of SIDES) this.out[side] *= Math.exp(-0.5 * dt)
  }
}

/** how steeply a foot rises towards the edge of a step and goes down behind one, metres a metre */
const UP = 0.7, DOWN = 0.8
/** how far beyond its place on a step up a foot goes before it comes down, metres */
const PAST = 0.008
const lowest = (shape: FootShape, goal: FootGoal) => {
  const s = goalSole(shape, goal)
  return Math.min(s.heel[1], s.ball[1], s.toe[1])
}

interface FootState { takeoff?: { goal: FootGoal; time: number; from: Vec3; /** higher and further back than the recorded path, for the edges of the steps */ raised: number; rate: number; back: number; /** the lowest point of the sole as it left */ low: number }; goal: FootGoal; strike: number }

export class Learned {
  readonly mover: Mover
  private readonly inner: any
  private readonly rig: Rig
  private readonly shape: FootShape
  readonly walk: Gait
  readonly run: Gait
  readonly stairs: Record<'up' | 'down', Gait>
  /** how much of the body is on stairs, and which way they go */
  private climb = 0
  private way: 'up' | 'down' = 'up'
  /** the height of the floor that carries the body, following the steps without a corner */
  private carried = { x: 0, v: 0 }
  private count: { under?: Step; next: number; u: number; at: number; now: number } = { next: 0, u: 0, at: 0, now: 0 }
  private ramp: { to?: Step; y: number; at: number; now: number } = { y: 0, at: 0, now: 0 }
  /** thigh and shin, metres */
  readonly leg: number
  /** middle of the hip joints from the pelvis joint */
  readonly hips: Vec3
  private readonly state: Record<Side, FootState>
  private angles?: Angles
  private offset: [number, number]
  private pace = { x: 0, v: 0 }
  private runs = 0
  /** the lead of the hips changes far more slowly than the gait, or the body would leap ahead */
  private leads = { x: 0, v: 0 }
  /** Running: the height of the centre of mass, thrown and caught. `from` the state a contact began with, `to` the one it leaves with. */
  private mass: Fall = { y: 0, v: 0, a: 0 }
  private push?: { step: Step; lift: number; t0: number; from: Fall; to: Fall }
  private bounces = false
  private lands = 0
  /** what is left of a run in the height of the walk after it */
  private after = { e: 0, v: 0 }
  private struck: Record<Side, number> = { l: -1e9, r: -1e9 }
  private sag = 0
  private held: [number, number] = [0, 0]
  private beat = { p: 0, rate: 0 }
  /** the pelvis tips forward when a hip gives no more: that is how people get the last of a long step */
  private tip = 0
  private readonly palm: Record<Side, { wrist: number; deviation: number }> = { l: { wrist: 0, deviation: 0 }, r: { wrist: 0, deviation: 0 } }
  private readonly segments: [thigh: number, shin: number]
  readonly clear: Clearance
  private frame: Frame
  time = 0

  constructor(rig: Rig, person: Person, curves: Curves, draw: number[] = drawOf(1)) {
    this.rig = rig
    this.mover = new Mover(rig, person)
    this.clear = new Clearance(rig)
    this.inner = this.mover
    this.shape = footShape(rig.measures)
    const m = rig.measures, r = rig.rest
    const gap = (a: string, b: string) => Math.hypot(...[0, 1, 2].map((k) => r[bone(a)][k] - r[bone(b)][k]))
    this.segments = [gap('thigh_l', 'calf_l'), gap('calf_l', 'foot_l')]
    this.leg = this.segments[0] + this.segments[1]
    this.hips = [0, r[bone('thigh_l')][1] - r[bone('pelvis')][1], r[bone('thigh_l')][2] - r[bone('pelvis')][2]]
    this.walk = new Gait(curves, 'walk', person, m.bmi, m.stature, draw)
    this.run = new Gait(curves, 'run', person, m.bmi, m.stature, draw.slice(0, 4).map((v) => v * 0.5))
    this.stairs = { up: new Gait(curves, 'up', person, m.bmi, m.stature, draw), down: new Gait(curves, 'down', person, m.bmi, m.stature, draw) }
    this.frame = this.mover.current
    const f = this.frame
    this.state = { l: { goal: f.feet.l, strike: -1e9 }, r: { goal: f.feet.r, strike: -1e9 } }
    const p = f.world.position[bone('pelvis')]
    this.offset = [p[0] - f.com[0], p[2] - f.com[2]]
    // rhythm of a run: the share of the stride on the floor is the measured one
    const leg = this.leg
    this.inner.contactTime = (s: Step) => clamp(this.run.at(s.speed / Math.sqrt(G * leg)).scale('stance'), 0.25, 0.45) * 2 * s.time
  }

  command(c: Command) {
    this.mover.command(c.action === 'walk' && c.speed === undefined ? { ...c, speed: this.walk.chosen } : c)
  }
  get current() {
    return this.frame
  }

  /** The engine plans its next step with the length and the time on the floor that people of this kind take. */
  private rhythm() {
    const t = this.mover.traits, v = Math.max(this.inner.last.speed, this.inner.goal.speed > 0 ? Math.min(this.inner.goal.speed, this.inner.last.speed + 0.4) : 0.45, 0.45)
    const g = this.walk.at(v / Math.sqrt(G * this.leg))
    const engine = 1.26 * t.leg * (v / Math.sqrt(G * t.leg)) ** 0.6
    const side: Side = this.inner.last.side === 'l' ? 'r' : 'l'
    const slow = clamp(v / Math.sqrt(G * this.leg) / this.walk.slowest, 0, 1) ** 0.6
    t.stepScale = clamp((g.scale('step', side) * this.leg * slow) / engine, 0.6, 1.35)
    t.stanceExtra = g.scale('stance', side) - (0.62 - 0.035 * (v - 1.26))
    t.halfWidth = clamp(g.scale('width', side), 0.02, 0.14) * this.leg
  }

  /** Share of the whole stride, 0 as the left foot lands, 0.5 as the right one does. */
  private phase(): number {
    const { l, r } = this.inner.feet as Record<Side, { current: Step; next?: Step }>
    const [s, o] = l.current.strike > r.current.strike ? [l.current, r] : [r.current, l]
    const next = o.next ? o.next.strike : s.strike + s.time
    let u = clamp((this.time - s.strike) / Math.max(0.1, next - s.strike), 0, 1)
    // the engine sometimes lands later than it had planned when it knew no more: on stairs, where the body goes up and down
    // by centimetres with the phase, it goes on from where it is instead of jumping back
    const step = this.count
    if (step.under !== s) this.count = { under: s, next, u: 0, at: s.strike, now: u }
    else {
      if (Math.abs(step.next - next) > 1e-3) Object.assign(step, { next, u: step.now, at: this.time - 1 / 60 })
      const on = step.u + (1 - step.u) * clamp((this.time - step.at) / Math.max(0.1, next - step.at), 0, 1)
      step.now = u = mix(u, on, smooth(this.climb))
    }
    return (s.side === 'l' ? 0 : 0.5) + u * 0.5
  }

  advance(dt: number): Frame {
    const steps = Math.max(1, Math.ceil(dt * 60 - 1e-6))
    for (let i = 0; i < steps; i++) this.tick(dt / steps)
    return this.frame
  }

  /** Brings the body to a planted foot its leg does not reach: the way the foot lies, and never far. With the other foot
   *  down already this one may leave a little early instead of pulling the body down. */
  private carry(foot: Vec3, got: Vec3, com: [number, number], position: Vec3, down: boolean) {
    const by = [foot[0] - got[0], foot[2] - got[2]], room = Math.max(0, 0.07 * this.leg - Math.hypot(...this.held)), part = Math.min(1, room / Math.max(1e-6, Math.hypot(...by)))
    for (const [k, axis] of [[0, 0], [1, 2]]) (com[k] += by[k] * part), (this.held[k] += by[k] * part), (position[axis] += by[k] * part)
    const low = down ? clamp(got[1] - foot[1], 0, Math.max(0, 0.12 * this.leg - this.sag)) : 0
    position[1] -= low
    this.sag += low
  }

  /** A foot in the air over stairs, as the engine does it: it rises early for an edge ahead, leaves one behind slowly, and waits behind an edge it is still under. */
  private clearEdges(goal: FootGoal, off: { raised: number; rate: number; back: number }, to: Step, top: number, u: number, dt: number) {
    const x = Math.sin(to.heading), z = Math.cos(to.heading), left = Math.max(0, to.strike - this.time), s = goalSole(this.shape, goal), points = [s.heel, s.ball, s.toe], floor = (p: Vec3, d: number) => this.mover.ground(p[0] + x * d, p[2] + z * d)
    const end = smooth((1 - u) * (to.kind === 'up' ? 12 : 4)), clear = 0.016 * smooth(u * 5) * (to.kind === 'up' ? end : smooth((1 - u) * 5)), late = (1 - smooth((1 - u) * 2.5 - 0.1)) * 0.5, down = (1 - smooth((1 - u) * 4)) * 0.3, early = (1 - smooth(u * 3)) * 0.25, most = 2 * dt
    let need = 0
    for (const p of points) {
      let high = Math.min(top, floor(p, 0))
      for (let d = 0.0125; d < 0.26; d += 0.0125) {
        const ahead = Math.min(top, floor(p, d)) - d * UP - late, behind = d < 0.21 ? Math.min(top, floor(p, -d)) - d * DOWN - down : -1e9
        high = Math.max(high, Math.max(ahead, behind) - early)
      }
      need = Math.max(need, high + clear - p[1])
    }
    // the margin is gone by the landing, or the foot would stop short of the tread and then fall on it
    const soft = 0.02 * (to.kind === 'up' ? end : smooth((1 - u) * 5)) + 1e-6, wanted = need > soft ? need : need > -soft ? (need + soft) ** 2 / (4 * soft) : 0
    const quick = wanted > off.raised ? 60 : 22, e = off.raised - wanted, k = off.rate + quick * e, fade = Math.exp(-quick * dt)
    off.raised = Math.min(Math.max(0, wanted + (e + k * dt) * fade), Math.max(0.02, 2 * left))
    off.rate = (off.rate - quick * k * dt) * fade
    const inside = (by: number) => points.some((p) => floor(p, -by) > p[1] + off.raised + 0.002)
    let back = Math.max(0, off.back - most)
    while (back < 0.3 && inside(back)) back += 0.002
    // further back it is still inside: what is in the way is the step it is leaving, and only going higher helps
    if (back >= 0.3) back = Math.max(0, off.back - most)
    off.back = back
    goal.ankle[0] -= x * back
    goal.ankle[1] += off.raised * end
    goal.ankle[2] -= z * back
  }

  /** a point from a hip: to the left, up and ahead of the way of travel */
  private fromHip(p: Vec3, hip: Vec3, heading: number): Vec3 {
    const x = p[0] - hip[0], z = p[2] - hip[2], s = Math.sin(heading), c = Math.cos(heading)
    return [x * c - z * s, p[1] - hip[1], x * s + z * c]
  }

  /** What the wrist has to do for the hand to swing by `by` against the forearm, seen from the side of the chest. */
  private wristFor(world: Frame['world'], side: Side, by: number, pronation: number) {
    const m = this.rig.measures, sign = side === 'l' ? 1 : -1, hand = handLayout(m, side), j = m.joints
    const fore = [0, 1, 2].map((k) => (j.wrist[k] - j.elbow[k]) * (k === 0 ? sign : 1)) as Vec3, long = Math.hypot(...fore)
    const chest = world.rotation[bone('spine_03')], turned: Quat = mul(world.rotation[bone(`lowerarm_${side}`)], axisAngle(fore.map((v) => v / long) as Vec3, sign * pronation))
    const into = (v: Vec3) => rotate(inverse(chest), rotate(turned, v))
    const d = into(hand.d), palm = into([-hand.u[0], -hand.u[1], -hand.u[2]]), w = into(hand.w), n = Math.hypot(d[1], d[2])
    const on = (v: Vec3) => (v[1] * d[2] - v[2] * d[1]) / n
    return { wrist: by * on(palm), deviation: by * on(w) }
  }

  /** The centre of mass of somebody running: thrown by a foot on the floor so that it flies until the next one lands, and
   *  free in between. `height` is its height at a moment of the stride,
   *  no more than the leg needs that lands `onto` a step. False when this is no run. */
  private throws(dt: number, feet: Record<Side, { current: Step; next?: Step }>, height: (at: number, onto?: Step) => number, stance: number, running: boolean): boolean {
    if (!this.bounces) {
      const y = this.frame.com[1]
      this.mass = { y, v: dt > 0 && this.time > dt * 1.5 ? clamp((y - this.mass.y) / dt, -1, 1) : 0, a: 0 }
    }
    const stands = SIDES.map((s) => feet[s].current).filter((s) => this.time >= s.strike && this.time < s.lift).sort((a, b) => b.strike - a.strike)[0]
    if (!running || (stands && stands.lift === Infinity)) return (this.push = undefined), false
    if (stands) {
      const next = feet[stands.side === 'l' ? 'r' : 'l'].next, lands = height(0.5, next)
      if (this.push?.step !== stands || Math.abs(this.push.lift - stands.lift) > 1e-3 || (Math.abs(lands - this.lands) > 0.004 && stands.lift - this.time > 0.08)) {
        const flight = clamp((next?.strike ?? stands.strike + stands.time) - stands.lift, 0.03, 0.3), leaves = height(stance)
        this.lands = lands
        this.push = { step: stands, lift: stands.lift, t0: this.time - dt, from: { ...this.mass }, to: { y: leaves, v: (lands - leaves) / flight + (G * flight) / 2, a: -G } }
      }
      const { t0, from, to, lift } = this.push
      this.mass = between(from, to, Math.max(0.05, lift - t0), this.time - t0)
    } else this.mass = { y: this.mass.y + this.mass.v * dt - (G * dt * dt) / 2, v: this.mass.v - G * dt, a: -G }
    return true
  }

  private tick(dt: number) {
    this.rhythm()
    const e = this.mover.advance(dt)
    this.time = this.mover.time
    const feet = this.inner.feet as Record<Side, { current: Step; next?: Step }>
    const L = this.leg, unit = Math.sqrt(G * L)
    // speed of travel, without the ripple of the single steps
    const way = this.inner.velocity as [number, number]
    const forward = e.state === 'stand' || e.state === 'crouch' ? 0 : way[0] * Math.sin(e.heading) + way[1] * Math.cos(e.heading)
    const k = 6, a = this.pace.v + k * (this.pace.x - forward), fade = Math.exp(-k * dt), was = this.pace.x - forward
    this.pace = { x: forward + (was + a * dt) * fade, v: (this.pace.v - k * a * dt) * fade }
    const speed = Math.max(0, this.pace.x) / unit
    const running = this.inner.running as boolean
    this.runs += ((running ? 1 : 0) - this.runs) * (1 - Math.exp(-9 * dt))
    for (const side of SIDES) {
      if (feet[side].current.strike > this.struck[side] + 1e-6) this.walk.begin(side)
      this.struck[side] = feet[side].current.strike
    }
    this.walk.settle(dt)
    const w = this.walk.at(speed), r = this.run.at(speed)
    // on stairs from the landing before the first riser to the landing after the last
    const [under, over] = feet.l.current.strike > feet.r.current.strike ? [feet.l.current, feet.r.next] : [feet.r.current, feet.l.next], kind = (over ?? under).kind, onStairs = !this.inner.standing && (kind === 'up' || kind === 'down')
    if (onStairs) this.way = kind
    this.climb += ((onStairs ? 1 : 0) - this.climb) * (1 - Math.exp(-9 * dt))
    const climb = smooth(this.climb), steps = this.stairs[this.way]
    /** how much of a gait this is at all, on the level and on stairs */
    const flat = smooth(speed / (w.slowest * 0.85)) * (1 - climb), g = flat + climb, stair = g > 0 ? climb / g : 0
    const swing = clamp(speed / w.slowest, 0, 1)
    const q = smooth(this.runs)
    // somebody who has just stopped lets the last stride die away instead of jumping out of it
    if (this.inner.standing) this.beat = { p: this.beat.p + this.beat.rate * dt, rate: this.beat.rate * Math.exp(-5 * dt) }
    else {
      const to = this.phase()
      this.beat = { p: to, rate: dt > 0 ? clamp((to - this.beat.p - Math.round(to - this.beat.p)) / dt, 0, 1.5) : 0 }
    }
    const p = this.beat.p
    const level2 = (name: string, at: number, side: Side) => (q < 1 ? w.body(name, at, swing, side) * (1 - q) : 0) + (q > 0 ? r.body(name, at, 1, side) * q : 0)
    const both = (name: string, at = p, side: Side = 'l') => (stair < 1 ? level2(name, at, side) * (1 - stair) : 0) + (stair > 0 ? steps.body(name, at, 1, side) * stair : 0)
    const onto = (name: string, engine: number) => mix(engine, both(name), g)

    // --- pelvis, trunk, head
    const at = e.angles
    const turning = at.pelvis!.turn! - e.heading
    const pelvis = { tilt: onto('tilt', at.pelvis!.tilt!) , list: onto('list', at.pelvis!.list!), turn: e.heading + mix(turning, both('turn'), g) }
    // the engine leans with the acceleration; what it adds to its own steady lean is kept
    const lean = clamp(Math.atan((this.inner.springs.get('acc')?.x ?? 0) / G) * 0.55, -0.12, 0.2) * g
    this.tip *= Math.exp(-7 * dt)
    pelvis.tilt += lean * 0.6 + this.tip
    const spine = { flex: onto('flex', at.spine!.flex!) + lean * 0.35 - this.tip, side: onto('side', at.spine!.side!), twist: onto('twist', at.spine!.twist!) }
    const engineYaw = at.pelvis!.turn! + at.spine!.twist! + at.neck!.twist! + at.head!.twist!
    const enginePitch = -(at.pelvis!.tilt! + at.spine!.flex! + at.neck!.flex! + at.head!.flex!)
    const engineTilt = -at.pelvis!.list! + at.spine!.side! + at.neck!.side! + at.head!.side!
    // the recordings on stairs have no head: there the engine says where the eyes look
    const gaze = { yaw: engineYaw + level2('face', p, 'l') * flat, pitch: mix(enginePitch, -4 * deg - (level2('look', p, 'l') - mix(w.mean('look'), r.mean('look'), q)), flat), tilt: mix(engineTilt, level2('roll', p, 'l'), flat), forward: this.mover.traits.neck * deg }

    // --- where the pelvis would be, to know what the legs can reach
    const plan = this.inner.com as [number, number]
    // the plan knows a mass on a stick; measured hips travel a little ahead of where that puts them
    const want = running ? 1 : 0, k2 = this.leads.v + 3.5 * (this.leads.x - want), fade2 = Math.exp(-3.5 * dt)
    this.leads = { x: want + (this.leads.x - want + k2 * dt) * fade2, v: (this.leads.v - 3.5 * k2 * dt) * fade2 }
    const f = FIT.walk, lead = (mix(f.ahead * swing, FIT.run.ahead, this.leads.x) + (f.cos * Math.cos(2 * TAU * p) + f.sin * Math.sin(2 * TAU * p)) * swing * (1 - q)) * L * flat
    this.held = this.held.map((v) => v * Math.exp(-10 * dt)) as [number, number]
    const com: [number, number] = [plan[0] + Math.sin(e.heading) * lead + this.held[0], plan[1] + Math.cos(e.heading) * lead + this.held[1]]
    // on stairs the body rises evenly from one tread to the next; what it does besides is in the curve
    // from where it is as the next tread is known to that tread as the foot lands on it
    const goal = over ?? under
    if (this.ramp.to !== goal) this.ramp = { to: goal, y: this.ramp.now, at: this.time - dt, now: this.ramp.now }
    const share = over ? clamp((this.time - this.ramp.at) / Math.max(0.1, over.strike - this.ramp.at), 0, 1) : 1, tread = mix(this.ramp.y, goal.y, over ? share : smooth((this.time - this.ramp.at) / 0.2))
    this.ramp.now = tread
    const e0 = this.carried.x - tread, k0 = this.carried.v + CARRY * e0, fade0 = Math.exp(-CARRY * dt)
    this.carried = { x: tread + (e0 + k0 * dt) * fade0, v: (this.carried.v - CARRY * k0 * dt) * fade0 }
    const level = this.carried.x + (2 / CARRY) * this.carried.v
    const local = localRotations(this.rig.measures, { pelvis })[bone('pelvis')]
    const middle = rotate(local, this.hips)
    const walked = level + this.shape.ankle + ((stair < 1 ? w.body('height', p, swing, 'l') + FIT.walk.up : 0) * (1 - stair) + (stair > 0 ? steps.body('height', p, 1, 'l') * stair : 0)) * L - middle[1]
    const last = this.frame.com[1] - this.frame.world.position[bone('pelvis')][1]
    const caught = this.throws(dt, feet, (at, onto) => {
      const left = onto ? Math.max(0, onto.strike - this.time) : 0, far = onto ? Math.sin(e.heading) * (onto.x - com[0] - way[0] * left) + Math.cos(e.heading) * (onto.z - com[1] - way[1] * left) : 0
      return level + this.shape.ankle + Math.min(r.body('height', at, 1, 'l') + FIT.run.up, Math.sqrt(Math.max(0.6, 0.97 ** 2 - (far / L) ** 2))) * L - middle[1] + last
    }, r.scale('stance'), running)
    if (!caught && this.bounces) this.after = { e: this.mass.y - last - walked, v: clamp(this.mass.v, -0.6, 0.6) }
    this.bounces = caught
    const k1 = this.after.v + 11 * this.after.e, fade1 = Math.exp(-11 * dt)
    this.after = caught ? { e: 0, v: 0 } : { e: (this.after.e + k1 * dt) * fade1, v: (this.after.v - 11 * k1 * dt) * fade1 }
    const high = caught ? this.mass.y - last : walked + this.after.e
    const position: Vec3 = [com[0] + this.offset[0], mix(e.world.position[bone('pelvis')][1], high, caught ? 1 : g), com[1] + this.offset[1]]
    const hipOf = (side: Side): Vec3 => {
      const h = rotate(local, [0, 1, 2].map((c) => this.rig.rest[bone(`thigh_${side}`)][c] - this.rig.rest[bone('pelvis')][c]) as Vec3)
      return [position[0] + h[0], position[1] + h[1], position[2] + h[2]]
    }

    // --- feet
    const goals = {} as Record<Side, FootGoal>
    // the engine may take a foot off the floor a tick before it knows where that foot goes; it stays down until then
    const contact = { l: e.contact.l || !feet.l.next, r: e.contact.r || !feet.r.next }
    let drop = 0
    for (const side of SIDES) {
      const foot = feet[side], st = this.state[side], c = foot.current
      const of = (k: Step['kind']) => (k === 'run' ? r : k === 'up' || k === 'down' ? this.stairs[k] : w), model = of((foot.next ?? c).kind)
      if (contact[side]) {
        st.takeoff = undefined
        const nominal = c.strike + 2 * c.time * (c.kind === 'run' ? clamp(r.scale('stance'), 0.25, 0.45) : clamp(of(c.kind).scale('stance'), 0.57, 0.7))
        const lift = c.lift < Infinity ? c.lift : nominal
        const u = clamp((this.time - c.strike) / Math.max(0.1, lift - c.strike), 0, 1)
        const full = c.strike < -1e8 ? 0 : smooth(c.gait * 1.1) * (c.lift < Infinity || u < 0.5 ? 1 : 0)
        const share = u < 0.4 ? full : Math.max(full, 0) * g
        let pitch = mix(e.feet[side].pitch, of(c.kind).foot('stancePitch', u, side), share)
        const reach = (x: number) => {
          const f = planted(this.shape, c.x, c.y, c.z, c.yaw, x), h = hipOf(side)
          return Math.hypot(f.ankle[0] - h[0], f.ankle[1] - h[1], f.ankle[2] - h[2])
        }
        const wanted = stretch(reach(pitch), L)
        if (wanted < reach(pitch) - 1e-5) {
          // late in the stance the heel rises for it, early on the pelvis comes down
          const heel = smooth((u - 0.35) / 0.2)
          let lo = Math.max(-75 * deg, pitch - 0.6), hi = pitch
          for (let i = 0; i < 16; i++) {
            const half = (lo + hi) / 2
            if (reach(half) > wanted) hi = half
            else lo = half
          }
          pitch = mix(pitch, lo, heel)
          drop = Math.max(drop, lower(planted(this.shape, c.x, c.y, c.z, c.yaw, pitch).ankle, hipOf(side), wanted))
        }
        goals[side] = planted(this.shape, c.x, c.y, c.z, c.yaw, pitch)
      } else {
        const to = foot.next!
        // seen from where the hip was in that last tick on the floor, or the foot starts a step's worth of a tick too far back
        if (!st.takeoff) st.takeoff = { goal: st.goal, time: this.time - dt, from: this.fromHip(st.goal.ankle, this.frame.world.position[bone(`thigh_${side}`)], to.heading), raised: 0, rate: 0, back: 0, low: lowest(this.shape, st.goal) }
        const off = st.takeoff, u = clamp((this.time - off.time) / Math.max(0.08, to.strike - off.time), 0, 1)
        const landing = model.foot('stancePitch', 0, side) * smooth(to.gait * 1.1)
        const on = planted(this.shape, to.x, to.y, to.z, to.yaw, landing)
        const out = model.foot('swingAside', u, side) * L * (side === 'l' ? 1 : -1)
        const span = Math.hypot(on.ankle[0] - off.goal.ankle[0], on.ankle[2] - off.goal.ankle[2])
        // a short step is a small copy of a full one
        // on stairs it is as much as it climbs: two risers are a full one
        const rises = to.kind === 'up' || to.kind === 'down', from = off.goal.ankle[1] - this.shape.ankle
        const size = rises ? clamp(Math.abs(on.ankle[1] - off.goal.ankle[1]) / (2 * Math.max(0.05, to.riser)), 0.6, 1) : clamp(span / (2 * model.scale('step') * L), 0, 1.1)
        const yaw = off.goal.yaw + wrap(to.yaw - off.goal.yaw) * smooth(u)
        const first = model.foot('swingPitch', 0, side) * size, last = model.foot('swingPitch', 1, side) * size
        const pitch = model.foot('swingPitch', u, side) * size + (off.goal.pitch - first) * (1 - smooth(u * 1.6)) + (on.pitch - last) * smooth((u - 0.4) / 0.6)
        // the leg swings from the hip as measured; where it left the floor and where it has to land bend that path
        const chain = (x: number) => {
          const thigh = model.foot('swingThigh', x, side) * size, shin = thigh - model.foot('swingKnee', x, side) * size
          return [this.segments[0] * Math.sin(thigh) + this.segments[1] * Math.sin(shin), -this.segments[0] * Math.cos(thigh) - this.segments[1] * Math.cos(shin)]
        }
        const sin = Math.sin(to.heading), cos = Math.cos(to.heading)
        const now = chain(u), begin = chain(0), last2 = chain(1), h = hipOf(side), left = Math.max(0, to.strike - this.time)
        const there: Vec3 = [h[0] + way[0] * left, h[1] + (caught ? this.lands - this.mass.y : (both('height', side === 'l' ? 0 : 0.5) - both('height')) * L * g) + (to.y - tread + (tread - level) * (1 - (1 + CARRY * left) * Math.exp(-CARRY * left))), h[2] + way[1] * left]
        const land = this.fromHip(on.ankle, there, to.heading), a0 = 1 - smooth(u / 0.7), a1 = smooth((u - 0.3) / 0.7)
        let ahead = now[0] + (off.from[2] - begin[0]) * a0 + (land[2] - last2[0]) * a1
        // brought down a single step, a foot goes out past the edge first and down after it; its recorded path is one of two steps
        const falls = off.goal.ankle[1] - on.ankle[1], alone = smooth((0.6 - span / L) / 0.2) * smooth(falls / 0.06 - 1)
        const goes = sin * (h[0] - off.goal.ankle[0]) + cos * (h[2] - off.goal.ankle[2]) + ahead, past = goes - span
        if (alone > 0) ahead += (span * smooth(u / 0.6) - goes) * alone
        // people drew the foot back onto treads of 41 cm; onto a common one it would come back sliding
        else if (to.kind === 'up' && past > 0) ahead -= past - PAST * (1 - Math.exp(-past / PAST))
        const up = now[1] + (off.from[1] - begin[1]) * a0 + (land[1] - last2[1]) * a1
        const aside = mix(off.from[0], land[0], smooth(u)) + out * size
        const mine: FootGoal = {
          ankle: [h[0] + sin * ahead + cos * aside, h[1] + up, h[2] + cos * ahead - sin * aside],
          pitch, yaw, toes: (off.goal.toes ?? 0) * (1 - smooth(u * 2.2)) + 0.12 * Math.sin(Math.PI * u) * size + (on.toes ?? 0) * smooth((u - 0.5) / 0.4),
        }
        if (alone > 0) {
          const height = mix(off.low, to.y, smooth((u - 0.45) / 0.55)) + 0.035 * Math.sin(Math.PI * smooth(u))
          mine.ankle[1] += (height - lowest(this.shape, mine)) * alone
        }
        if (climb > 0.01) this.clearEdges(mine, off, to, Math.max(from, to.y), u, dt)
        // the sole stays clear of the floor
        const s = goalSole(this.shape, mine), clear = 0.012 * smooth(u * 5) * smooth((1 - u) * 5)
        const need = Math.max(...[s.heel, s.ball, s.toe].map((x) => this.mover.ground(x[0], x[2]) + clear - x[1]))
        ;(globalThis as any).DBG?.(this.time, side, u, mine.ankle[1], off.raised, off.back, need, s.heel[2], s.toe[2], h[1] - mine.ankle[1])
        const soft = 0.015 * mix(1, smooth((1 - u) * 5), climb) + 1e-6
        if (need > -soft) mine.ankle[1] += need > soft ? need : (need + soft) ** 2 / (4 * soft)
        const far = Math.hypot(mine.ankle[0] - h[0], mine.ankle[1] - h[1], mine.ankle[2] - h[2])
        drop = Math.max(drop, lower(mine.ankle, h, stretch(far, L)) * smooth((u - 0.5) / 0.3))
        goals[side] = mine
      }
    }
    this.sag = Math.max(Math.min(drop * 1.05, 0.12 * L), this.sag * Math.exp(-(q > 0.5 ? 12 : 8) * dt))
    if (caught) this.sag = 0
    position[1] -= this.sag

    // --- arms
    const arm = (side: Side): ArmGoal => {
      const own = at[side]!.arm!, when = side === 'l' ? p : p + 0.5
      return {
        ...own,
        flex: onto2('armFlex', own.flex ?? 0, when, side), abd: onto2('armAbd', own.abd ?? 0, when, side),
        rot: onto2('armRot', own.rot ?? 0, when, side), elbow: onto2('elbow', own.elbow ?? 0, when, side),
        wrist: mix(own.wrist ?? 0, 5 * deg, g) + this.palm[side].wrist, deviation: (own.deviation ?? 0) * (1 - g) + this.palm[side].deviation,
      }
    }
    const onto2 = (name: string, engine: number, when: number, side: Side) => mix(engine, both(name, when, side), g)
    const arms = { l: arm('l'), r: arm('r') }
    const free = () => ({ l: this.clear.free(arms.l, 'l'), r: this.clear.free(arms.r, 'r') })
    this.clear.rest(dt)

    const once = () => solve(this.rig, { pelvis: { position, ...pelvis }, spine, feet: goals, hands: free(), gaze, balance: { over: [com[0], com[1]] } }, this.angles)
    const run = () => {
      let out = once()
      // running, it is the centre of mass that flies, not the pelvis
      for (let pass = 0; caught && pass < 3; pass++) {
        const off = this.mass.y - centreOfMass(this.rig, out.world)[1]
        if (Math.abs(off) < 2e-4) break
        position[1] += off
        out = once()
      }
      return out
    }
    const late = caught ? 0.14 : 0.3 // a run is on each foot for a third of the stride, a walk for two
    const highest = -(60 + 2 * q) * deg // people leave the floor of a run on their toes, 37 to 75 degrees
    let solved = run()
    // a planted foot stays where it is: a leg that did not get there lifts its heel late in the stance, or brings the pelvis down
    for (let pass = 0; pass < (climb > 0 ? 14 : 6); pass++) {
      let again = false
      for (const side of SIDES) {
        if (!contact[side]) continue
        const c = feet[side].current, got = solved.world.position[bone(`foot_${side}`)], a = goals[side].ankle
        const miss = Math.hypot(got[0] - a[0], got[1] - a[1], got[2] - a[2]), lift = Math.abs(goals[side].pitch) < 60 * deg ? heelLift(solved.world, side, goals[side]) : 0
        if (climb === 0 && e.phase[side] > late && goals[side].pitch > highest) {
          // a leg this close to straight shakes at the knee over a millimetre: the heel rises until it is as long as it lets itself be
          const h = solved.world.position[bone(`thigh_${side}`)], over = (x: number) => {
            const f = planted(this.shape, c.x, c.y, c.z, c.yaw, x).ankle, far = Math.hypot(f[0] - h[0], f[1] - h[1], f[2] - h[2])
            return far - stretch(far, L)
          }
          if (over(goals[side].pitch) > 3e-4) {
            let lo = Math.max(-75 * deg, goals[side].pitch - 0.3), hi = goals[side].pitch
            for (let i = 0; i < 14; i++) over((lo + hi) / 2) > 1e-4 ? (hi = (lo + hi) / 2) : (lo = (lo + hi) / 2)
            goals[side] = planted(this.shape, c.x, c.y, c.z, c.yaw, lo)
            again = true
            continue
          }
        }
        if (miss < 0.001 && lift > 0.3 * deg) {
          goals[side] = planted(this.shape, c.x, c.y, c.z, c.yaw, goals[side].pitch - lift * 1.1)
          again = true
          continue
        }
        if (miss < 0.001) continue
        again = true
        // a foot missed to the side wants the body over it, not a higher heel
        if (climb > 0 && Math.abs((got[0] - a[0]) * Math.cos(e.heading) - (got[2] - a[2]) * Math.sin(e.heading)) > 0.7 * miss) this.carry(a, got, com, position, false)
        else if (e.phase[side] > late && goals[side].pitch > highest) goals[side] = planted(this.shape, c.x, c.y, c.z, c.yaw, goals[side].pitch - Math.min(6 * deg, miss * 9))
        else if (e.phase[side] > late) {
          // the hip gives no more extension: the pelvis tips, and beyond that the body waits for the foot; going down would not help
          if (this.tip < 9 * deg) {
            const by = Math.min(miss / L, 9 * deg - this.tip)
            this.tip += by
            pelvis.tilt += by
            spine.flex -= by
            continue
          }
          if (!caught) this.carry(a, got, com, position, !(contact.l && contact.r))
        } else if (!caught) this.carry(a, got, com, position, true)
      }
      if (!again) break
      solved = run()
    }
    for (let pass = 0; pass < 3 && this.clear.lift(solved); pass++) solved = run()
    for (const side of SIDES) this.palm[side] = this.wristFor(solved.world, side, w.hand(side === 'l' ? p : p + 0.5) * g * (1 - q) * swing, arms[side].pronation ?? 0)
    this.angles = solved.angles
    for (const side of SIDES) this.state[side].goal = goals[side]
    const c = centreOfMass(this.rig, solved.world), po = solved.world.position[bone('pelvis')]
    this.offset = [po[0] - c[0], po[2] - c[2]]
    this.frame = { ...e, ...solved, contact, feet: goals, com: c }
  }
}
