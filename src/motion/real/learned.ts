/**
 * Road B: curves learned from measured people, laid over our own engine.
 *
 * The engine (src/motion/mover.ts) goes on deciding where and when each foot lands, how the centre of mass travels
 * and which way to go. The curves say what the body does meanwhile: height and angles of the pelvis, bend of the
 * trunk, arms, roll of the foot on the floor and its path through the air. One solver joins the two.
 */
import type { Angles } from '../../body/joints.ts'
import { LIMITS, localRotations } from '../../body/joints.ts'
import { armFrame, mirrorX } from '../../body/frames.ts'
import { axisAngle, inverse, mul, rotate, type Quat } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import { footShape, goalSole, planted, type FootShape } from '../feet.ts'
import type { Ask } from '../ask.ts'
import { legAt, stairCycle } from '../curves.ts'
import { Mover, type Command, type Frame, type Step } from '../mover.ts'
import { centreOfMass, solve, type ArmGoal, type FootGoal, type Rig } from '../solver.ts'
import type { Person } from '../../person/person.ts'
import { clamp, mix } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { Clearance } from './clear.ts'
import { drawOf, Gait, type Curves } from './gait.ts'
import { Fukuchi } from './fukuchi.ts'
import { FREE, shorter, slower } from './load.ts'
import { deg, follow, G, heelLift, lower, other, SIDES, smooth, stretch, TAU, wrap, type Side } from './legs.ts'

/** Hips up and ahead of the plan, shares of the leg: a steady part and, in the walk, one that comes and goes with every step.
 *  A run has none: with both feet off the floor nothing can hurry the body or hold it back.
 *  It is what makes hip and knee bend as in the recordings once feet and mass are the engine's; found by fit.ts, and `ahead` of the walk and of
 *  the way down again over seven bodies that carry themselves differently, as far as the rise of the slowest walk allows. */
export const FIT = { walk: { up: 0.0036, ahead: 0.02 }, run: { up: 0.03, ahead: 0.15, reach: 1.01 }, up: { up: 0.064, ahead: 0 }, down: { up: 0, ahead: 0.023 } }
/** The faster the walk, the further the hips of people are ahead of a mass on a stick: what is added to a walk faster than `from` for each
 *  unit of speed over sqrt(g * leg). Without it a quick walk was carried 2.5 cm behind, and the leg in front pulled it down onto bent knees. */
const QUICK = { from: 0.44, most: 0.16, up: 0.1, ahead: 0.25 }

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
/** How a foot on the floor for `T` seconds more throws the body so that it lands `flight` seconds later at `lands`: from `leaves`, or as little lower
 *  or higher as it takes for the floor to push all the way. A foot cannot pull the body down when the next step is to be a short one. */
function thrown(from: Fall, T: number, leaves: number, lands: number, flight: number): Fall {
  const to = (by: number): Fall => ({ y: leaves + by, v: (lands - leaves - by) / flight + (G * flight) / 2, a: -G })
  const least = (by: number) => { const end = to(by); let f = Infinity; for (let u = 0.15; u < 0.99; u += 0.1) f = Math.min(f, between(from, end, T, u * T).a + G); return f }
  let best = 0, most = least(0)
  for (let by = 0.004; most < 0 && by <= 0.08; by += 0.004) for (const d of [-by, by]) { const f = least(d); if (f > most) (best = d), (most = f) }
  // and between the last that pulled and this one, or the runner would fly 4 mm higher every few strides
  if (best && most >= 0) for (let i = 0, by = best - Math.sign(best) * 0.004; i < 8; i++) { const half = (by + best) / 2; least(half) >= 0 ? (best = half) : (by = half) }
  return to(best)
}
/** going down a common flight, as Reznick et al. (2021) measured it: their highest riser, when the foot leaves, and how much of the swinging thigh and knee is theirs; the foot is all theirs */
const COMMON = { riser: 0.162, leaves: 0.62, share: 0.55 }
/** how quickly the hips may come down for a foot that is in the air or about to leave, metres a second */
const SINK = 0.3
/** and how fast hips that went down for a foot come up again, a second, before a flight and on it: a spring that does not swing. On a flight as slow as before it, knees left the published band. */
const EASES = { comes: 10, climbs: 16 }
/** halfway from one tread to the next above it people have risen less than half of a riser, by this share of one: the knee that carries them is still bent */
const HEAVY = 0.22
/** how quickly the height of the body follows the treads, a second */
const CARRY = 14
/** how much faster than planned a foot may roll off the floor */
const HURRY = 2.5
/** a point this far ahead of a foot on a tread is on the next one, metres */
const NEXT = 0.29
/** how long the body takes to take up the way of stairs before the first riser, and to leave it behind the last, seconds: in half of it
 *  the hips sprang 12 cm onto the landing, and the floor would have had to pull them back */
const ONTO = 0.45
/** how long the hips take to leave the way of a flight once the foot is down that ends it, seconds: 22 people were as low as they went 0.1 to 0.2 s after */
const FOOT = 0.2
/** how many strides the arms take from a walk to a run and back: with the legs, in a tenth of a second, an elbow closed at 600 degrees a second */
export const BENDS = { bend: 1.25, swing: 3 }
const ARMS = ['armFlex', 'armAbd', 'armRot', 'elbow']
/** how long the engine takes the body over, and hands it back, seconds */
const YIELD = 0.35

/** how steeply a foot rises towards the edge of a step and goes down behind one, metres a metre */
const UP = 0.5, DOWN = 0.8
/** how far beyond its place on a step up a foot goes before it comes down, metres */
const PAST = 0.008
/** how far behind its hip a foot in the air may stay in a turn on a flight, of the leg */
const TRAILS = 0.28
/** how much faster a heel rises from one tick to the next */
const GATHERS = 1.5 * deg
/** how far behind a heel on its way down the edge of the tread above stays, metres: our choice */
const CLEARS = 0.006
/** the latest a foot of a turn begins to go down to a tread below, a part of its time in the air: our choice */
const SINKS = 0.38
/** from 0 to 1, at rest at both ends and without a push there */
const settle = (x: number) => { const u = clamp(x, 0, 1); return u * u * u * (10 - 15 * u + 6 * u * u) }

const lowest = (shape: FootShape, goal: FootGoal) => {
  const s = goalSole(shape, goal)
  return Math.min(s.heel[1], s.ball[1], s.toe[1])
}

interface FootState { takeoff?: { goal: FootGoal; time: number; from: Vec3; /** higher and further back than the recorded path, for the edges of the steps */ raised: number; rate: number; back: number; high?: number; /** how far along its way it was in the last tick */ along?: number; /** and higher still, for the sole not to touch */ lifted?: number; /** it has edges to clear, up to the end of its way */ edged?: boolean; /** it is one of a turn on a flight, which nobody was recorded in */ aslant?: boolean; /** when on its way to that tread below it begins to go down, 0 to 1 */ sinks?: number; /** how far it was behind its hip */ trails?: number; /** and from it, in all */ far: number; /** the lowest point of the sole as it left */ low: number }; goal: FootGoal; /** how far ankle and pitch went in the last tick */ goes?: { ankle: Vec3; pitch: number }; /** the pitch the engine gives a foot that sets off, without its shaking */ heel: { x: number; v: number }; /** how far the foot on the floor has rolled, 0 to 1 */ rolled?: { of: Step; u: number } }

