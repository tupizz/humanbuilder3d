/**
 * Road B: curves learned from measured people, laid over our own engine.
 *
 * The engine (src/motion/mover.ts) goes on deciding where and when each foot lands, how the centre of mass travels
 * and which way to go. The curves say what the body does meanwhile: height and angles of the pelvis, bend of the
 * trunk, arms, roll of the foot on the floor and its path through the air. One solver joins the two.
 */
import type { Angles } from '../../src/body/joints.ts'
import { localRotations } from '../../src/body/joints.ts'
import { rotate } from '../../src/body/quat.ts'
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
/** Hips up and ahead, shares of the leg: what makes hip and knee bend as in the recordings (fit.ts) once feet and mass are the engine's. */
export const FIT = { walk: { up: 0.008, ahead: 0.05 }, run: { up: 0, ahead: 0.12 } }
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

/** One gait of one person: a row of numbers for any speed, and its curves. */
export class Gait {
  private readonly c: Curves
  private readonly gait: { steer: number[][]; people: number[][]; speeds: number[]; sides?: number[][]; changes?: number[][]; strides?: number[][] }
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
    this.at(0.43)
  }
  private stride: number
  /** A new stride of one side begins: the next of the measured ones, in the order somebody walked them. */
  begin(side: Side) {
    const { changes, strides } = this.gait
    if (!changes || !strides) return
    const by = strides[this.stride++ % strides.length], to = this.next[side].fill(0)
    changes.forEach((r, k) => r.forEach((v, i) => (to[i] += v * by[k])))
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
  private readonly out: Record<Side, number> = { l: 0, r: 0 }
  private readonly want: Record<Side, number> = { l: 0, r: 0 }
  constructor(rig: Rig) {
    this.rig = rig
  }
  free(arm: ArmGoal, side: Side): ArmGoal {
    const by = this.out[side]
    return { ...arm, abd: (arm.abd ?? 0) + by, rot: (arm.rot ?? 0) - by * 1.2 }
  }
  watch(posed: { world: Frame['world'] }, dt: number) {
    const m = this.rig.measures, at = (n: string) => posed.world.position[bone(n)]
    const r = (girth: number) => girth / TAU
    for (const side of SIDES) {
      const elbow = at(`lowerarm_${side}`), wrist = at(`hand_${side}`), tip = at(`middle_01_${side}`)
      let deep = -1
      const limbs: [Vec3, Vec3, number][] = [[at('pelvis'), at('spine_03'), Math.min(m.depth.waist, m.breadth.waist) / 2], [at(`thigh_${side}`), at(`calf_${side}`), r(m.girth.lowerThigh)]]
      for (const [a, b, thick] of limbs)
        for (let i = 0; i <= 8; i++) {
          const u = i / 4, p = [0, 1, 2].map((k) => (u <= 1 ? mix(elbow[k], wrist[k], u) : mix(wrist[k], tip[k], u - 1)))
          const d = [0, 1, 2].map((k) => b[k] - a[k]), t = clamp(d.reduce((s, v, k) => s + v * (p[k] - a[k]), 0) / d.reduce((s, v) => s + v * v, 0), 0, 1)
          deep = Math.max(deep, thick + r(m.girth.wrist) + 0.012 - Math.hypot(...p.map((v, k) => v - a[k] - d[k] * t)))
        }
      // out as fast as it is needed, back slowly
      this.want[side] = clamp(this.want[side] + (deep > 0 ? deep * 40 * dt : -0.25 * dt * Math.min(1, -deep * 20)), 0, 0.6)
      this.out[side] += (this.want[side] - this.out[side]) * (1 - Math.exp(-14 * dt))
    }
  }
}

interface FootState { takeoff?: { goal: FootGoal; time: number }; goal: FootGoal; strike: number }