export class Learned {
  readonly mover: Mover
  private readonly inner: any
  private readonly rig: Rig
  private readonly shape: FootShape
  readonly walk: Gait
  readonly run: Gait | Fukuchi
  private readonly curves: Curves
  private readonly gaitOf: (name: string) => Gait
  private climbs?: Record<'up' | 'down', Gait>
  /** how much of the body is on stairs, and which way they go */
  private climb = 0
  /** how much of the way of the hips over a flight down is left behind: it sinks towards a next tread, and at the foot of the stairs there is none */
  private ended = 0
  /** how much of the body the engine moves by itself, 0 to 1: where nothing learned holds */
  private yields = 0
  private readonly plain: { stepScale: number; stanceExtra: number; halfWidth: number }
  private way: 'up' | 'down' = 'up'
  /** how much of the way of stairs is that of going up: whoever turns round on a flight goes from the one to the other over some time */
  private upward = 1
  /** how far the hips may go down for a leg, of its length */
  private depth = 0.12
  /** the height of the floor that carries the body, following the steps without a corner */
  private carried = { x: 0, v: 0 }
  private count: { under?: Step; next: number; u: number; at: number; now: number } = { next: 0, u: 0, at: 0, now: 0 }
  private ramp: { to?: Step; /** on a tread, where `y` is what is left of the last height; otherwise it is that height */ over?: boolean; y: number; at: number; now: number } = { y: 0, at: 0, now: 0 }
  /** thigh and shin, metres */
  readonly leg: number
  /** middle of the hip joints from the pelvis joint */
  readonly hips: Vec3
  private readonly state: Record<Side, FootState>
  /** how straight a leg may be: somebody standing has straight ones, on the way none is pulled that far */
  private readonly straight = { x: 1, v: 0 }
  private angles?: Angles
  private offset: [number, number]
  private pace = { x: 0, v: 0 }
  private runs = 0
  /** strides since the arms began to go from a walk to a run, up to all it takes, and back */
  private bends = 0
  /** how far somebody running round a bend leans into it, to the left, radians */
  private bank = { x: 0, v: 0 }
  /** the lead of the hips changes far more slowly than the gait, or the body would leap ahead */
  private leads = { x: 0, v: 0 }
  /** Running: the height of the centre of mass, thrown and caught. `from` the state a contact began with, `to` the one it leaves with. */
  private mass: Fall = { y: 0, v: 0, a: 0 }
  private push?: { step: Step; lift: number; t0: number; from: Fall; to: Fall }
  private bounces = false
  /** the centre of mass over the pelvis joint as a foot of the run last landed and last left: a tucked leg lifts it */
  private above: { lands?: number; leaves?: number } = {}
  private lands = 0
  /** what is left of a run in the height of the walk after it */
  private after = { e: 0, v: 0 }
  private struck: Record<Side, number> = { l: -1e9, r: -1e9 }
  private sag = 0
  /** and how fast they go down for it, metres a second */
  private sinks = 0
  /** The hips of this body a little higher as a foot lands, share of the leg: learned from its own landings, so that the knee meets the floor as straight as the recorded ones. */
  private readonly rise = { to: 0, x: 0, v: 0 }
  private held: [number, number] = [0, 0]
  private beat = { p: 0, rate: 0 }
  /** the pelvis tips forward when a hip gives no more: that is how people get the last of a long step */
  private tip = 0
  private palm: Record<Side, { wrist: number; deviation: number }> = { l: { wrist: 0, deviation: 0 }, r: { wrist: 0, deviation: 0 } }
  private readonly segments: [thigh: number, shin: number]
  readonly clear: Clearance
  private frame: Frame
  time = 0

  /** the gaits of stairs, once their curves are here */
  get stairs() {
    return (this.climbs ??= this.curves.up && this.curves.down && { up: this.gaitOf('up'), down: this.gaitOf('down') })
  }
  /** `mover` is somebody who already stands there. */
  constructor(rig: Rig, person: Person, curves: Curves, draw: number[] = drawOf(1), mover = new Mover(rig, person)) {
    this.rig = rig
    this.mover = mover
    this.time = mover.time
    this.clear = new Clearance(rig)
    this.inner = this.mover
    this.shape = footShape(rig.measures)
    const m = rig.measures, r = rig.rest
    const gap = (a: string, b: string) => Math.hypot(...[0, 1, 2].map((k) => r[bone(a)][k] - r[bone(b)][k]))
    this.segments = [gap('thigh_l', 'calf_l'), gap('calf_l', 'foot_l')]
    this.leg = this.segments[0] + this.segments[1]
    this.hips = [0, r[bone('thigh_l')][1] - r[bone('pelvis')][1], r[bone('thigh_l')][2] - r[bone('pelvis')][2]]
    this.walk = new Gait(curves, 'walk', person, m.bmi, m.stature, draw)
    this.run = curves.run === 'fukuchi' ? new Fukuchi(new Gait(curves, 'walk', person, m.bmi, m.stature, [])) : new Gait(curves, 'run', person, m.bmi, m.stature, draw.slice(0, 4).map((v) => v * 0.5))
    // A stop without a recorded halt needs more steps. Losing 0.7 m/s per step straightened
    // the front knee before touchdown and snapped it back in a tick.
    if (this.run instanceof Fukuchi) this.mover.brake = 0.4
    this.curves = curves
    this.gaitOf = (name) => new Gait(curves, name, person, m.bmi, m.stature, draw)
    const { stepScale, stanceExtra, halfWidth } = this.mover.traits
    this.plain = { stepScale, stanceExtra, halfWidth }
    this.frame = this.mover.current
    const f = this.frame
    this.state = { l: { goal: f.feet.l, heel: { x: 0, v: 0 } }, r: { goal: f.feet.r, heel: { x: 0, v: 0 } } }
    const p = f.world.position[bone('pelvis')]
    this.offset = [p[0] - f.com[0], p[2] - f.com[2]]
    // rhythm of a run: the share of the stride on the floor is the measured one
    const leg = this.leg, own = this.inner.contactTime.bind(this.mover)
    this.inner.contactTime = (s: Step) => this.yields > 0 ? own(s) : clamp(this.run.at(s.speed / Math.sqrt(G * leg)).scale('stance'), 0.25, 0.45) * 2 * s.time
  }

  /** how a load changes the walk (load.ts) */
  burden = FREE
  /** the speed this person walks at when nobody says another */
  get chosen() {
    return this.walk.chosen * slower(this.burden)
  }

  command(c: Command) {
    this.mover.command(c.action === 'walk' && c.speed === undefined ? { ...c, speed: this.chosen } : c)
  }
  get current() {
    return this.frame
  }

  /** The engine plans its next step with the length and the time on the floor that people of this kind take. */
  private rhythm() {
    const t = this.mover.traits
    if (this.yields > 0) return void Object.assign(t, this.plain)
    const v = Math.max(this.inner.last.speed, this.inner.goal.speed > 0 ? Math.min(this.inner.goal.speed, this.inner.last.speed + 0.4) : 0.45, 0.45)
    const g = this.walk.at(v / Math.sqrt(G * this.leg))
    const engine = 1.26 * t.leg * (v / Math.sqrt(G * t.leg)) ** 0.6
    const side: Side = this.inner.last.side === 'l' ? 'r' : 'l'
    const slow = clamp(v / Math.sqrt(G * this.leg) / this.walk.slowest, 0, 1) ** 0.6
    t.stepScale = clamp((g.scale('step', side) * this.leg * slow) / engine, 0.6, 1.35) * shorter(this.burden)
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

  advance(dt: number, ask: Ask = {}): Frame {
    this.mover.hear(ask)
    const steps = Math.max(1, Math.ceil(dt * 60 - 1e-6))
    for (let i = 0; i < steps; i++) this.tick(dt / steps)
    return this.frame
  }

  /** On by `dt` in the plan alone: where the feet go and the body travels, for a gait nobody sees yet. */
  glide(dt: number) {
    const from = this.inner.com as [number, number], was = [...from]
    this.goes(dt)
    const by = [this.inner.com[0] - was[0], 0, this.inner.com[1] - was[1]], move = (p: Vec3) => p.map((v, k) => v + by[k]) as Vec3
    const { world, com } = this.frame, feet = { ...this.frame.feet }, contact = { l: true, r: true }
    for (const side of SIDES) {
      const { current: c, next } = this.inner.feet[side] as { current: Step; next?: Step }
      contact[side] = !next || this.time < c.lift
      if (contact[side]) feet[side] = planted(this.shape, c.x, c.y, c.z, c.yaw, 0)
      this.state[side] = { goal: feet[side], heel: { x: feet[side].pitch, v: 0 } }
    }
    this.frame = { ...this.frame, world: { ...world, position: world.position.map(move) }, com: move(com), feet, contact, time: this.time }
    this.mover.adopt(this.frame, dt)
  }

  /** the step each foot left before its time */
  private readonly early: Partial<Record<Side, Step>> = {}

  /** Brings the body to a planted foot its leg does not reach: the way the foot lies, and never far. With the other foot
   *  down already this one may leave a little early instead of pulling the body down. */
  private carry(foot: Vec3, got: Vec3, com: [number, number], position: Vec3, down: boolean) {
    const by = [foot[0] - got[0], foot[2] - got[2]], room = Math.max(0, 0.07 * this.leg - Math.hypot(...this.held)), part = Math.min(1, room / Math.max(1e-6, Math.hypot(...by)))
    for (const [k, axis] of [[0, 0], [1, 2]]) (com[k] += by[k] * part), (this.held[k] += by[k] * part), (position[axis] += by[k] * part)
    const low = down ? clamp(got[1] - foot[1], 0, Math.max(0, 0.12 * this.leg - this.sag)) : 0
    position[1] -= low
    this.sag += low
  }

  /** How soon a foot of a turn may go down to a tread below, 0 to 1: once it is out over the edge, where the way down is long, or the thigh would come up to where no hip bends. It is at the end of its way at `goes`. */
  private sinksFrom(off: { goal: FootGoal; low: number }, on: FootGoal, to: Step, goes: number) {
    const way = Array.from({ length: 16 }, (_, i) => {
      const u = i / 15, part = settle(u / goes), at = off.goal.ankle.map((v, k) => mix(v, on.ankle[k], part)) as Vec3, s = goalSole(this.shape, { ankle: at, pitch: 0, yaw: off.goal.yaw + wrap(to.yaw - off.goal.yaw) * part })
      return { u, floor: Math.max(...[s.heel, s.ball, s.toe].map((p) => Math.min(off.low, this.mover.ground(p[0], p[2])))) }
    })
    const high = (u: number, from: number) => mix(off.low, to.y, smooth((u - from) / (1 - from))) + 0.035 * Math.sin(Math.PI * u) ** 2
    for (let from = mix(SINKS, 0.1, smooth((off.low - to.y - 0.2) / 0.1)); from < SINKS; from += 0.04) if (way.every(({ u, floor }) => high(u, from) > Math.min(high(u, SINKS) - 1e-6, floor + 0.012 * smooth((1 - u) * 5)))) return from
    return SINKS
  }

  /** A foot in the air over stairs, as the engine does it: it rises early for an edge ahead, leaves one behind slowly, and waits behind an edge it is still under. */
  private clearEdges(goal: FootGoal, off: { raised: number; rate: number; back: number; high?: number; along?: number }, to: Step, over: Step['kind'], top: number, u: number, dt: number) {
    const x = Math.sin(to.heading), z = Math.cos(to.heading), left = Math.max(0, to.strike - this.time), s = goalSole(this.shape, goal), points = [s.heel, s.ball, s.toe], floor = (p: Vec3, d: number) => this.mover.ground(p[0] + x * d, p[2] + z * d)
    const end = smooth((1 - u) * (over === 'up' ? 12 : 4)), clear = 0.016 * smooth(u * 5) * (over === 'up' ? end : smooth((1 - u) * 5)), late = (1 - smooth((1 - u) * 2.5 - 0.1)) * 0.5, down = (1 - smooth((1 - u) * 4)) * 0.3, early = (1 - smooth(u * (over === 'up' ? 4 : 3))) * 0.25, most = 2 * dt
    let need = 0
    // the filter below comes late: on its way down the foot is asked where it will be a sixtieth of a second on
    const sinks = off.high === undefined || over !== 'down' ? 0 : clamp(off.high - goal.ankle[1], 0, 2 * dt) / dt / 60
    off.high = goal.ankle[1]
    // and on its way up it sees the edge as far off as it will be then, or it would be lifted over it by 2 cm in one tick
    const along = goal.ankle[0] * x + goal.ankle[2] * z, near = over === 'up' && off.along !== undefined ? clamp(along - off.along, 0, 0.08) * 2 : 0
    off.along = along
    for (const p of points) {
      let high = Math.min(top, floor(p, 0))
      for (let d = 0.0125; d < 0.36; d += 0.0125) {
        const ahead = Math.min(top, floor(p, d + near)) - d * UP - late, behind = d < 0.21 ? Math.min(top, floor(p, -d)) - d * DOWN - down : -1e9
        high = Math.max(high, Math.max(ahead, behind) - early)
      }
      need = Math.max(need, high + clear - p[1] + sinks * smooth((high + 0.05 + sinks - p[1]) / 0.05))
    }
    // the margin is gone by the landing, or the foot would stop short of the tread and then fall on it
    const soft = 0.02 * (over === 'up' ? end : smooth((1 - u) * 5)) + 1e-6, wanted = need > soft ? need : need > -soft ? (need + soft) ** 2 / (4 * soft) : 0
    const quick = wanted > off.raised ? 60 : 22, e = off.raised - wanted, k = off.rate + quick * e, fade = Math.exp(-quick * dt)
    off.raised = Math.min(Math.max(0, wanted + (e + k * dt) * fade), Math.max(0.02, 2 * left))
    off.rate = (off.rate - quick * k * dt) * fade
    // a sole a few millimetres under its own tread has no riser ahead of it: rising is enough
    const inside = (by: number) => points.some((p) => floor(p, -by) > p[1] + off.raised + 0.02)
    let back = Math.max(0, off.back - most)
    while (back < 0.3 && inside(back)) back += 0.002
    // further back it is still inside: what is in the way is the step it is leaving, and only going higher helps
    if (back >= 0.3) back = Math.max(0, off.back - most)
    off.back = back
    // on its way down a high step a foot stays out in front of the edge it has passed, or the heel would come back into the riser below it: the treads of common steps have room for that
    let forth = 0
    const high = smooth((to.riser - 0.17) / 0.01)
    if (over === 'down' && high > 0) for (const p of points) {
      const edge = floor(p, -CLEARS)
      if (edge < to.y + 0.02) continue
      let far = 0
      while (far < 0.04 && floor(p, far - CLEARS) >= edge - 1e-6) far += 0.001
      forth = Math.max(forth, far * smooth((0.04 - far) / 0.02) * smooth((edge + 0.06 - p[1] - off.raised) / 0.05) * high)
    }
    goal.ankle[0] += x * (forth - back)
    goal.ankle[1] += off.raised * end
    goal.ankle[2] += z * (forth - back)
  }

  /** a point from a hip: to the left, up and ahead of the way of travel */
  private fromHip(p: Vec3, hip: Vec3, heading: number): Vec3 {
    const x = p[0] - hip[0], z = p[2] - hip[2], s = Math.sin(heading), c = Math.cos(heading)
    return [x * c - z * s, p[1] - hip[1], x * s + z * c]
  }

  /** What the wrist has to do for the hand to swing by `by` against the forearm, seen from the side of the chest. */
  private wristFor(world: Frame['world'], side: Side, by: number, pronation: number) {
    const m = this.rig.measures, sign = side === 'l' ? 1 : -1, frame = armFrame(m, 'l'), hand = [frame.u(2), frame.w(2)].map((v) => (side === 'r' ? mirrorX(v) : v)), j = m.joints
    const fore = [0, 1, 2].map((k) => (j.wrist[k] - j.elbow[k]) * (k === 0 ? sign : 1)) as Vec3, long = Math.hypot(...fore)
    const chest = world.rotation[bone('spine_03')], turned: Quat = mul(world.rotation[bone(`lowerarm_${side}`)], axisAngle(fore.map((v) => v / long) as Vec3, sign * pronation))
    const into = (v: Vec3) => rotate(inverse(chest), rotate(turned, v))
    const d = into(fore.map((v, k) => (v * (k === 0 ? sign : 1)) / long) as Vec3), palm = into(hand[0].map((v) => -v) as Vec3), w = into(hand[1]), n = Math.hypot(d[1], d[2])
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
      if (this.push?.step !== stands || Math.abs(this.push.lift - stands.lift) > 1e-3 || (Math.abs(lands - this.lands) > 0.001 && stands.lift - this.time > 0.08)) {
        const flight = clamp((next?.strike ?? stands.strike + stands.time) - stands.lift, 0.03, 0.3), leaves = height(stance)
        this.lands = lands
        const t0 = this.time - dt, from = { ...this.mass }
        this.push = { step: stands, lift: stands.lift, t0, from, to: thrown(from, Math.max(0.05, stands.lift - t0), leaves, lands, flight) }
      }
      const { t0, from, to, lift } = this.push
      this.mass = between(from, to, Math.max(0.05, lift - t0), this.time - t0)
    } else this.mass = { y: this.mass.y + this.mass.v * dt - (G * dt * dt) / 2, v: this.mass.v - G * dt, a: -G }
    return true
  }

  /** whether the floor changes its height so close ahead */
  private edgeWithin(far: number, heading: number) {
    const [x, z] = this.inner.com as [number, number], { mover } = this
    if (!mover.flights.length) return false
    const y = mover.ground(x, z)
    for (let d = 0.1; d <= far; d += 0.1) if (mover.ground(x + Math.sin(heading) * d, z + Math.cos(heading) * d) !== y) return true
    return false
  }