export class Learned {
  readonly mover: Mover
  private readonly inner: any
  private readonly rig: Rig
  private readonly shape: FootShape
  readonly walk: Gait
  readonly run: Gait
  /** thigh and shin, metres */
  readonly leg: number
  /** middle of the hip joints from the pelvis joint */
  readonly hips: Vec3
  private readonly state: Record<Side, FootState>
  private angles?: Angles
  private offset: [number, number]
  private pace = { x: 0, v: 0 }
  private runs = 0
  private struck: Record<Side, number> = { l: -1e9, r: -1e9 }
  private sag = 0
  private held: [number, number] = [0, 0]
  private beat = { p: 0, rate: 0 }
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
    this.leg = gap('thigh_l', 'calf_l') + gap('calf_l', 'foot_l')
    this.hips = [0, r[bone('thigh_l')][1] - r[bone('pelvis')][1], r[bone('thigh_l')][2] - r[bone('pelvis')][2]]
    this.walk = new Gait(curves, 'walk', person, m.bmi, m.stature, draw)
    this.run = new Gait(curves, 'run', person, m.bmi, m.stature, draw.slice(0, 4).map((v) => v * 0.5))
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
    this.mover.command(c)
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
    const u = clamp((this.time - s.strike) / Math.max(0.1, next - s.strike), 0, 1)
    return (s.side === 'l' ? 0 : 0.5) + u * 0.5
  }

  advance(dt: number): Frame {
    const steps = Math.max(1, Math.ceil(dt * 60 - 1e-6))
    for (let i = 0; i < steps; i++) this.tick(dt / steps)
    return this.frame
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
    /** how much of a gait this is at all */
    const g = smooth(speed / (w.slowest * 0.85))
    const swing = clamp(speed / w.slowest, 0, 1)
    const q = smooth(this.runs)
    // somebody who has just stopped lets the last stride die away instead of jumping out of it
    if (this.inner.standing) this.beat = { p: this.beat.p + this.beat.rate * dt, rate: this.beat.rate * Math.exp(-5 * dt) }
    else {
      const to = this.phase()
      this.beat = { p: to, rate: dt > 0 ? clamp((to - this.beat.p - Math.round(to - this.beat.p)) / dt, 0, 1.5) : 0 }
    }
    const p = this.beat.p
    const both = (name: string, at = p, side: Side = 'l') => (q < 1 ? w.body(name, at, swing, side) * (1 - q) : 0) + (q > 0 ? r.body(name, at, 1, side) * q : 0)
    const onto = (name: string, engine: number) => mix(engine, both(name), g)

    // --- pelvis, trunk, head
    const at = e.angles
    const turning = at.pelvis!.turn! - e.heading
    const pelvis = { tilt: onto('tilt', at.pelvis!.tilt!) , list: onto('list', at.pelvis!.list!), turn: e.heading + mix(turning, both('turn'), g) }
    // the engine leans with the acceleration; what it adds to its own steady lean is kept
    const lean = clamp(Math.atan((this.inner.springs.get('acc')?.x ?? 0) / G) * 0.55, -0.12, 0.2) * g
    pelvis.tilt += lean * 0.6
    const spine = { flex: onto('flex', at.spine!.flex!) + lean * 0.35, side: onto('side', at.spine!.side!), twist: onto('twist', at.spine!.twist!) }
    const engineYaw = at.pelvis!.turn! + at.spine!.twist! + at.neck!.twist! + at.head!.twist!
    const enginePitch = -(at.pelvis!.tilt! + at.spine!.flex! + at.neck!.flex! + at.head!.flex!)
    const engineTilt = -at.pelvis!.list! + at.spine!.side! + at.neck!.side! + at.head!.side!
    const gaze = { yaw: engineYaw + both('face') * g, pitch: mix(enginePitch, -4 * deg - (both('look') - mix(w.mean('look'), r.mean('look'), q)) * 0.8, g), tilt: mix(engineTilt, both('roll'), g) }

    // --- where the pelvis would be, to know what the legs can reach
    const plan = this.inner.com as [number, number]
    // the plan knows a mass on a stick; measured hips travel a little ahead of where that puts them
    const lead = mix(FIT.walk.ahead, FIT.run.ahead, q) * L * g
    const com: [number, number] = [plan[0] + Math.sin(e.heading) * lead, plan[1] + Math.cos(e.heading) * lead]
    const level = this.inner.floorLevel().y as number
    const local = localRotations(this.rig.measures, { pelvis })[bone('pelvis')]
    const middle = rotate(local, this.hips)
    const high = level + this.shape.ankle + (both('height') + mix(FIT.walk.up, FIT.run.up, q)) * L - middle[1]
    const position: Vec3 = [com[0] + this.offset[0], mix(e.world.position[bone('pelvis')][1], high, g), com[1] + this.offset[1]]
    const hipOf = (side: Side): Vec3 => {
      const h = rotate(local, [0, 1, 2].map((c) => this.rig.rest[bone(`thigh_${side}`)][c] - this.rig.rest[bone('pelvis')][c]) as Vec3)
      return [position[0] + h[0], position[1] + h[1], position[2] + h[2]]
    }

    // --- feet
    const goals = {} as Record<Side, FootGoal>
    let drop = 0
    for (const side of SIDES) {
      const foot = feet[side], st = this.state[side], c = foot.current
      const kindRun = (foot.next ?? c).kind === 'run' ? 1 : 0
      const model = kindRun ? r : w
      if (e.contact[side]) {
        st.takeoff = undefined
        const nominal = c.strike + 2 * c.time * (c.kind === 'run' ? clamp(r.scale('stance'), 0.25, 0.45) : clamp(w.scale('stance'), 0.57, 0.7))
        const lift = c.lift < Infinity ? c.lift : nominal
        const u = clamp((this.time - c.strike) / Math.max(0.1, lift - c.strike), 0, 1)
        const full = c.strike < -1e8 ? 0 : smooth(c.gait * 1.1) * (c.lift < Infinity || u < 0.5 ? 1 : 0)
        const share = u < 0.4 ? full : Math.max(full, 0) * g
        let pitch = mix(e.feet[side].pitch, (c.kind === 'run' ? r : w).foot('stancePitch', u, side), share)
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
        if (!st.takeoff) st.takeoff = { goal: st.goal, time: this.time - dt }
        const off = st.takeoff, u = clamp((this.time - off.time) / Math.max(0.08, to.strike - off.time), 0, 1)
        const landing = model.foot('stancePitch', 0, side) * smooth(to.gait * 1.1)
        const on = planted(this.shape, to.x, to.y, to.z, to.yaw, landing)
        const along = model.foot('swingAhead', u, side), rise = model.foot('swingRise', u, side) * L, out = model.foot('swingAside', u, side) * L * (side === 'l' ? 1 : -1)
        const span = Math.hypot(on.ankle[0] - off.goal.ankle[0], on.ankle[2] - off.goal.ankle[2])
        // a short step is a small copy of a full one
        const size = clamp(span / (2 * model.scale('step') * L), 0, 1.1)
        const yaw = off.goal.yaw + wrap(to.yaw - off.goal.yaw) * smooth(u)
        const first = model.foot('swingPitch', 0, side) * size, last = model.foot('swingPitch', 1, side) * size
        const pitch = model.foot('swingPitch', u, side) * size + (off.goal.pitch - first) * (1 - smooth(u * 1.6)) + (on.pitch - last) * smooth((u - 0.4) / 0.6)
        const mine: FootGoal = {
          ankle: [
            mix(off.goal.ankle[0], on.ankle[0], along) + Math.cos(to.heading) * out * size,
            mix(off.goal.ankle[1], on.ankle[1], u) + rise * size,
            mix(off.goal.ankle[2], on.ankle[2], along) - Math.sin(to.heading) * out * size,
          ],
          pitch, yaw, toes: (off.goal.toes ?? 0) * (1 - smooth(u * 2.2)) + 0.12 * Math.sin(Math.PI * u) * size,
        }
        // the sole stays clear of the floor
        const s = goalSole(this.shape, mine), clear = 0.012 * smooth(u * 5) * smooth((1 - u) * 5)
        const need = Math.max(...[s.heel, s.ball, s.toe].map((x) => this.mover.ground(x[0], x[2]) + clear - x[1]))
        if (need > -0.015) mine.ankle[1] += need > 0.015 ? need : (need + 0.015) ** 2 / 0.06
        const h = hipOf(side), far = Math.hypot(mine.ankle[0] - h[0], mine.ankle[1] - h[1], mine.ankle[2] - h[2])
        drop = Math.max(drop, lower(mine.ankle, h, stretch(far, L)) * smooth((u - 0.5) / 0.3))
        goals[side] = mine
      }
    }
    this.sag = Math.max(drop * 1.05, this.sag * Math.exp(-(q > 0.5 ? 12 : 8) * dt))
    this.held = this.held.map((v) => v * Math.exp(-10 * dt)) as [number, number]
    position[0] += this.held[0]
    position[1] -= this.sag
    position[2] += this.held[1]

    // --- arms
    const arm = (side: Side): ArmGoal => {
      const own = at[side]!.arm!, when = side === 'l' ? p : p + 0.5
      return {
        ...own,
        flex: onto2('armFlex', own.flex ?? 0, when, side), abd: onto2('armAbd', own.abd ?? 0, when, side),
        rot: onto2('armRot', own.rot ?? 0, when, side), elbow: onto2('elbow', own.elbow ?? 0, when, side),
      }
    }
    const onto2 = (name: string, engine: number, when: number, side: Side) => mix(engine, both(name, when, side), g)
    const hands = { l: this.clear.free(arm('l'), 'l'), r: this.clear.free(arm('r'), 'r') }

    const run = () => solve(this.rig, { pelvis: { position, ...pelvis }, spine, feet: goals, hands, gaze, balance: { over: [com[0], com[1]] } }, this.angles)
    let solved = run()
    // a planted foot stays where it is: a leg that did not get there lifts its heel late in the stance, or brings the pelvis down
    for (let pass = 0; pass < 4; pass++) {
      let again = false
      for (const side of SIDES) {
        if (!e.contact[side]) continue
        const c = feet[side].current, got = solved.world.position[bone(`foot_${side}`)], a = goals[side].ankle
        const miss = Math.hypot(got[0] - a[0], got[1] - a[1], got[2] - a[2])
        if (miss < 0.001) continue
        again = true
        if (e.phase[side] > 0.3 && goals[side].pitch > -60 * deg) goals[side] = planted(this.shape, c.x, c.y, c.z, c.yaw, goals[side].pitch - Math.min(6 * deg, miss * 9))
        else if (e.phase[side] > 0.3) {
          // the hip gives no more extension: going down would not help, so the body waits for the foot
          for (const [k, axis] of [[0, 0], [1, 2]]) (position[axis] += a[axis] - got[axis]), (this.held[k] += a[axis] - got[axis])
          // with the other foot down already, this one may leave a little early
          const down = e.contact.l && e.contact.r ? 0 : Math.max(0, got[1] - a[1])
          position[1] -= down
          this.sag += down
        } else (position[1] -= miss * 1.2), (this.sag += miss * 1.2)
      }
      if (!again) break
      solved = run()
    }
    this.clear.watch(solved, dt)
    this.angles = solved.angles
    for (const side of SIDES) this.state[side].goal = goals[side]
    const c = centreOfMass(this.rig, solved.world), po = solved.world.position[bone('pelvis')]
    this.offset = [po[0] - c[0], po[2] - c[2]]
    this.frame = { ...e, ...solved, feet: goals, com: c }
  }
}