  /** Hands the body back to the engine once the last of a walk has died away. */
  private idle(e: Frame, always: boolean): boolean {
    if (!always && e.state !== 'stand' && e.state !== 'crouch') return false
    this.mass = { y: e.com[1], v: 0, a: 0 }
    this.bounces = false
    this.push = undefined
    const p = e.world.position[bone('pelvis')]
    this.angles = e.angles
    this.offset = [p[0] - e.com[0], p[2] - e.com[2]]
    this.sag = this.sinks = this.tip = 0
    this.held = [0, 0]
    this.palm.l = this.palm.r = { wrist: 0, deviation: 0 }
    for (const side of SIDES) this.state[side] = { goal: e.feet[side], heel: { x: e.feet[side].pitch, v: 0 } }
    this.frame = e
    return true
  }

  /** The plan of one tick, and where in which gait that is. */
  private goes(dt: number) {
    this.rhythm()
    const e = this.mover.decide(dt)
    this.time = this.mover.time
    const feet = this.inner.feet as Record<Side, { current: Step; next?: Step }>
    const L = this.leg, unit = Math.sqrt(G * L)
    // speed of travel, without the ripple of the single steps
    const way = this.inner.velocity as [number, number]
    const forward = e.state === 'stand' || e.state === 'crouch' ? 0 : way[0] * Math.sin(e.heading) + way[1] * Math.cos(e.heading)
    const speed = Math.max(0, follow(this.pace, forward, 6, dt)) / unit
    const running = this.inner.running as boolean
    this.runs += ((running ? 1 : 0) - this.runs) * (1 - Math.exp(-9 * dt))
    for (const side of SIDES) {
      if (feet[side].current.strike > this.struck[side] + 1e-6) this.walk.begin(side)
      this.struck[side] = feet[side].current.strike
    }
    this.walk.settle(dt)
    const w = this.walk.at(speed), r = this.run.at(speed)
    // on stairs from the landing before the first riser to the landing after the last
    const [under, over] = feet.l.current.strike > feet.r.current.strike ? [feet.l.current, feet.r.next] : [feet.r.current, feet.l.next], next = () => this.mover.ground(under.x + Math.sin(e.heading) * NEXT, under.z + Math.cos(e.heading) * NEXT),
      // the curves of a flight count on one more tread: on the landing the walk takes over as the foot comes down, not when the next step is known
      kind = over?.kind ?? (under.kind === 'up' && next() <= under.y + 0.01 ? 'walk' : under.kind), onStairs = !this.inner.standing && (kind === 'up' || kind === 'down')
    if (onStairs) this.way = kind
    const goesUp = this.way === 'up' ? 1 : 0
    this.upward = this.climb > 0 ? clamp(this.upward + Math.sign(goesUp - this.upward) * Math.min(dt / ONTO, Math.abs(goesUp - this.upward)), 0, 1) : goesUp
    // the arms begin as soon as the next step is known to be one, and calm down as soon as nobody wants to run any more
    this.bends = clamp(this.bends + (((over?.kind ?? under.kind) === 'run' && this.inner.wish(under).run ? 1 : -1) * Math.max(0.9, this.beat.rate) * dt), 0, BENDS.swing)
    this.climb = clamp(this.climb + ((onStairs && this.stairs ? 1 : -1) * dt) / ONTO, 0, 1)
    const near = !this.stairs && !this.inner.standing && (this.edgeWithin(0.3 + 0.5 * speed * unit, e.heading) || Math.abs(feet.l.current.y - feet.r.current.y) > 0.01)
    this.yields = clamp(this.yields + ((onStairs && !this.stairs) || near ? dt : -dt) / YIELD, 0, 1)
    const climb = smooth(this.climb), alone = smooth(this.yields), ups = smooth(this.upward)
    if (onStairs) this.ended = kind === 'down' && under.kind === 'down' && (over?.y ?? next()) > under.y - 0.01 ? Math.min(1, this.ended + dt / FOOT) : Math.max(0, this.ended - dt / FOOT)
    else this.ended = this.climb > 0 && this.ended > 0 ? Math.min(1, this.ended + dt / FOOT) : 0
    /** how much of a gait this is at all, on the level and on stairs */
    const flat = smooth(speed / (w.slowest * 0.85)) * (1 - climb) * (1 - alone), g = flat + climb, stair = g > 0 ? climb / g : 0
    const swing = clamp(speed / w.slowest, 0, 1), quick = clamp(speed - QUICK.from, 0, QUICK.most)
    const q = smooth(this.runs)
    // somebody who has just stopped lets the last stride die away instead of jumping out of it
    if (this.inner.standing) this.beat = { p: this.beat.p + this.beat.rate * dt, rate: this.beat.rate * Math.exp(-5 * dt) }
    else {
      const to = this.phase()
      this.beat = { p: to, rate: dt > 0 ? clamp((to - this.beat.p - Math.round(to - this.beat.p)) / dt, 0, 1.5) : 0 }
    }
    follow(this.leads, running ? 1 : 0, 3.5, dt)
    // what carries the body round is the floor: it leans until the push from the feet goes through it
    const round = running && over ? wrap(over.heading - under.heading) / Math.max(0.2, over.strike - under.strike) : 0
    follow(this.bank, running && !over ? this.bank.x : clamp(Math.atan((speed * unit * round) / G), -0.35, 0.35), 6, dt)
    follow(this.straight, Math.max(0, 1 - 4 * g), 9, dt)
    // on stairs the body rises evenly from one tread to the next; what it does besides is in the curve
    // from where it is as the next tread is known to that tread as the foot lands on it
    const goal = over ?? under
    // whoever sets off from the last tread makes that very step one of a walk
    const treads = under.kind === 'up' || under.kind === 'down', planned = this.ramp.to === goal && !!this.ramp.over === treads
    let tread: number
    if (treads) {
      // people rise or sink from the moment they land on a tread, before the other foot has left the last one: until that foot has a
      // plan, the floor ahead says how high the next tread is
      const ahead = over?.y ?? (under.kind === 'up' ? Math.max : Math.min)(under.y, next()), ends = over?.strike ?? under.strike + under.time
      const part = clamp((this.time - under.strike) / Math.max(0.1, ends - under.strike), 0, 1)
      const line = mix(under.y, ahead, part - (under.kind === 'up' ? HEAVY * Math.sin(Math.PI * part) : 0))
      if (!planned) this.ramp = { to: goal, over: true, y: this.ramp.now - line, at: this.time - dt, now: this.ramp.now }
      tread = line + this.ramp.y * Math.exp(-10 * (this.time - this.ramp.at))
    } else {
      if (!planned) this.ramp = { to: goal, y: this.ramp.now, at: this.time - dt, now: this.ramp.now }
      const share = over ? clamp((this.time - this.ramp.at) / Math.max(0.1, over.strike - this.ramp.at), 0, 1) : 1
      tread = mix(this.ramp.y, goal.y, over ? share : smooth((this.time - this.ramp.at) / 0.2))
    }
    this.ramp.now = tread
    const level = follow(this.carried, tread, CARRY, dt) + (2 / CARRY) * this.carried.v
    return { moment: e, feet, way, running, w, r, climb, alone, ups, flat, g, stair, swing, quick, q, tread, level }
  }

  /** how far the arms go in a run, of a young runner's: only young people were recorded running, so the old swing less by as much as they do in a walk */
  private get swings() {
    return Math.min(1, this.mover.traits.armSwing / 50)
  }

  private tick(dt: number) {
    const { moment, feet, way, running, w, r, climb, alone, ups, flat, g, stair, swing, quick, q, tread, level } = this.goes(dt), L = this.leg
    // the engine makes a body only where some of it is left to see: solving two of them for one frame is dear
    const whole = g >= 1 && climb < 1e-3, e = whole ? this.mover.outline(moment) : this.mover.pose(moment)
    const p = this.beat.p
    // the elbows close first, and the arms take up their swing as the run gets quicker
    const bent = smooth(this.bends / BENDS.bend), swung = smooth(this.bends / BENDS.swing)
    const level2 = (name: string, at: number, side: Side) => {
      const arms = ARMS.includes(name), runs = arms ? bent : q
      return (runs < 1 ? w.body(name, at, swing, side) * (1 - runs) : 0) + (runs > 0 ? r.body(name, at, (name === 'armFlex' ? this.swings : 1) * (arms ? swung / runs : 1), side) * runs : 0)
    }
    /** the body of somebody on stairs */
    const steps = (name: string, at: number, side: Side) => {
      const { stairs } = this
      if (!stairs) return w.body(name, at, 1, side)
      return (ups < 1 ? stairs.down.body(name, at, 1, side) * (1 - ups) : 0) + (ups > 0 ? stairs.up.body(name, at, 1, side) * ups : 0)
    }
    const fit = { up: mix(FIT.down.up, FIT.up.up, ups), ahead: mix(FIT.down.ahead, FIT.up.ahead, ups) }
    const both = (name: string, at = p, side: Side = 'l') => (stair < 1 ? level2(name, at, side) * (1 - stair) : 0) + (stair > 0 ? steps(name, at, side) * stair : 0)
    const onto = (name: string, engine: number) => mix(engine, both(name), g)

    // nothing learned is left in it: the engine stands, waits, crouches and turns round by itself
    // on a flight not before hips that went down for a foot are up again
    const down = this.sag > 5e-4 && SIDES.some((s) => this.mover.within(feet[s].current, 0))
    if (g < 1e-3 && (alone === 1 || !down) && this.idle(e, alone === 1)) return
    // --- pelvis, trunk, head
    const at = e.angles
    const turning = at.pelvis!.turn! - e.heading
    const pelvis = { tilt: onto('tilt', at.pelvis!.tilt!) , list: onto('list', at.pelvis!.list!), turn: e.heading + mix(turning, both('turn'), g) }
    // the engine leans with the acceleration; what it adds to its own steady lean is kept
    const lean = clamp(Math.atan((this.inner.springs.get('acc')?.x ?? 0) / G) * 0.55, -0.12, 0.2) * g
    this.tip *= Math.exp(-7 * dt)
    pelvis.tilt += lean * 0.6 + this.tip
    pelvis.list -= this.bank.x * q
    const spine = { flex: onto('flex', at.spine!.flex!) + lean * 0.35 - this.tip, side: onto('side', at.spine!.side!), twist: onto('twist', at.spine!.twist!) }
    const enginePitch = -(at.pelvis!.tilt! + at.spine!.flex! + at.neck!.flex! + at.head!.flex!)
    const engineTilt = -at.pelvis!.list! + at.spine!.side! + at.neck!.side! + at.head!.side!
    // the recordings on stairs have no head: there the engine says where the eyes look
    const gaze = { yaw: moment.look + level2('face', p, 'l') * flat, pitch: mix(enginePitch, -4 * deg - (level2('look', p, 'l') - mix(w.mean('look'), r.mean('look'), q)), flat), tilt: mix(engineTilt, level2('roll', p, 'l'), flat), forward: this.mover.traits.neck * deg }

    // --- where the pelvis would be, to know what the legs can reach
    const plan = this.inner.com as [number, number]
    // the plan knows a mass on a stick; measured hips travel a little ahead of where that puts them
    const lead = (mix((FIT.walk.ahead + QUICK.ahead * quick) * swing, FIT.run.ahead, this.leads.x) * flat + fit.ahead * climb) * L
    this.held = this.held.map((v) => v * Math.exp(-10 * dt)) as [number, number]
    const com: [number, number] = [plan[0] + Math.sin(e.heading) * lead + this.held[0], plan[1] + Math.cos(e.heading) * lead + this.held[1]]
    const local = localRotations(this.rig.measures, { pelvis })[bone('pelvis')]
    const middle = rotate(local, this.hips)
    const flight = stair * (1 - smooth(this.ended))
    const walked = level + this.shape.ankle + ((flight < 1 ? w.body('height', p, swing, 'l') + FIT.walk.up + QUICK.up * quick + follow(this.rise, this.rise.to, 4, dt) * (0.5 + 0.5 * Math.cos(2 * TAU * p)) * swing * (1 - q) : 0) * (1 - flight) + (flight > 0 ? (steps('height', p, 'l') + fit.up) * flight : 0)) * L - middle[1]
    const last = this.frame.com[1] - this.frame.world.position[bone('pelvis')][1]
    const caught = this.throws(dt, feet, (at, onto) => {
      const left = onto ? Math.max(0, onto.strike - this.time) : 0, far = onto ? Math.sin(e.heading) * (onto.x - com[0] - way[0] * left) + Math.cos(e.heading) * (onto.z - com[1] - way[1] * left) : 0
      // round a bend it lands out to the side, further than under its hip
      const out = onto && this.bank.x ? smooth(Math.abs(this.bank.x) / (3 * deg)) * (Math.cos(e.heading) * (onto.x - com[0] - way[0] * left) - Math.sin(e.heading) * (onto.z - com[1] - way[1] * left) - this.rig.rest[bone(`thigh_${onto.side}`)][0]) : 0
      // Keep a bend in the knee on contact, even while braking.
      const reach = r instanceof Fukuchi ? 0.982 : FIT.run.reach
      return level + this.shape.ankle + Math.min((r.body('height', at, 1, 'l') + FIT.run.up) * Math.cos(this.bank.x), Math.sqrt(Math.max(0.6, reach ** 2 - (far / L) ** 2 - (out / L) ** 2))) * L - middle[1] + ((onto ? this.above.lands : this.above.leaves) ?? last)
    }, r.scale('stance'), running)
    if (!caught && this.bounces) this.after = { e: this.mass.y - last - walked, v: clamp(this.mass.v, -0.6, 0.6) }
    this.bounces = caught
    const k1 = this.after.v + 11 * this.after.e, fade1 = Math.exp(-11 * dt)
    this.after = caught ? { e: 0, v: 0 } : { e: (this.after.e + k1 * dt) * fade1, v: (this.after.v - 11 * k1 * dt) * fade1 }
    const high = caught ? this.mass.y - last : walked + this.after.e
    const position: Vec3 = [com[0] + this.offset[0], mix(e.world.position[bone('pelvis')][1], high, caught ? 1 - alone : g), com[1] + this.offset[1]]
    const hipOf = (side: Side): Vec3 => {
      const h = rotate(local, [0, 1, 2].map((c) => this.rig.rest[bone(`thigh_${side}`)][c] - this.rig.rest[bone('pelvis')][c]) as Vec3)
      return [position[0] + h[0], position[1] + h[1], position[2] + h[2]]
    }

    // --- feet
    const goals = {} as Record<Side, FootGoal>
    // the engine may take a foot off the floor a tick before it knows where that foot goes; it stays down until then
    const contact = { l: (e.contact.l && this.early.l !== feet.l.current) || !feet.l.next, r: (e.contact.r && this.early.r !== feet.r.current) || !feet.r.next }
    /** how a foot would lie if its leg were long enough */
    const asked: Partial<Record<Side, number>> = {}
    let drop = 0
    /** how long a leg was in the last tick, from hip to ankle */
    const legWas = (side: Side) => Math.hypot(...[0, 1, 2].map((k) => this.frame.world.position[bone(`foot_${side}`)][k] - this.frame.world.position[bone(`thigh_${side}`)][k]))
    const place = (side: Side) => {
      const foot = feet[side], st = this.state[side], c = foot.current
      const of = (k: Step['kind']) => (k === 'run' ? r : k === 'up' || k === 'down' ? (this.stairs?.[k] ?? w) : w), model = of((foot.next ?? c).kind)
      if (contact[side]) {
        st.takeoff = undefined
        const nominal = c.strike + 2 * c.time * (c.kind === 'run' ? clamp(r.scale('stance'), 0.25, 0.45) : clamp(of(c.kind).scale('stance'), 0.57, 0.7))
        const lift = c.lift < Infinity ? c.lift : nominal
        // the plan may call a foot away earlier than it had said: the heel hurries then, and does not jump to the end of its roll
        const long = Math.max(0.1, lift - c.strike), due = clamp((this.time - c.strike) / long, 0, 1), u = st.rolled?.of === c ? Math.min(due, st.rolled.u + (HURRY * dt) / long) : due
        st.rolled = { of: c, u }
        const full = c.strike < -1e8 ? 0 : smooth(c.gait * 1.1) * (c.lift < Infinity || u < 0.5 ? 1 : 0)
        // in a turn on a flight the other foot goes another way, and this one is not rolled off over its toes: it would be left behind on a tread above
        const beside = feet[other(side)], turns = Math.abs(wrap((beside.next ?? beside.current).heading - c.heading)), across = this.mover.within(c, 0) || Math.abs((beside.next ?? beside.current).y - c.y) > 0.02 ? 1 - smooth((turns - 15 * deg) / (25 * deg)) * smooth((u - 0.15) / 0.3) : 1
        const share = (u < 0.4 ? full : full * g) * (1 - alone)
        // out of standing the engine lifts the heel for hips that shake by a millimetre as the other foot goes
        let own = this.straight.x > 0.02 && this.frame.contact[side] && !contact[other(side)] ? follow(st.heel, e.feet[side].pitch, 30, dt) : (st.heel = { x: e.feet[side].pitch, v: 0 }).x
        // on a flight a heel that already rose for its leg is overtaken by that of the engine: it gathers speed, and does not take it on in one tick
        if (st.goes && this.frame.contact[side] && this.mover.within(c, 1)) own = Math.max(own, st.goal.pitch + Math.min(0, st.goes.pitch) - GATHERS)
        let pitch = mix(own, of(c.kind).foot('stancePitch', u, side), share) * across
        const reach = (x: number) => {
          const f = planted(this.shape, c.x, c.y, c.z, c.yaw, x), h = hipOf(side)
          return Math.hypot(f.ankle[0] - h[0], f.ankle[1] - h[1], f.ankle[2] - h[2])
        }
        // somebody standing has straight legs
        const wanted = mix(stretch(reach(pitch), L), Math.min(reach(pitch), 0.9998 * L), this.straight.x)
        if (wanted < reach(pitch) - 1e-5) {
          // late in the stance the heel rises for it, early on the pelvis comes down
          const heel = smooth((u - 0.35) / 0.2) * across
          let lo = Math.max(-75 * deg, pitch - 0.6), hi = pitch
          for (let i = 0; i < 16; i++) {
            const half = (lo + hi) / 2
            if (reach(half) > wanted) hi = half
            else lo = half
          }
          asked[side] = pitch
          pitch = mix(pitch, lo, heel)
          const low = lower(planted(this.shape, c.x, c.y, c.z, c.yaw, pitch).ankle, hipOf(side), wanted)
          // nor does one in the last moment of its roll, about to let go
          drop = Math.max(drop, mix(low, Math.min(low, this.sag + SINK * dt), heel))
        }
        goals[side] = planted(this.shape, c.x, c.y, c.z, c.yaw, pitch)
      } else {
        const to = foot.next!, climbs = to.y - c.y
        // the last step off a flight, beside or past the foot that is there already, is one of a walk to the plan, and one of stairs to the leg that still has its tread to climb
        const over: Step['kind'] = to.kind === 'walk' && Math.abs(climbs) > 0.02 ? (climbs > 0 ? 'up' : 'down') : to.kind, riser = to.riser || Math.abs(climbs), rises = over === 'up' || over === 'down', swings = of(over)
        // seen from where the hip was in that last tick on the floor, or the foot starts a step's worth of a tick too far back
        // and on stairs from where it would have been without going down for a leg, as the hips do below, or the foot sets off with a hop as high as that
        const [hx, hy, hz] = this.frame.world.position[bone(`thigh_${side}`)], held = rises || climb > 0 || this.mover.within(c, 1) ? this.sag : 0
        if (!st.takeoff) st.takeoff = { goal: st.goal, time: this.time - dt, from: this.fromHip(st.goal.ankle, [hx, hy + held, hz], to.heading), raised: 0, rate: 0, back: 0, low: lowest(this.shape, st.goal), far: legWas(side), aslant: this.mover.aslant(c, to) }
        const off = st.takeoff, u = clamp((this.time - off.time) / Math.max(0.08, to.strike - off.time), 0, 1)
        const landing = model.foot('stancePitch', 0, side) * smooth(to.gait * 1.1)
        const on = planted(this.shape, to.x, to.y, to.z, to.yaw, landing)
        const out = swings.foot('swingAside', u, side) * L * (side === 'l' ? 1 : -1)
        const span = Math.hypot(on.ankle[0] - off.goal.ankle[0], on.ankle[2] - off.goal.ankle[2])
        // a short step is a small copy of a full one
        // on stairs it is as much as it climbs: two risers are a full one
        const from = off.goal.ankle[1] - this.shape.ankle
        const size = rises ? clamp(Math.abs(on.ankle[1] - off.goal.ankle[1]) / (2 * Math.max(0.05, riser)), 0.6, 1) : clamp(span / (2 * model.scale('step') * L), 0, 1.1)
        const yaw = off.goal.yaw + wrap(to.yaw - off.goal.yaw) * smooth(u)
        // the people our curves come from went down treads of 44 cm: on common ones the thigh of another study rises 10 degrees less and sinks sooner, and the toes point down where theirs were nearly level
        const common = over === 'down' ? stairCycle('down', Math.min(riser, COMMON.riser)) : undefined
        const points = (x: number) => {
          if (!common) return swings.foot('swingPitch', x, side) * size
          const at = legAt(common, Math.min(0.9999, mix(COMMON.leaves, 1, x)))
          return (at.thigh - at.knee + at.ankle) * deg * size
        }
        const first = points(0), last = points(1)
        const pitch = points(u) + (off.goal.pitch - first) * (1 - smooth(u * 1.6)) + (on.pitch - last) * smooth((u - 0.4) / 0.6)
        // the leg swings from the hip as measured; where it left the floor and where it has to land bend that path
        // the difference at the start is one of angles: the recorded shortening of a bent knee would snap a straight one
        // on our treads, shorter than the recorded ones, the thigh begins steeper: kept on for long it would lift the knee to the hip
        const a0 = 1 - smooth(u / (over === 'down' ? 0.35 : 0.7)), a1 = smooth((u - 0.3) / 0.7), [upper, lowerLeg] = this.segments
        const chain = (thigh: number, knee: number) => [upper * Math.sin(thigh) + lowerLeg * Math.sin(thigh - knee), -upper * Math.cos(thigh) - lowerLeg * Math.cos(thigh - knee)]
        const recorded = (x: number) => {
          const own = [swings.foot('swingThigh', x, side) * size, swings.foot('swingKnee', x, side) * size]
          if (!common) return own
          const at = legAt(common, Math.min(0.9999, mix(COMMON.leaves, 1, x)))
          return [mix(own[0], at.thigh * deg * size, COMMON.share), mix(own[1], at.knee * deg * size, COMMON.share)]
        }
        const long = Math.hypot(off.from[1], off.from[2]), knee0 = Math.PI - Math.acos(clamp((upper ** 2 + lowerLeg ** 2 - long ** 2) / (2 * upper * lowerLeg), -1, 1))
        const thigh0 = Math.atan2(off.from[2], -off.from[1]) + Math.atan2(lowerLeg * Math.sin(knee0), upper + lowerLeg * Math.cos(knee0)), was = recorded(0)
        const sin = Math.sin(to.heading), cos = Math.cos(to.heading)
        const [thigh, knee] = recorded(u), [thigh1, knee1] = recorded(1), now = chain(thigh + (thigh0 - was[0]) * a0, knee + (knee0 - was[1]) * a0), begin = chain(thigh0, knee0), last2 = chain(thigh1, knee1), h = hipOf(side), left = Math.max(0, to.strike - this.time)
        const there: Vec3 = [h[0] + way[0] * left, h[1] + (caught ? this.lands - this.mass.y : (both('height', side === 'l' ? 0 : 0.5) - both('height')) * L * g) + (to.y - tread + (tread - level) * (1 - (1 + CARRY * left) * Math.exp(-CARRY * left))), h[2] + way[1] * left]
        const land = this.fromHip(on.ankle, there, to.heading)
        let ahead = now[0] + (off.from[2] - begin[0]) * a0 + (land[2] - last2[0]) * a1
        // the foot of a run slows down before it lands: the last of its way is shorter
        ahead += 0.2 * q * (to.strike - off.time) * (1 - u) * smooth((u - 0.6) / 0.4)
        // brought down a single step, a foot goes out past the edge first and down after it; its recorded path is one of two steps
        const falls = off.goal.ankle[1] - on.ankle[1], single = smooth((0.6 - span / L) / 0.2) * smooth(falls / 0.06 - 1) * (rises ? smooth((1.7 - falls / Math.max(0.05, riser)) / 0.5) : 1)
        const goes = sin * (h[0] - off.goal.ankle[0]) + cos * (h[2] - off.goal.ankle[2]) + ahead
        // as much of its way as lies ahead: whoever turns round on a flight puts it down beside them
        const onward = sin * (on.ankle[0] - off.goal.ankle[0]) + cos * (on.ankle[2] - off.goal.ankle[2]), past = goes - onward
        if (single > 0) ahead += (onward * smooth(u / 0.6) - goes) * single
        // people drew the foot back onto treads of 41 cm; onto a common one it would come back sliding
        else if (over === 'up' && past > 0) ahead -= past - PAST * (1 - Math.exp(-past / PAST))
        const up = now[1] + (off.from[1] - begin[1]) * a0 + (land[1] - last2[1]) * a1
        const aside = mix(off.from[0], land[0], smooth(u)) + out * size
        const mine: FootGoal = {
          ankle: [h[0] + sin * ahead + cos * aside, h[1] + up, h[2] + cos * ahead - sin * aside],
          pitch, yaw, toes: (off.goal.toes ?? 0) * (1 - smooth(u * 2.2)) + 0.12 * Math.sin(Math.PI * u) * size + (on.toes ?? 0) * smooth((u - 0.5) / 0.4),
        }
        if (single > 0) {
          const height = mix(off.low, to.y, smooth((u - 0.45) / 0.55)) + 0.035 * Math.sin(Math.PI * smooth(u))
          mine.ankle[1] += (height - lowest(this.shape, mine)) * single
        }
        off.edged ||= climb > 0.01 || rises || this.mover.within(to, NEXT)
        if (off.aslant) {
          // up, over the edge and down behind it: the recorded leg swings ahead, and here the foot goes to the side or back
          const down = climbs < -0.02, wide = smooth((Math.hypot(on.ankle[0] - off.goal.ankle[0], on.ankle[2] - off.goal.ankle[2]) / L - 0.7) / 0.4)
          // a stride of somebody who walks on has a long way to go, and takes more of its time for it
          const goes = mix(0.6, 0.85, wide), part = settle(down ? u / goes : climbs > 0.02 ? (u - mix(0.2, 0.15, wide)) / mix(0.65, 0.83, wide) : u)
          if (down) off.sinks ??= this.sinksFrom(off, on, to, goes)
          const sinks = off.sinks ?? 0, high = smooth(down ? (u - sinks) / (1 - sinks) : u / mix(0.45, 0.36, wide))
          mine.ankle = off.goal.ankle.map((v, k) => mix(v, on.ankle[k], part)) as Vec3
          mine.pitch = mix(off.goal.pitch, on.pitch, climbs > 0.02 ? part : smooth(u / 0.7))
          mine.yaw = off.goal.yaw + wrap(to.yaw - off.goal.yaw) * part
          mine.ankle[1] += mix(off.low, to.y, high) + 0.035 * Math.sin(Math.PI * u) ** 2 - lowest(this.shape, mine)
        } else if (off.edged) this.clearEdges(mine, off, to, over, Math.max(from, to.y), u, dt)
        // a foot that leaves flat, as out of standing, sets off softly: the recorded ones were rolling over their toes already
        if (rises && !off.aslant) {
          const calm = smooth(1 + off.goal.pitch / (10 * deg)) * (1 - smooth(u / 0.25))
          mine.ankle = mine.ankle.map((v, k) => mix(v, off.goal.ankle[k], calm)) as Vec3
          mine.pitch = mix(mine.pitch, off.goal.pitch, calm)
        }
        const its = e.feet[side]
        if (alone > 0) Object.assign(mine, { ankle: mine.ankle.map((v, k) => mix(v, its.ankle[k], alone)), pitch: mix(mine.pitch, its.pitch, alone), yaw: mine.yaw + wrap(its.yaw - mine.yaw) * alone, toes: mix(mine.toes ?? 0, its.toes ?? 0, alone) })
        // the sole stays clear of the floor, but a tip over the edge of the next tread does not send the foot up there
        const top = Math.max(off.aslant ? off.low : from, to.y)
        const s = goalSole(this.shape, mine), clear = 0.012 * smooth(u * (to.kind === 'run' || q > 0.5 ? 10 : 5)) * smooth((1 - u) * 5)
        // the solved toe lies a millimetre off the one asked for: a step is left behind only 2 mm past its edge
        const under = (x: Vec3) => Math.max(this.mover.ground(x[0], x[2]), this.mover.ground(x[0] - sin * 0.002, x[2] - cos * 0.002))
        const need = Math.max(...[s.heel, s.ball, s.toe].map((x) => Math.min(under(x), top) + clear - x[1]))
        // it lands from no height at all: 4 mm that were left at the last tick straightened the knee for one
        const soft = 0.015 * mix(smooth((1 - u) * 14), 1, q) + 1e-6
        // over the edge of a step the lift goes in a few ticks: gone in one the ankle twitched
        off.lifted = Math.max(need > soft ? need : need > -soft ? (need + soft) ** 2 / (4 * soft) : 0, off.edged ? Math.min((off.lifted ?? 0) - 0.3 * dt, left * 0.1) : 0)
        mine.ankle[1] += off.lifted * (1 - alone)
        const far = Math.hypot(mine.ankle[0] - h[0], mine.ankle[1] - h[1], mine.ankle[2] - h[2])
        // a foot in the air that is told to land further off does not pull the hips down in one tick
        drop = Math.max(drop, Math.min(lower(mine.ankle, h, stretch(far, L)) * smooth((u - 0.5) / 0.3), this.sag + SINK * dt))
        // nor does a tread below come as a surprise to somebody who turns round there: they go down for it on the way
        if (off.aslant) drop = Math.max(drop, Math.min(lower(on.ankle, h, stretch(Math.hypot(...on.ankle.map((v, k) => v - h[k])), L)) * smooth((u - 0.2) / 0.7), this.sag + SINK * dt))
        // a long step up to a flight is known beforehand too, and the hips do not wait for the foot to stand
        else if (off.edged && !rises && !caught) drop = Math.max(drop, Math.min(lower(on.ankle, there, stretch(Math.hypot(...on.ankle.map((v, k) => v - there[k])), L)) * smooth((u - 0.4) / 0.55), this.sag + SINK * dt))
        // nothing pulls down a body that flies: its foot stays where the leg reaches, or the knee snapped straight for one that lands far ahead
        if (caught && far > 0) {
          // The short contact at high speed leaves on a bent knee. Ease into its shorter
          // reach during recovery, before the toes roll back under the heel.
          const reach = r instanceof Fukuchi ? mix(stretch(far, L), stretch(far, L, [0.96, 0.016]), smooth(u / 0.2) * (1 - smooth((u - 0.2) / 0.2))) : stretch(far, L)
          mine.ankle = mine.ankle.map((v, k) => h[k] + ((v - h[k]) * Math.min(far, reach)) / far) as Vec3
        }
        goals[side] = mine
      }
    }
    for (const side of SIDES) place(side)
    /** Somebody who turns round on a flight leaves on a leg that may be all but straight, and bends it as it goes: seen from where the hips really are. */
    const tether = (side: Side) => {
      const off = this.state[side].takeoff, to = feet[side].next
      if (!off?.aslant || !to) return
      const h = hipOf(side), { ankle } = goals[side], u = clamp((this.time - off.time) / Math.max(0.08, to.strike - off.time), 0, 1)
      // nor does it stay behind further than the hip lets it: the body draws it along, once it is over the edge
      const s = Math.sin(e.heading), c = Math.cos(e.heading), behind = (p: Vec3) => (h[0] - p[0]) * s + (h[2] - p[2]) * c, trails = behind(ankle), least = Math.max(TRAILS * L, behind(planted(this.shape, to.x, to.y, to.z, to.yaw, 0).ankle))
      off.trails ??= Math.max(least, trails)
      const by = Math.max(0, trails - mix(off.trails, least, smooth(u / 0.4))) * (to.y - feet[side].current.y > 0.02 ? smooth(u / 0.45 - 0.3) : 1), at = [ankle[0] + s * by, ankle[1], ankle[2] + c * by]
      const long = Math.hypot(...at.map((v, k) => v - h[k])), most = mix(Math.min(long, off.far, 0.9998 * L), stretch(long, L), smooth(u / 0.4))
      goals[side] = { ...goals[side], ankle: at.map((v, k) => h[k] + ((v - h[k]) * Math.min(1, most / long))) as Vec3 }
    }
    /** a foot that lets go before its time is on its way in the same tick, or it would hang there for one: where to, or as it was going until that is known */
    const release = (side: Side) => {
      const { goal, goes } = this.state[side]
      this.early[side] = feet[side].current
      contact[side] = false
      if (feet[side].next) place(side), tether(side)
      else if (goes) goals[side] = { ...goals[side], ankle: goal.ankle.map((v, k) => v + goes.ankle[k]) as Vec3, pitch: goal.pitch + goes.pitch }
    }
    // whoever turns round on a flight has their feet on two treads and goes down further than anybody who walks
    this.depth = clamp(this.depth + (SIDES.some((s) => !contact[s] && this.state[s].takeoff?.aslant) ? dt : -dt) * 0.3, 0.12, 0.2)
    // hips that went down for a foot go on for a moment once it is there, and come up again: turned round in one tick they jolted by 16 mm on the way to stairs
    const kept = this.sag, eases = mix(EASES.comes, EASES.climbs, climb), goes = this.sinks - eases * (eases * this.sag + 2 * this.sinks) * dt
    this.sag = clamp(Math.max(drop * 1.05, this.sag + goes * dt), 0, this.depth * L)
    if (caught) this.sag = 0
    this.sinks = caught ? 0 : (this.sag - kept) / dt
    position[1] -= this.sag
    for (const side of SIDES) if (!contact[side]) tether(side)

    // --- arms
    const arm = (side: Side): ArmGoal => {
      const own = at[side]!.arm!, when = side === 'l' ? p : p + 0.5
      // As the elbow opens through the walking steps, give the knuckles room to pass the trouser seam.
      const { hip, waist, biacromial } = this.rig.measures.breadth
      const wider = Math.max(0, Math.max(hip, waist) - 0.8 * biacromial) / (1.5 * L)
      const room = r instanceof Fukuchi ? (7 * deg * (1 - bent) + wider) * g : 0
      return {
        ...own,
        flex: onto2('armFlex', own.flex ?? 0, when, side), abd: onto2('armAbd', own.abd ?? 0, when, side) + room,
        rot: onto2('armRot', own.rot ?? 0, when, side) - room, elbow: onto2('elbow', own.elbow ?? 0, when, side),
        wrist: mix(own.wrist ?? 0, 5 * deg, g) + this.palm[side].wrist, deviation: (own.deviation ?? 0) * (1 - g) + this.palm[side].deviation,
      }
    }
    const onto2 = (name: string, engine: number, when: number, side: Side) => mix(engine, both(name, when, side), g)
    const arms = { l: arm('l'), r: arm('r') }
    const free = () => ({ l: this.clear.free(arms.l, 'l'), r: this.clear.free(arms.r, 'r') })

    const once = () => solve(this.rig, { pelvis: { position, ...pelvis }, spine, feet: goals, hands: free(), gaze, balance: { over: [com[0], com[1]] } }, this.angles)
    const run = () => {
      let out = once()
      // running, it is the centre of mass that flies, not the pelvis
      for (let pass = 0; caught && pass < 3; pass++) {
        const off = mix(this.mass.y, e.com[1], alone) - centreOfMass(this.rig, out.world)[1]
        if (Math.abs(off) < 2e-4) break
        position[1] += off
        out = once()
      }
      return out
    }
    const late = caught ? 0.14 : 0.3 // a run is on each foot for a third of the stride, a walk for two
    const highest = -(climb > 0 ? 75 : 60 + 2 * q) * deg // people leave the floor of a run on their toes, 37 to 75 degrees
    let solved = run()
    /** the pitch last tried for a foot that was missed, and by how much it was */
    const tried: Partial<Record<Side, { pitch: number; miss: number }>> = {}
    // a planted foot stays where it is: a leg that did not get there lifts its heel late in the stance, or brings the pelvis down
    for (let pass = 0; pass < (climb > 0 ? 14 : 6); pass++) {
      let again = false
      for (const side of SIDES) {
        if (!contact[side]) continue
        const c = feet[side].current, got = solved.world.position[bone(`foot_${side}`)], a = goals[side].ankle
        const miss = Math.hypot(got[0] - a[0], got[1] - a[1], got[2] - a[2]), lift = Math.abs(goals[side].pitch) < 60 * deg ? heelLift(solved.world, side, goals[side]) : 0
        const { pitch } = goals[side], was = tried[side]
        tried[side] = { pitch, miss }
        if ((climb === 0 || this.way === 'up') && e.phase[side] > late && goals[side].pitch > highest) {
          // a leg this close to straight shakes at the knee over a millimetre: the heel rises until it is as long as it lets itself be
          const h = solved.world.position[bone(`thigh_${side}`)], over = (x: number) => {
            const f = planted(this.shape, c.x, c.y, c.z, c.yaw, x).ankle, far = Math.hypot(f[0] - h[0], f[1] - h[1], f[2] - h[2])
            // it comes in with the phase, or the knee would bend by degrees as its turn begins
            return far - mix(stretch(far, L), Math.min(far, 0.9998 * L), Math.max(this.straight.x, 1 - smooth((e.phase[side] - late) / (caught ? 0.18 : 0.12))))
          }
          if (over(goals[side].pitch) > 1.2e-4) {
            let lo = Math.max(-75 * deg, goals[side].pitch - 0.3), hi = goals[side].pitch
            for (let i = 0; i < 14; i++) over((lo + hi) / 2) > 1e-4 ? (hi = (lo + hi) / 2) : (lo = (lo + hi) / 2)
            goals[side] = planted(this.shape, c.x, c.y, c.z, c.yaw, lo)
            again = true
            continue
          }
          // the weight of a leg that has just left moves the hips by millimetres: a heel that rose for more than there is goes back
          const flat = asked[side]
          if (flat !== undefined && pass < 3 && this.straight.x > 0.02 && over(goals[side].pitch) < 1e-5 && over(goals[side].pitch + 0.1 * deg) < 1e-5) {
            let lo = goals[side].pitch, hi = Math.max(lo, flat)
            for (let i = 0; i < 14; i++) over((lo + hi) / 2) > 1e-5 ? (hi = (lo + hi) / 2) : (lo = (lo + hi) / 2)
            // on stairs it goes with the last of the standing, not in the one tick in which that ends
            if (climb > 0) lo = mix(goals[side].pitch, lo, smooth((this.straight.x - 0.02) / 0.1) * (1 - smooth(climb / 0.4)))
            if (lo - goals[side].pitch > 0.1 * deg) {
              goals[side] = planted(this.shape, c.x, c.y, c.z, c.yaw, lo)
              again = true
              continue
            }
          }
        }
        if (miss < 0.001 && lift > 0.3 * deg) {
          goals[side] = planted(this.shape, c.x, c.y, c.z, c.yaw, goals[side].pitch - lift * 1.1)
          again = true
          continue
        }
        // the ankle gives no more turn: a foot that would twist on its toes in the last ticks lets go of the floor
        if (c.lift - this.time < 0.055 && solved.angles[side]!.leg!.inversion! > (LIMITS.leg.inversion[1] - 0.1) * deg) {
          release(side)
          again = true
          continue
        }
        if (miss < (was && was.miss >= 0.001 ? 1e-4 : 0.001)) continue
        again = true
        // a foot missed to the side wants the body over it, not a higher heel
        if (climb > 0 && Math.abs((got[0] - a[0]) * Math.cos(e.heading) - (got[2] - a[2]) * Math.sin(e.heading)) > 0.7 * miss) this.carry(a, got, com, position, false)
        else if (e.phase[side] > late && goals[side].pitch > highest) {
          // as far as the hip lets it and no further: a heel that rises too far one tick and too little the next shakes the knee
          const rises = was && was.miss - miss > 1e-4 && was.pitch > pitch ? (miss * (was.pitch - pitch)) / (was.miss - miss) : miss * 4
          goals[side] = planted(this.shape, c.x, c.y, c.z, c.yaw, Math.max(highest, pitch - Math.min(6 * deg, rises)))
        }
        else if (e.phase[side] > late) {
          // about to leave, or with the other foot down already, it leaves the floor a few ticks early: nobody lets it hold the body back
          if (c.lift - this.time < (contact.l && contact.r ? 0.09 : caught ? 0.02 : 0.055)) {
            release(side)
            continue
          }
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
    this.clear.watch(solved, dt, e.speed)
    for (const side of SIDES) this.palm[side] = this.wristFor(solved.world, side, w.hand(side === 'l' ? p : p + 0.5) * g * (1 - bent) * swing, arms[side].pronation ?? 0)
    if (q === 0 && g >= 1) for (const side of SIDES) if (contact[side] && !this.frame.contact[side]) {
      const knee = solved.angles[side]!.leg!.knee!, like = w.foot('swingKnee', 1, side)
      this.rise.to = clamp(this.rise.to + (knee * Math.abs(knee) - like * Math.abs(like)) / 16, 0, 0.012)
    }
    this.angles = solved.angles
    for (const side of SIDES) {
      const st = this.state[side], was = st.goal
      st.goes = { ankle: goals[side].ankle.map((v, k) => v - was.ankle[k]) as Vec3, pitch: goals[side].pitch - was.pitch }
      st.goal = goals[side]
    }
    const c = centreOfMass(this.rig, solved.world), po = solved.world.position[bone('pelvis')]
    if (!caught) this.above = {}
    else for (const side of SIDES) if (contact[side] !== this.frame.contact[side]) this.above[contact[side] ? 'lands' : 'leaves'] = c[1] - po[1]
    this.offset = [po[0] - c[0], po[2] - c[2]]
    this.frame = { ...e, ...solved, contact, feet: goals, com: c }
    if (whole) this.mover.adopt(this.frame, dt)
  }
}
