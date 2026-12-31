/**
 * The one engine of movement.
 *
 *   command  what the person wants: walk or run at a speed towards a heading, stop, crouch, take stairs
 *   steps    where and when each foot touches the floor, committed only as its swing starts
 *   mass     the centre of mass obeys gravity: an inverted pendulum pushed from inside the soles while walking,
 *            thrown and caught while running
 *   pose     the whole-body solver turns feet, pelvis and centre of mass into joint angles
 *
 * Everything a command changes reaches the body through these four, so one action becomes another without a
 * jump. Nothing is played back: the leg curves of the studies only say how a leg is shaped along a step.
 */
import type { Angles } from '../body/joints.ts'
import { localRotations } from '../body/joints.ts'
import type { World } from '../body/pose.ts'
import { rotate } from '../body/quat.ts'
import { bone } from '../body/skeleton.ts'
import { clamp, mix, type Person } from '../person/person.ts'
import { add, sub, type Vec3 } from '../person/vec.ts'
import { restAngles } from './arms.ts'
import type { Ask, FreeFoot, Told } from './ask.ts'
import { legAt, runCycle, stairCycle, walkCycle, type Cycle, type Leg3 } from './curves.ts'
import { footShape, goalSole, planted, sole, type FootShape } from './feet.ts'
import { centreOfMass, solve, type ArmGoal, type FootGoal, type Rig, type Solved } from './solver.ts'
import { along, back, ground, treadFor, type Flight } from './terrain.ts'
import { breathing, FREE_STEP, smallStep } from './stand.ts'
import { WALKING_BANDS } from './studies.ts'
import { STANDS, traits, type Traits } from './traits.ts'

const deg = Math.PI / 180
const TAU = Math.PI * 2
const G = 9.81

/** how fast the point the floor pushes from can go from one foot to the other, metres a second */
const LOADING = 2
/** how fast a swinging foot is lifted over an edge, let down past it or goes on after waiting for it, metres a second */
const CLEARING = 2
/** furthest a planted foot may point away from the hips */
const HIP_TO_FOOT = (37 * Math.PI) / 180
/** How much wider than the bare body shirt and trousers are on each side, less the centimetre and a half a loose shirt gives under an arm, metres, and how far down from the
 *  shoulder belly and hips push them out most, in lengths of the upper arm: measured on nine dressed bodies of the page (tools/base-movimento/lap.ts) */
const DRESSED = 0.02, WIDEST = { waist: 1.2, hip: 1.3 }
/** how much of the way from the shoulder to the side of the thigh a hand at rest takes up with its bent fingers, metres, and how far down the thigh it hangs */
const CURLED = 0.1, HANGS = 0.35
/** how far the middle of the hips is from under the middle of the shoulders, towards the left one, and each thigh, where a hand hangs, from under its shoulder, outwards; metres */
function hipsUnder(position: World['position']): { hips: number; l: number; r: number } {
  const at = (n: string) => position[bone(n)], sl = at('upperarm_l'), sr = at('upperarm_r'), x = sl[0] - sr[0], z = sl[2] - sr[2], long = Math.hypot(x, z), over = (p: Vec3) => (p[0] * x + p[2] * z) / long
  const [hl, hr, tl, tr] = [at('thigh_l'), at('thigh_r'), at('calf_l'), at('calf_r')].map(over)
  return { hips: (hl + hr - over(sl) - over(sr)) / 2, l: mix(hl, tl, HANGS) - over(sl), r: over(sr) - mix(hr, tr, HANGS) }
}
/** what a resting hand changes more slowly than its arm */
const HAND_KEYS = new Set(['pronation', 'wrist', 'deviation', 'fist'])

/** this near to where they want to face somebody closes their feet, radians: nearer than the library asks for, or its order would never end */
const SQUARE = 2.5 * deg
/** how far the tip of a shoe stays from the next riser, metres: our choice */
const TIP = 0.02
/** and how far the middle of a sole stays from the edge of its tread */
const BEARS = 0.015

/** On a flight, and this near to one, somebody turns on the spot until they face to within this of where they want to go, metres and radians; across the treads they go no faster than this, metres a second: our choice.
 *  Who sets off does so with stairs as far away as `STARTS`: a bend would take them aside, and past the stairs. */
export const STARTS = 4
const BESIDE = 1.2, ROUND = 20 * deg, ACROSS = 0.5

/** Shape constants of the gait, fitted to the measured joint angles by tools/gait-tune.ts. */
export const SHAPE = {
  /** step length: this many leg lengths times Froude number to the 0.6 */
  step: 1.26,
  /** where along the foot, ahead of the ankle, the floor pushes at the start and end of a step, metres */
  pushStart: 0.03,
  pushEnd: 0.115,
  /** knee bend the pelvis arc is set by, degrees, its height and the phase of its lowest point */
  midKnee: 3,
  rise: 0.76,
  low: 0,
  /** strike angle of the foot and push-off angle, shares of the measured ones */
  strike: 1.24,
  push: 1,
  /** share of the forward pelvis lean taken from walking speed, degrees per m/s */
  lean: 0.5,
  lead: 0.015,
  carry: 0.05,
  forget: 2.6,
  swing: 0.85,
  /** running: pelvis height at touch-down against the measured knee, and where the floor pushes from */
  runLevel: 0.053,
  runFirst: -0.05,
  runLast: 0.06,
  runCarry: 0.8,
  /** stairs: when the body starts to rise or sink, in steps before the landing, and how the foot rolls */
  upStart: 0.12,
  downStart: 0.75,
  upRoll: 0.8,
  upKnee: 4.5,
  downKnee: 3,
  downLand: 0.8,
  upTread: 0.015,
  downTread: 0.035,
}

export type Side = 'l' | 'r'
export type Kind = 'walk' | 'run' | 'up' | 'down'
const other = (s: Side): Side => (s === 'l' ? 'r' : 'l')
const signOf = (s: Side) => (s === 'l' ? 1 : -1)
const smooth = (t: number) => {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

export type Command =
  | import('./real/gesture.ts').Request
  /** `far` is how much way is left until they stop, metres; without it they go on */
  | { action: 'walk' | 'run'; speed?: number; heading?: number; far?: number }
  | { action: 'stop' }
  | { action: 'turn'; heading: number }
  | { action: 'crouch'; depth?: number }
  | { action: 'stairs'; direction: 'up' | 'down'; riser?: number; count?: number }

/** One footstep: where the foot goes and when. */
export interface Step {
  side: Side
  /** where the ankle of the flat foot stands, the floor there, and the heading of the foot */
  x: number
  z: number
  y: number
  yaw: number
  /** the point between the feet and the way of travel this step was planned from */
  cx: number
  cz: number
  heading: number
  /** times of touching down and of leaving; -1e9 and Infinity for a foot that just stands */
  strike: number
  lift: number
  /** time from this strike to the next one, of the other foot */
  time: number
  kind: Kind
  speed: number
  riser: number
  /** how much of the gait shape the step takes: 0 a small shuffle, 1 a full step */
  gait: number
  /** brings the feet side by side and ends there */
  closing?: boolean
  /** a step of somebody who stays where they are (stand.ts) */
  small?: boolean
}

interface Spring { x: number; v: number }
const spring = (x = 0): Spring => ({ x, v: 0 })

/** Critically damped spring, solved exactly, so any step size is stable and speed never jumps. */
function follow(s: Spring, target: number, omega: number, dt: number): number {
  const e = s.x - target
  const k = s.v + omega * e
  const decay = Math.exp(-omega * dt)
  s.x = target + (e + k * dt) * decay
  s.v = (s.v - omega * k * dt) * decay
  return s.x
}

interface Takeoff { time: number; ankle: Vec3; velocity: Vec3; pitch: number; pitchRate: number; hip: Vec3; yaw: number; toes: number; goal: FootGoal; raised: number; back: number }

interface Foot {
  current: Step
  next?: Step
  takeoff?: Takeoff
  goal: FootGoal
  velocity: Vec3
  pitchRate: number
}

/** Vertical path of the pelvis through one contact of running: ends given, force zero where it touches and leaves. */
interface Arc { step: Step; t0: number; t1: number; y0: number; v0: number; a0: number; y1: number; v1: number; a1: number }

function arcAt(a: Arc, t: number): { y: number; v: number; a: number } {
  const T = a.t1 - a.t0
  const u = clamp(t - a.t0, 0, T)
  // acceleration = straight line between the ends plus u(T-u)(k0 + k1 u/T), with k0, k1 from end speed and height
  const lv = a.a0 * T + ((a.a1 - a.a0) * T) / 2
  const ly = (a.a0 * T * T) / 2 + ((a.a1 - a.a0) * T * T) / 6
  const dv = a.v1 - a.v0 - lv
  const dy = a.y1 - a.y0 - a.v0 * T - ly
  // integrals of the two bumps: speed T^3/6, T^3/12; height T^4/12, T^4/30
  const det = (T ** 3 / 6) * (T ** 4 / 30) - (T ** 3 / 12) * (T ** 4 / 12)
  const k0 = (dv * (T ** 4 / 30) - (T ** 3 / 12) * dy) / det
  const k1 = ((T ** 3 / 6) * dy - dv * (T ** 4 / 12)) / det
  const s = u / T
  return {
    a: a.a0 + (a.a1 - a.a0) * s + u * (T - u) * (k0 + k1 * s),
    v: a.v0 + a.a0 * u + ((a.a1 - a.a0) * u * s) / 2 + k0 * (T * u * u / 2 - u ** 3 / 3) + (k1 / T) * (T * u ** 3 / 3 - u ** 4 / 4),
    y: a.y0 + a.v0 * u + (a.a0 * u * u) / 2 + ((a.a1 - a.a0) * u * u * s) / 6 + k0 * (T * u ** 3 / 6 - u ** 4 / 12) + (k1 / T) * (T * u ** 4 / 12 - u ** 5 / 20),
  }
}


/** How far the centre of mass rises in a stride of level walking, metres, at a speed. */
export function comRise(speed: number): number {
  const rows = WALKING_BANDS.map((b) => [b.speed[0], b.comRise[0]])
  const i = speed > rows[1][0] ? 1 : 0
  return clamp(mix(rows[i][1], rows[i + 1][1], (speed - rows[i][0]) / (rows[i + 1][0] - rows[i][0])), 0.012, 0.055)
}

export interface Frame extends Solved {
  time: number
  feet: { l: FootGoal; r: FootGoal }
  /** true while the foot is on the floor */
  contact: { l: boolean; r: boolean }
  /** Stronger of the two palm contacts over the knees, from zero to one. */
  kneeSupport?: number
  /** share of its own stride each foot is at, 0 at contact */
  phase: { l: number; r: number }
  /** the step each foot is on or swinging to */
  step: { l: Step; r: Step }
  /** centre of mass of the pose, and the point of the floor the plan pushes from */
  com: Vec3
  cop: [number, number]
  speed: number
  heading: number
  /** height of the chest over the breath that was asked for, from -1 to about 1; 0 when nobody asked */
  breath: number
  state: 'stand' | 'walk' | 'run' | 'up' | 'down' | 'crouch'
}

/** How far one step of a run goes round, radians, the opening foot and the closing one: a push of a quarter of the weight to the side at 3 m/s. */
const RUN_ROUND = [12 * deg, 9 * deg]
/** the first foot leaves the floor so long after somebody standing sets off, seconds: the weight goes onto the other one first */
const LEADS = 0.32
/** a walk turns into a run from this share of `runSpeed` on, and nobody runs who wants to go slower */
const RUNS_FROM = 0.72
/** how much speed a runner loses with one step at most, metres a second */
const LOSES = 0.7
/** and when all they want is to go slower, for a leg of 87 cm: with the 0.7 the foot came down so far ahead that the body fell onto it, twice as deep as in recorded people.
 *  Found by trying: with it hips and knee stay where theirs did; they lost their speed in fewer steps */
const EASES_OFF = 0.25

/** What the plan of one tick says to whoever makes the body for it. */
export interface Moment {
  dt: number
  phases: Record<Side, { phase: number; stance: number }>
  contact: Record<Side, boolean>
  state: Frame['state']
  speed: number
  heading: number
  /** the chest, -1 to 1 */
  breath: number
  /** where the eyes go */
  look: number
  running: boolean
  /** how much somebody is on the way at all, and how much of a full walk it is */
  moving: number
  walkness: number
  crouch: number
  /** 1 going up, -1 going down */
  stairs: number
  lead?: { chest: number; hips: number }
  /** the hip of a leg that rests hangs by this much, radians */
  hang?: number
  oscTurn: number
  list: number
  lean: number
  tilt: number
}

/** the measured swing gives way to the footprints in this share of its time at either end, one part in ENDS */
const ENDS = 14
/** the heel of a foot left behind rises this far; nearer to its point a foot no longer keeps its heading */
const HIGHEST = -62 * deg

export class Mover {
  time = 0
  readonly traits: Traits
  readonly flights: Flight[] = []
  /** height of the floor before any flight, for somebody who starts on another level, metres */
  base = 0
  private readonly foot: FootShape
  private readonly feet: Record<Side, Foot>
  /** the latest committed step, struck or not */
  private last: Step
  private goal = { speed: 0, heading: 0, run: false, crouch: 0 }
  private after?: { speed: number; run: boolean }
  private com: [number, number]
  private velocity: [number, number] = [0, 0]
  private cop: [number, number]
  private offset: [number, number] = [0, 0]
  private height: Spring
  private heightGeom: number
  private arc?: Arc
  private flight?: { t0: number; y0: number; v0: number }
  private carried = { e: 0, v: 0 }
  private pelvisY: number
  private dt = 0
  private pelvisVy = 0
  private pelvisAy = 0
  private look = spring()
  private crouch = spring()
  private move = spring()
  private lean = spring()
  private springs = new Map<string, Spring>()
  private angles?: Angles
  private acceleration: [number, number] = [0, 0]
  private readonly rig: Rig
  private readonly person: Person
  private frame!: Frame
  private standing = true
  private ask: Ask = {}
  private answer: Told = { arrived: true, missed: { l: 0, r: 0 }, landed: [], refused: [] }
  /** share of the weight on the left foot, and the foot that is about to be moved */
  private left = spring(0.5)
  private freeing?: Side

  constructor(rig: Rig, person: Person) {
    this.rig = rig
    this.person = person
    this.traits = traits(person, rig.measures)
    this.foot = footShape(rig.measures)
    const hw = this.traits.halfWidth
    const stand = (side: Side): Step => ({
      side, x: signOf(side) * Math.max(hw, this.standWidth()), z: 0, y: 0, yaw: signOf(side) * this.traits.toeOut,
      cx: 0, cz: 0, heading: 0, strike: -1e9, lift: Infinity, time: 0.55, kind: 'walk', speed: 0, riser: 0, gait: 0,
    })
    const make = (side: Side): Foot => {
      const current = stand(side)
      return { current, goal: planted(this.foot, current.x, 0, current.z, current.yaw, 0), velocity: [0, 0, 0], pitchRate: 0 }
    }
    this.feet = { l: make('l'), r: make('r') }
    this.last = this.feet.r.current
    this.com = [0, this.foot.ball * STANDS.over]
    this.cop = [...this.com]
    this.pelvisY = this.standHeight()
    this.heightGeom = this.pelvisY
    this.height = spring(this.pelvisY)
    this.offset = [0, rig.rest[bone('pelvis')][2]]
    for (let i = 0; i < 4; i++) this.tick(0)
  }

  /** Feet apart while standing: hip width, so thighs do not overlap. */
  private standWidth() {
    return Math.max(this.traits.halfWidth * 1.5, this.rig.measures.joints.hip[0])
  }

  private standHeight() {
    const d = this.legLength(this.traits.standKnee * deg)
    const hip = this.rig.measures.joints.hip
    const flat = Math.hypot(this.standWidth() - hip[0], 0.02)
    return this.foot.ankle + Math.sqrt(d * d - flat * flat) + (this.rig.rest[bone('pelvis')][1] - hip[1])
  }

  /** The most a planted leg is asked to stretch: a standing one keeps its knee from locking. */
  private longest(): number {
    return this.legLength(mix(this.traits.standKnee, 3, this.move.x) * deg)
  }

  /** Distance from hip to ankle of a leg bent by `bend` radians. */
  private legLength(bend: number): number {
    const j = this.rig.measures.joints
    const thigh = Math.hypot(j.knee[0] - j.hip[0], j.knee[1] - j.hip[1], j.knee[2] - j.hip[2])
    const shin = Math.hypot(j.ankle[0] - j.knee[0], j.ankle[1] - j.knee[1], j.ankle[2] - j.knee[2])
    return Math.sqrt(thigh * thigh + shin * shin + 2 * thigh * shin * Math.cos(bend))
  }

  /** Walking becomes running near a Froude number of 0.5 (Alexander 1989), for this leg length. */
  get runSpeed() {
    return Math.sqrt(0.5 * G * this.traits.leg)
  }

  command(c: Command) {
    const t = this.traits
    if (c.action !== 'crouch') this.goal.crouch = 0
    if (c.action !== 'stairs') this.after = undefined
    switch (c.action) {
      case 'walk':
      case 'run': {
        this.goal.run = c.action === 'run'
        const usual = c.action === 'run' ? 2.9 * Math.sqrt(t.leg / 0.87) * t.agility : t.comfortable
        this.goal.speed = c.speed ?? usual
        if (c.heading !== undefined) this.goal.heading = c.heading
        break
      }
      case 'turn':
        this.goal.heading = c.heading
        break
      case 'stop':
        // on stairs they went along them, whatever way they were sent, and do not turn to that way as they stop
        if (this.goal.speed > 0 && this.within(this.last, 0) && this.pendingFlight(this.last)?.on) this.goal.heading = this.heading
        this.goal.speed = 0
        this.goal.run = false
        break
      case 'crouch':
        this.goal.speed = 0
        this.goal.run = false
        this.goal.crouch = c.depth ?? 0.75
        break
      case 'stairs': {
        const riser = clamp(c.riser ?? 0.17, 0.05, 0.22) * (c.direction === 'up' ? 1 : -1)
        const count = c.count ?? 6
        const moving = this.goal.speed > 0
        this.after = { speed: moving ? Math.min(this.goal.speed, t.comfortable) : 0, run: false }
        this.goal.run = false
        this.goal.speed = Math.min(moving ? this.goal.speed : t.comfortable, t.comfortable)
        this.goal.heading = this.heading
        // the first riser is far enough for the steps before it to fit
        const from = this.last, distance = moving ? Math.max(2.6, this.approach(from)) : 1.5
        this.flights.push({
          x: from.cx + Math.sin(from.heading) * distance,
          z: from.cz + Math.cos(from.heading) * distance,
          heading: from.heading,
          riser,
          tread: count > 1 ? treadFor(riser) : 40,
          count,
        })
        break
      }
    }
  }

  /** Advances the movement and returns the pose at the new time. An empty `ask` changes nothing. */
  advance(dt: number, ask: Ask = {}): Frame {
    this.hear(ask)
    const steps = Math.max(1, Math.ceil(dt / (1 / 60) - 1e-6))
    for (let i = 0; i < steps; i++) this.tick(dt / steps)
    return this.frame
  }

  /** What is asked for from now on. */
  hear(ask: Ask) {
    this.ask = ask
    this.answer = { arrived: false, missed: { l: 0, r: 0 }, landed: [], refused: [] }
    if (ask.face !== undefined) this.goal.heading = ask.face
  }

  get current(): Frame {
    return this.frame
  }

  /** What became of the last `ask`. */
  get told(): Told {
    return this.answer
  }

  private refuse(what: keyof Ask, why: string) {
    if (!this.answer.refused.some((r) => r.what === what)) this.answer.refused.push({ what, why })
  }

  private get heading() {
    return this.last.heading
  }

  // --- planning ----------------------------------------------------------------------------------------------

  /** The step that would follow `from`, under the present command. */
  private plan(from: Step, earliest: number): Step {
    const t = this.traits
    const side = other(from.side)
    // the foot on the side of the turn opens into it; the other follows without crossing in front
    const pending = this.pendingFlight(from)
    const wanted = wrap((pending?.on && this.goal.speed > 0 ? pending.f.heading : this.goal.heading) - from.heading)
    const spot = this.ask.face !== undefined && this.goal.speed <= 0 && from.speed < 0.1
    const { wide = 1, pace = 1 } = this.ask.turn ?? {}
    // the foot that opens lands within what the hip has left, 24 degrees of pelvis and 37 of leg
    const [open, close] = spot ? [Math.min(60 * deg * wide, 59 * deg - t.toeOut), 35 * deg * wide] : from.kind === 'run' ? RUN_ROUND : [40 * deg, 9 * deg]
    const turn = clamp(wanted, side === 'r' ? -open : -close, side === 'l' ? open : close)
    const heading = from.heading + turn
    const { speed: speedGoal, run: told } = this.wish(from, heading)
    // somebody told to run slower than a walk turns into a run walks at that speed
    const wantsRun = told && speedGoal > this.runSpeed * RUNS_FROM
    // speed changes by what a person gains or loses in one step
    const running = from.kind === 'run'
    let speed = from.speed + clamp(speedGoal - from.speed, running ? -(speedGoal > 0 && !pending ? EASES_OFF * Math.sqrt(t.leg / 0.87) : LOSES) : -0.45, running ? 0.55 : 0.4)
    // a run slows down over running steps until a walk can take over
    // and whoever wants to run stays in it, slow as they may be: they do not walk every other step
    const run = running ? wantsRun || from.speed > this.runSpeed * 0.9 : wantsRun && from.speed > this.runSpeed * RUNS_FROM
    if (!run && !wantsRun) speed = Math.min(speed, this.runSpeed * 0.98)
    if (run) speed = Math.max(speed, this.runSpeed * (wantsRun ? 1 : 0.8))
    const stop = speedGoal <= 0 && from.speed <= 0.75 && Math.abs(wrap(this.goal.heading - heading)) < SQUARE
    if (stop || speed < 0.02) speed = 0
    if (speedGoal > 0) speed = Math.max(speed, Math.min(speedGoal, 0.45))

    const older = 1 - t.agility
    let time: number, length: number
    if (run) {
      // step time and time on the floor of running at 2.5 and 3.5 m/s (Fukuchi 2017), scaled to the leg
      const scale = Math.sqrt(t.leg / 0.9)
      time = clamp(0.3675 - 0.0185 * (speed - 2.5), 0.32, 0.39) * scale
      length = speed * time
    } else {
      // step length follows leg length and Froude number, so short and tall people get different rhythms
      const froude = Math.max(speed, 0.45) / Math.sqrt(G * t.leg)
      length = SHAPE.step * t.leg * froude ** 0.6 * t.stepScale
      time = speed > 0 ? clamp(length / Math.max(speed, 0.45), 0.34, 0.85) : spot ? 0.44 * (1 + 0.2 * older) * pace : 0.55 * (1 + 0.4 * older)
      if (speed <= 0) length = 0
    }
    const width = stop ? this.standWidth() : run ? t.halfWidth * 0.55 : speed > 0 ? t.halfWidth * mix(1.35, 1, smooth(speed / 0.9)) : this.standWidth()
    const step: Step = {
      side, x: 0, z: 0, y: 0, yaw: heading + signOf(side) * t.toeOut, cx: 0, cz: 0, heading, strike: 0, lift: Infinity, time,
      kind: run ? 'run' : 'walk', speed, riser: 0, gait: clamp(length / (0.55 * t.leg), 0, 1), closing: stop, small: spot,
    }
    // the middle between the feet moves on along the way of travel; a closing step draws level with the other foot
    const cx = stop ? from.x - Math.cos(from.heading) * signOf(from.side) * this.lateral(from) : from.cx + Math.sin(heading) * length
    const cz = stop ? from.z + Math.sin(from.heading) * signOf(from.side) * this.lateral(from) : from.cz + Math.cos(heading) * length
    this.place(step, cx, cz, width)
    // whoever comes at an angle is turned to it by the steps before
    const faces = pending && Math.cos(pending.f.heading - heading) > 0.99
    if (faces && length > 0) this.onStairs(step, from, pending, length, width)
    else this.whole(step, from, length <= 0)
    step.y = this.under(step)
    const rise = step.y - from.y
    // feet come to rest side by side on one tread, or on two where that has been tried in vain
    if (rise && !(from.riser && !from.speed)) step.closing = false
    if (Math.abs(rise) > 0.02) {
      step.kind = rise > 0 ? 'up' : 'down'
      step.riser = Math.abs(rise)
      step.gait = 1
      // cadence on stairs: 76 steps a minute up and 93 down at 18 cm (Lencioni 2019)
      step.time = (rise > 0 ? 0.74 : 0.63) * Math.sqrt(t.leg / 0.9) / Math.sqrt(t.agility)
      // a tread higher or lower taken in a turn on the spot is no way made: they would walk on by it, off the side of the stairs
      step.speed = length > 0 ? Math.hypot(step.x - from.x, step.z - from.z) / step.time : 0
      // the first step out of standing is a short one, and not for a foot that has a riser to climb
      if (!from.gait && !from.speed) earliest = Math.max(earliest, this.began + LEADS + 0.6 * step.time)
    }
    step.strike = Math.max(from.strike + from.time, earliest)
    return step
  }

  private lateral(s: Step) {
    return Math.abs((s.x - s.cx) * Math.cos(s.heading) - (s.z - s.cz) * Math.sin(s.heading))
  }

  private place(step: Step, cx: number, cz: number, width: number) {
    step.cx = cx
    step.cz = cz
    step.x = cx + Math.cos(step.heading) * signOf(step.side) * width
    step.z = cz - Math.sin(step.heading) * signOf(step.side) * width
  }

  /** The floor that bears a foot: the one under the middle of its sole, for the heel of a long shoe stands out over the edge of a short tread. */
  private under(step: Step) {
    const ahead = this.foot.ball / 2
    return this.ground(step.x + Math.sin(step.heading) * ahead, step.z + Math.cos(step.heading) * ahead)
  }

  /** told to run, or to go faster than anybody walks */
  private get eager() {
    return this.goal.speed > 0 && (this.goal.run || this.goal.speed > this.runSpeed * 1.02)
  }

  /** What somebody wants after this step: stairs are walked, whatever was asked for. */
  private wish(from: Step, heading = from.heading): { speed: number; run: boolean } {
    const { speed } = this.goal, pending = this.pendingFlight(from)
    // on a flight and beside it nobody walks round in a bend: they turn on the spot first
    if (speed > 0 && Math.abs(wrap((pending?.on ? pending.f.heading : this.goal.heading) - heading)) > ROUND && this.within(from, from.speed < 0.1 ? STARTS : BESIDE)) return { speed: 0, run: false }
    if (!pending && this.within(from, 0)) return { speed: Math.min(speed, ACROSS), run: false }
    if (!pending && this.meets(from, heading)) return { speed: Math.min(speed, this.traits.comfortable), run: false }
    return pending?.on ? { speed: Math.min(speed, this.traits.comfortable), run: false } : { speed, run: this.eager }
  }

  /** How far before a riser somebody has to begin to slow down, metres: a runner loses a little with each step, and walks the last ones. */
  private approach({ speed, kind }: Step): number {
    const { comfortable, leg } = this.traits
    // nobody begins to run without the room to slow down again
    const from = kind === 'run' ? speed : Math.max(speed, this.runSpeed)
    if (kind !== 'run' && !this.eager) return 1.3
    // one more step at this speed would leave too little
    const time = 0.39 * Math.sqrt(leg / 0.9)
    let far = 1.3 + from * time
    for (let v = from; v > comfortable; ) far += (v = Math.max(comfortable, v - LOSES)) * time
    return far
  }

  /** The flight the person is approaching or on, if any, as it lies before them: whoever comes back over one that goes up goes down. */
  private pendingFlight(from: Step): { f: Flight; on: boolean } | undefined {
    let next: { f: Flight; on: boolean } | undefined, most = -Infinity
    for (const flight of this.flights) for (const f of [flight, back(flight)]) {
      // it is one for them only if they go its way, and want to
      if (Math.cos(f.heading - from.heading) < 0.7 || Math.cos(f.heading - this.goal.heading) < 0.7) continue
      const s = along(f, from.cx, from.cz)
      const end = f.tread * (f.count - 1) + 0.12
      const far = this.approach(from)
      if (s < end && s > -Math.max(4, far) && s > most) (most = s), (next = { f, on: along(f, from.x, from.z) > -far })
    }
    return next
  }

  /** Whether the way somebody goes takes them over the first riser of a flight or the last, at whatever angle, before they could slow down. */
  private meets(from: Step, heading: number) {
    const far = this.approach(from)
    return this.flights.some((flight) => [flight, back(flight)].some((f) => {
      const s = along(f, from.x, from.z)
      return s < 0 && -s < far * Math.cos(heading - f.heading)
    }))
  }

  /** Whether a foot stands between the first riser of a flight and its last, or no further than `far` from there, metres. */
  within(step: { x: number; z: number }, far: number) {
    return this.flights.some((f) => { const s = along(f, step.x, step.z); return s > -far && s < f.tread * (f.count - 1) + far })
  }

  /** Whether a step that begins, ends or changes its height on a flight goes any other way than along it, as those of somebody do who turns round there. */
  aslant(from: Step, to: Step) {
    // up or down past the other foot, and not a tread for this one
    if ((to.kind === 'up' || to.kind === 'down') && Math.abs(to.y - from.y) < 0.02) return true
    // the last tread, taken only to stand beside the other foot
    if (to.kind === 'walk' && to.y - from.y > 0.02 && Math.hypot(to.x - from.x, to.z - from.z) < 0.5 * this.traits.leg) return true
    if (Math.abs(to.y - from.y) < 0.02 && !this.within(from, 0) && !this.within(to, 0)) return false
    const x = to.x - from.x, z = to.z - from.z, far = Math.hypot(x, z)
    if (far > 0.05 && Math.sin(to.heading) * x + Math.cos(to.heading) * z < 0.9 * far) return true
    return !this.flights.some((f) => [from, to].every((s) => Math.abs(Math.cos(s.heading - f.heading)) > 0.94))
  }

  /** The tread a foot stands on, told by the middle of its sole as in `under`: -1 before the first riser, `count - 1` past the last. */
  private treadOf(f: Flight, step: Step) {
    const s = along(f, step.x, step.z) + (this.foot.ball / 2) * Math.cos(step.heading - f.heading)
    return clamp(Math.floor(s / f.tread + 1e-6), -1, f.count - 1)
  }

  /** A foot that goes over a flight any other way than along it, as somebody's does who turns round there, stands on one tread, and never in the next riser:
   *  the one it was meant for, no more than one higher or lower than the other foot. Where the tread is too short for the shoe it stands out over the edge,
   *  but not with the middle of its sole. Whoever stays on the spot keeps the tread they stand on: the foot on the uphill side goes up to the riser, as far as
   *  the other one needs it. Room that is still missing beside that one is made up along the tread. */
  private whole(step: Step, from: Step, stays: boolean) {
    for (const f of this.flights) {
      const sin = Math.sin(f.heading), cos = Math.cos(f.heading), turned = step.heading - f.heading, across = Math.sin(turned), ahead = Math.cos(turned), top = f.count - 1
      // from here on uphill is ahead, whichever way the flight was made
      const up = f.riser > 0 ? 1 : -1, now = up * along(f, step.x, step.z), sideways = -signOf(step.side) * up * across, pair = 2 * this.foot.halfWidth + 0.01, stood = this.treadOf(f, from)
      // the feet of somebody who stays there, or walks along a tread, stand side by side or pass on one of them
      const beside = stays || (Math.abs(ahead) < 0.5 && stood >= 0 && stood < top)
      let by = 0
      /** how much room is missing beside the other foot */
      const lacks = () => pair - signOf(step.side) * ((step.x + sin * up * by - from.x) * Math.cos(step.heading) - (step.z + cos * up * by - from.z) * Math.sin(step.heading))
      const onto = (k: number) => {
        const ends = [k < 0 ? -Infinity : k * f.tread, k === top ? Infinity : (k + 1) * f.tread], [edge, riser] = up > 0 ? ends : [-ends[1], -ends[0]]
        /** where on that tread a foot may stand: from where the middle of its sole is still over it, or better with all of it, to the riser */
        const room = (side: Side, turned: number) => {
          const ahead = Math.cos(turned), yaw = turned + signOf(side) * this.traits.toeOut, c = up * Math.cos(yaw), aside = this.foot.halfWidth * Math.abs(Math.sin(yaw))
          return { out: edge + BEARS - (this.foot.ball / 2) * up * ahead, flat: edge - Math.min(-this.foot.heel * c, this.foot.toe * c) + aside, most: riser - TIP - Math.max(-this.foot.heel * c, this.foot.toe * c) - aside }
        }
        const { out, flat, most } = room(step.side, turned)
        let least = flat, far = most
        // the other foot is to find its place beside this one, now and once they have turned further
        if (beside) for (const way of [turned, turned + clamp(wrap(this.goal.heading - step.heading), -45 * deg, 45 * deg)]) {
          const its = room(other(step.side), way), apart = pair * Math.abs(Math.sin(way))
          if (Math.sin(way) * across <= 0) continue
          if (sideways > 0) least = Math.max(least, its.out + apart)
          else far = Math.min(far, its.most - apart)
        }
        by = Math.max(Math.min(Math.max(now, least), far, most), out) - now
        // away from the other foot as far as this tread goes
        if (beside && by && lacks() > 0 && Math.abs(across) > 0.1) by = clamp(now + by + lacks() / sideways, Math.min(now + by, out), Math.max(now + by, most)) - now
      }
      onto(clamp(stays ? stood : this.treadOf(f, step), stood - 1, stood + 1))
      // whoever comes to a stop as they walk across may have left no room there, and so may a long shoe that is turned: this foot stops on the next tread, and the other one follows
      if (stays && lacks() > (from.speed > 0 ? 0.005 : stood >= 0 && stood < top ? 0.04 : Infinity) && Math.abs(ahead) < 0.5) onto(clamp(stood + Math.sign(sideways) * up, -1, top))
      // and what is missing still is made up along the tread
      const slides = by && lacks() > 0 && Math.abs(ahead) > 0.3 ? (signOf(step.side) * lacks()) / ahead : 0
      const x = sin * up * by + cos * slides, z = cos * up * by - sin * slides
      step.x += x
      step.z += z
      step.cx += x
      step.cz += z
    }
  }

  /** How much of the eyes the steps get. People look five steps ahead going up and two going down, and fix on about half of
   *  them (Ghiani et al. 2023): here all of it on the way to a flight, on its first two steps and before its last two. That
   *  the eyes come up in between, and how far, is our choice. */
  private minding(stairs: number): number {
    const at = this.nextFlight
    if (!at) return stairs ? 1 : 0
    const s = along(at.f, this.com[0], this.com[1]) / Math.min(1, at.f.tread)
    if (s < 0) return s * Math.min(1, at.f.tread) > -1.2 ? 1 : 0
    return s < 2 || s > at.f.count - 3 ? 1 : stairs > 0 ? 0.25 : 0.4
  }
  private get nextFlight() {
    return this.standing ? undefined : this.pendingFlight(this.last)
  }

  /** Fits the steps to a flight: shortened or stretched on the way there, then one tread each. */
  private onStairs(step: Step, from: Step, { f }: { f: Flight }, length: number, width: number) {
    const up = f.riser > 0
    // where the ankle stands on a tread, from its near edge. Up, on the ball: the tip stops short of the next riser, and of a
    // shoe longer than the tread the heel stays out. Down, the heel is just clear of the riser and a long shoe passes the edge,
    // but not with its ball while there is room for the heel
    const rest = (k: number) => {
      const free = f.tread > 1 ? 0.3 : f.tread, next = k + 1 < f.count ? f.tread : Infinity
      if (up) return k * f.tread + Math.min(clamp(free / 2 - this.foot.ball * 0.6, -0.02, 0.1) + SHAPE.upTread, next - this.foot.toe - TIP)
      return k * f.tread + Math.max(this.foot.heel + 0.005, Math.min(this.foot.heel + SHAPE.downTread, next - this.foot.ball - 0.01))
    }
    const now = along(f, from.x, from.z)
    const place = (s: number) => this.place(step, step.cx + Math.sin(f.heading) * (s - along(f, step.cx, step.cz)), step.cz + Math.cos(f.heading) * (s - along(f, step.cx, step.cz)), width)
    step.closing = false
    // the tread it stands on is told by the middle of the sole, as in `under`
    const bears = now + this.foot.ball / 2
    if (bears < 0) {
      // the last step on this floor: toes just short of the riser going up, over the edge going down with the ball still on it
      const lastFloor = up ? -(this.foot.toe + 0.035) : -this.foot.ball - 0.01
      const left = lastFloor - now
      // rather one more short step than one that is more than 15 % too long
      if (left > 0.04) place(now + left / Math.max(1, Math.ceil(left / (1.15 * length))))
      else place(rest(0))
      return
    }
    const k = Math.floor(bears / f.tread + 1e-6)
    if (k + 1 < f.count) {
      place(rest(k + 1))
    }
  }

  private commit(step: Step) {
    const foot = this.feet[step.side]
    const support = this.feet[other(step.side)]
    step.strike = Math.max(step.strike, this.time + 0.22)
    if (step.kind === 'run') {
      const contact = this.contactTime(step)
      step.lift = step.strike + contact
      const flight = step.time - contact
      // the other foot must have left the floor before this one lands, also when it is a step of walking still in the air
      const held = support.next ?? support.current
      if (held.lift > step.strike - flight * 0.6) held.lift = Math.max(this.time + 0.05, step.strike - flight)
      this.aimRunStep(step)
    } else if (step.closing) {
      ;(support.next ?? support.current).lift = Infinity
    } else {
      const stance = step.kind === 'up' ? 0.63 : step.kind === 'down' ? 0.6 : clamp(0.62 - 0.035 * (step.speed - 1.26) + this.traits.stanceExtra, 0.57, 0.7)
      const double = (stance - 0.5) * 2 * step.time
      const lift = step.strike + double
      // out of a run the last running contact stays as it was: one more flight onto the first step of walking
      const held = support.next ?? support.current
      if (held.kind !== 'run' && held.lift > this.time) held.lift = lift
    }
    foot.next = step
    foot.takeoff = undefined
    // its times as they are now: a step that is stood on becomes the one before the next walk, and gets others
    if (step.y !== this.last.y) this.ramps.push({ strike: step.strike, time: step.time, rise: step.y - this.last.y })
    this.last = step
  }

  /**
   * The floor the body is carried at on stairs. It rises over the step that follows a landing higher up, and
   * sinks on the leg behind before a landing lower down.
   */
  private floorLevel(at = this.time): { y: number; moving: boolean } {
    let y = 0, moving = false
    for (const { strike, time, rise } of this.ramps) {
      const start = strike - (rise < 0 ? SHAPE.downStart : SHAPE.upStart) * time
      const u = clamp((at - start) / time, 0, 1)
      if (u > 0 && u < 1) moving = true
      y += rise * mix(u, smooth(u), 0.5)
    }
    return { y, moving }
  }

  private contactTime(step: Step) {
    return clamp(0.263 - 0.042 * (step.speed - 2.5), 0.19, 0.29) * Math.sqrt(this.traits.leg / 0.9)
  }

  /** Decides when somebody standing should start to move. */
  private start() {
    const turned = wrap(this.goal.heading - this.heading)
    const wantsMove = this.goal.speed > 0 || Math.abs(turned) > SQUARE
    if (!wantsMove || this.crouch.x > 0.02 || this.feet.l.next || this.feet.r.next) return
    const spot = this.ask.face !== undefined && this.goal.speed <= 0
    // the foot on the side of the turn leads; otherwise the one that carries less
    const { l: { current: a }, r: { current: b } } = this.feet
    const onLeft = (this.cop[0] - (a.x + b.x) / 2) * Math.cos(this.heading) - (this.cop[1] - (a.z + b.z) / 2) * Math.sin(this.heading) > 0
    let lead: Side = Math.abs(turned) > SQUARE ? (turned > 0 ? 'l' : 'r') : onLeft ? 'r' : 'l'
    const way = this.ask.turn
    if (spot && way?.first === 'far') lead = other(lead)
    // resting on that foot, the other one is free to go first
    if (spot && this.shareOf(lead) > 0.65) lead = other(lead)
    this.standing = false
    this.began = this.time
    this.kept = this.move.x
    const support = this.feet[other(lead)].current
    this.feet[lead].current.lift = this.time + LEADS
    // whoever rested with a foot on each of two treads leaves from the one they stand on
    if (support.y !== this.last.y) this.ramps.push({ strike: this.time + LEADS, time: 0.6, rise: support.y - this.last.y })
    // the standing foot is treated as the step before the first one
    Object.assign(support, { kind: 'walk', closing: false, riser: 0, strike: this.time - 0.25, time: 0.32 + (spot ? 0.44 * (1 + 0.2 * (1 - this.traits.agility)) * (way?.pace ?? 1) : 0.45 / this.traits.agility) - 0.25, speed: 0, gait: 0, cx: (this.feet.l.current.x + this.feet.r.current.x) / 2, cz: (this.feet.l.current.z + this.feet.r.current.z) / 2 })
    this.last = support
  }

  /** when somebody last left from standing */
  private began = 0
  /** and how much of the walk before was left in them then */
  private kept = 0

  private shareOf(side: Side) {
    return side === 'l' ? this.left.x : 1 - this.left.x
  }

  /** Somebody resting on one leg finds a new place for the other foot, once nothing rests on it. */
  private freeFoot() {
    const flying = this.feet.l.next ? this.feet.l : this.feet.r.next ? this.feet.r : undefined
    if (flying) {
      const step = flying.next!
      if (this.time < step.strike) return
      Object.assign(step, { strike: -1e9, lift: Infinity })
      Object.assign(flying, { current: step, next: undefined, takeoff: undefined })
      this.answer.landed.push(step)
      if (this.last.side === step.side) this.last = step
    }
    this.freeing = undefined
    const { stand } = this.ask
    if (!stand?.free) return
    if (this.crouch.x > 0.02) return this.refuse('stand', 'crouched')
    const side: Side = stand.left > 0.5 ? 'r' : 'l'
    if (Math.abs(stand.left - 0.5) < 0.2) return this.refuse('stand', 'no foot is free')
    const from = this.feet[side].current, to = this.freePlace(side, stand.free)
    if (Math.hypot(to.x - from.x, to.z - from.z) < FREE_STEP.apart && Math.abs(wrap(to.yaw - from.yaw)) < FREE_STEP.turned) return
    this.freeing = side
    const over = this.feet[other(side)].current
    const aside = (this.com[0] - over.x) * Math.cos(this.heading) - (this.com[1] - over.z) * Math.sin(this.heading)
    if (Math.abs(aside) > 0.03) return this.refuse('stand', 'the foot still carries weight')
    from.lift = this.time
    this.feet[side].next = { ...from, ...to, strike: this.time + FREE_STEP.time, lift: Infinity, small: true }
    this.feet[side].takeoff = undefined
  }

  private freePlace(side: Side, { ahead, out, turn }: FreeFoot) {
    const over = this.feet[other(side)].current
    const s = signOf(side), sin = Math.sin(this.heading), cos = Math.cos(this.heading)
    const across = s * (2 * this.standWidth() + clamp(out, 0, 0.08)), along = clamp(ahead, -0.12, 0.12)
    const x = over.x + cos * across + sin * along, z = over.z - sin * across + cos * along
    return { x, z, y: this.ground(x, z), yaw: this.heading + s * clamp(turn, 0, 30 * deg), heading: this.heading }
  }

  private schedule() {
    if (this.standing) {
      this.freeFoot()
      this.start()
    }
    if (this.standing) return
    for (const side of ['l', 'r'] as const) {
      const foot = this.feet[side]
      // a new step is decided when its foot is about to leave the floor
      if (foot.next || this.time < foot.current.lift || this.last.side === side) continue
      this.commit(this.plan(this.last, this.time + (this.last.kind === 'run' ? 0.2 : 0.28)))
    }
    for (const side of ['l', 'r'] as const) {
      const foot = this.feet[side]
      if (foot.next && this.time >= foot.next.strike) {
        foot.current = foot.next
        this.answer.landed.push(foot.next)
        foot.next = undefined
        foot.takeoff = undefined
      }
    }
    const { l, r } = this.feet
    if (this.last.closing && !l.next && !r.next) {
      this.standing = true
      for (const foot of [l, r]) Object.assign(foot.current, { strike: -1e9, lift: Infinity, gait: 0, speed: 0 })
      if (this.after) this.after = undefined
    }
    if (this.after) {
      // past the top or bottom of the flight the person goes back to what they were doing
      const f = this.flights[this.flights.length - 1]
      if (f && along(f, this.last.x, this.last.z) >= f.tread * (f.count - 1)) {
        this.goal.speed = this.after.speed
        this.goal.run = this.after.run
        this.after = undefined
      }
    }
  }

  // --- centre of mass ----------------------------------------------------------------------------------------

  /** Where the floor pushes from under one planted foot, from heel to ball along its contact. */
  private pushPoint(s: Step, share: number): [number, number] {
    const a = s.kind === 'down' ? mix(0.11, 0.05, share) : mix(SHAPE.pushStart, SHAPE.pushEnd, share)
    const inward = -signOf(s.side) * 0.008
    return [s.x + Math.sin(s.yaw) * a + Math.cos(s.heading) * inward, s.z + Math.cos(s.yaw) * a - Math.sin(s.heading) * inward]
  }

  /**
   * Walking: the point of support planned over the next steps, and the divergent part of the centre of mass
   * (x + v/w) that goes with it, worked backwards from where the plan ends.
   */
  private balanceReference(omega: number): { p: [number, number]; xi: [number, number] } {
    const planned: Step[] = []
    const inOrder = [this.feet.l.current, this.feet.r.current, this.feet.l.next, this.feet.r.next].filter((s): s is Step => !!s).sort((a, b) => a.strike - b.strike)
    planned.push(...inOrder)
    let tail = this.last
    for (let i = 0; i < 4 && !tail.closing; i++) {
      tail = this.plan(tail, this.time + 0.3)
      planned.push(tail)
    }
    const knots: { t: number; p: [number, number] }[] = []
    const first = planned[0]
    knots.push({ t: first.strike, p: this.pushPoint(first, 0.3) })
    for (let i = 1; i < planned.length; i++) {
      const before = planned[i - 1], s = planned[i]
      // from the ball of the foot behind, through the double support, to the heel of the new one
      const lift = before.lift < Infinity ? before.lift : s.strike + 0.24 * s.time
      knots.push({ t: s.strike, p: this.pushPoint(before, 1) })
      knots.push({ t: Math.max(lift, s.strike + 0.05), p: this.pushPoint(s, 0.15) })
    }
    const end = planned[planned.length - 1]
    if (end.closing) {
      const before = planned[planned.length - 2] ?? end
      const a = this.pushPoint(end, 0.35), b = this.pushPoint(before, 0.35)
      knots.push({ t: end.strike + 0.35, p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] })
    } else knots.push({ t: end.strike + end.time, p: this.pushPoint(end, 1) })
    for (let i = 1; i < knots.length; i++) if (knots[i].t <= knots[i - 1].t) knots[i].t = knots[i - 1].t + 1e-3

    const now = this.time
    let xi: [number, number] = [...knots[knots.length - 1].p]
    let p: [number, number] = [...knots[knots.length - 1].p]
    for (let i = knots.length - 2; i >= 0; i--) {
      const a = knots[i], b = knots[i + 1]
      if (b.t <= now) break
      const from = Math.max(a.t, now)
      const span = b.t - a.t
      const at = (axis: 0 | 1) => mix(a.p[axis], b.p[axis], (from - a.t) / span)
      const next = [0, 0] as [number, number]
      for (const axis of [0, 1] as const) {
        const slope = (b.p[axis] - a.p[axis]) / span
        next[axis] = at(axis) + slope / omega + (xi[axis] - b.p[axis] - slope / omega) * Math.exp(-omega * (b.t - from))
      }
      xi = next
      p = [at(0), at(1)]
    }
    return { p, xi }
  }

  /** Keeps a point inside the soles that are on the floor. */
  private support(p: [number, number]): [number, number] {
    const points: [number, number][] = []
    for (const side of ['l', 'r'] as const) {
      const foot = this.feet[side]
      if (this.time >= foot.current.lift) continue
      const s = foot.current
      const f = [Math.sin(s.yaw), Math.cos(s.yaw)], n = [f[1], -f[0]]
      const w = this.foot.halfWidth * 0.8
      for (const a of [-this.foot.heel * 0.8, this.foot.toe * 0.85])
        for (const b of [-w, w]) points.push([s.x + f[0] * a + n[0] * b, s.z + f[1] * a + n[1] * b])
    }
    return points.length ? clampToHull(p, points) : p
  }

  /** Running lasts until a step of walking has landed: the flight before it is still a run's. */
  private get running() {
    if (this.standing) return false
    const { l, r } = this.feet
    return this.last.kind === 'run' || (l.current.strike > r.current.strike ? l : r).current.kind === 'run'
  }

  private moveMass(dt: number, comHeight: number) {
    const floor = (this.feet.l.current.y + this.feet.r.current.y) / 2
    const h = Math.max(0.3, comHeight - floor)
    const running = this.running
    // running is planned ahead, with one height of the body
    if (!running) this.massHeight = h
    const before: [number, number] = [...this.velocity]
    if (running) {
      // the same sums the foot was aimed with
      const n = Math.max(1, Math.ceil(dt * 240 - 1e-6))
      for (let i = 0; i < n; i++) {
        const f = this.runForce(this.time - dt + ((i + 0.5) * dt) / n, [this.feet.l.current, this.feet.r.current, this.feet.l.next, this.feet.r.next])
        if (f) this.cop = f.at
        for (const c of [0, 1] as const) {
          if (f) this.velocity[c] += ((this.com[c] - f.at[c]) * f.w2 * dt) / n
          this.com[c] += (this.velocity[c] * dt) / n
        }
      }
    } else {
      const omega = Math.sqrt(G / h)
      let p: [number, number], xi: [number, number]
      if (this.standing) {
        const a = this.feet.l.current, b = this.feet.r.current
        // weight drifting from one leg to the other, never quite still
        const t = this.time
        const share = 0.5 + 0.3 * Math.sin(t * 0.53 + this.person.seed % 7) * smooth(Math.sin(t * 0.19 + 1) + 0.6) * smooth(t / 4) * (1 - this.crouch.x)
        const ahead = this.foot.ball * STANDS.over + 0.008 * Math.sin(t * 0.71)
        p = xi = [mix(a.x, b.x, share) + Math.sin(this.heading) * ahead, mix(a.z, b.z, share) + Math.cos(this.heading) * ahead]
        if (this.ask.stand) p = xi = this.restingOver(this.ask.stand.sway ?? [0, 0])
      } else ({ p, xi } = this.balanceReference(omega))
      const now = [this.com[0] + this.velocity[0] / omega, this.com[1] + this.velocity[1] / omega]
      const gain = this.standing ? 2.4 : 1.6
      const before = this.cop
      this.cop = this.support([p[0] + gain * (now[0] - xi[0]), p[1] + gain * (now[1] - xi[1])])
      if (this.standing && this.ask.stand) {
        // a foot that has just landed takes the load over some hundredths of a second, never at once
        const far = Math.hypot(this.cop[0] - before[0], this.cop[1] - before[1]), most = LOADING * dt
        if (far > most) this.cop = this.support([mix(before[0], this.cop[0], most / far), mix(before[1], this.cop[1], most / far)])
      }
      const flying = !this.standing && this.time >= this.feet.l.current.lift && this.time >= this.feet.r.current.lift
      for (const c of [0, 1] as const) {
        if (!flying) this.velocity[c] += omega * omega * (this.com[c] - this.cop[c]) * dt
        this.com[c] += this.velocity[c] * dt
      }
      // somebody who stops with more way on than the soles can hold gives up the rest of it, and never falls over
      if (this.standing) {
        const ends: [number, number] = [this.com[0] + this.velocity[0] / omega, this.com[1] + this.velocity[1] / omega], held = this.support(ends), most = Math.min(1, omega * 5 * dt)
        for (const c of [0, 1] as const) this.velocity[c] += (held[c] - ends[c]) * omega * most
      }
      // a plan that changed further than the soles can answer is followed by leaning into it, never by falling
      if (!this.standing && !flying) {
        const lost = [this.com[0] + this.velocity[0] / omega - xi[0], this.com[1] + this.velocity[1] / omega - xi[1]]
        const turning = Math.abs(wrap(this.goal.heading - this.heading)) > 6 * deg
        const sin = Math.sin(this.heading), cos = Math.cos(this.heading), over = (v: number, give: number) => Math.sign(v) * Math.max(0, Math.abs(v) - give)
        // one sole is long and narrow: to the side it answers for much less than ahead
        const along = over(lost[0] * sin + lost[1] * cos, turning ? 0.025 : 0.09), across = over(lost[0] * cos - lost[1] * sin, 0.025), quick = omega * 5 * clamp(this.move.x / 0.3, 0, 1) * dt
        this.velocity[0] -= (along * sin + across * cos) * quick
        this.velocity[1] -= (along * cos - across * sin) * quick
      }
    }
    if (dt > 0) this.acceleration = [(this.velocity[0] - before[0]) / dt, (this.velocity[1] - before[1]) / dt]
  }

  /** Weight that drifts to one leg moves the hips aside: the pelvis goes down on the other side, so that both legs stay as straight, radians. */
  private evenLegs(heading: number): number {
    const { l: { current: a }, r: { current: b } } = this.feet, half = this.rig.measures.joints.hip[0], cos = Math.cos(heading), sin = Math.sin(heading)
    const aside = (this.com[0] - (a.x + b.x) / 2) * cos - (this.com[1] - (a.z + b.z) / 2) * sin, wide = Math.hypot(a.x - b.x, a.z - b.z) / 2 - half
    return clamp((aside * wide) / (half * this.traits.leg), -4 * deg, 4 * deg)
  }

  /** The point of the floor somebody rests over: on the line between the feet by the share of each, a little ahead of it. */
  private restingOver([aside, along]: [number, number]): [number, number] {
    const a = this.feet.l.next ?? this.feet.l.current, b = this.feet.r.next ?? this.feet.r.current
    const ahead = this.foot.ball * STANDS.over + along
    const sin = Math.sin(this.heading), cos = Math.cos(this.heading)
    return [mix(b.x, a.x, this.left.x) + sin * ahead + cos * aside, mix(b.z, a.z, this.left.x) + cos * ahead - sin * aside]
  }

  private pushing(): Step | undefined {
    for (const side of ['l', 'r'] as const) {
      const s = this.feet[side].current
      if (this.time >= s.strike && this.time < s.lift) return s
    }
    return undefined
  }

  /**
   * The push of the floor on somebody running, at time `t`: its stiffness (the force over height) and the point
   * it comes from. The force of a contact is a parabola in time whose mean carries the flight that follows.
   * Undefined in flight.
   */
  private runForce(t: number, steps: (Step | undefined)[]): { w2: number; at: [number, number] } | undefined {
    for (const s of steps) {
      if (!s || t < s.strike || t >= s.lift) continue
      const h = Math.max(0.3, this.massHeight)
      if (s.kind !== 'run') return { w2: G / h, at: this.pushPoint(s, 1) }
      const contact = s.lift - s.strike
      const u = (t - s.strike) / contact
      const a = mix(SHAPE.runFirst, SHAPE.runLast, u)
      return { w2: ((G * s.time) / contact) * 6 * u * (1 - u) / h, at: [s.x + Math.sin(s.yaw) * a, s.z + Math.cos(s.yaw) * a] }
    }
    return undefined
  }

  /**
   * Running: the foot goes where the push of its contact sends the centre of mass on at the speed and towards
   * the heading wanted. The path until touch-down is known, so this is solved before the foot moves.
   */
  private aimRunStep(step: Step) {
    const dt = 1 / 240
    const x: [number, number] = [...this.com], v: [number, number] = [...this.velocity]
    // including a step still in the air that will land first
    const planted = [this.feet.l.current, this.feet.r.current, this.feet.l.next, this.feet.r.next]
    // the centre of mass has not yet been moved through this tick
    for (let t = this.time - this.dt; t < step.strike - 1e-9; t += dt) {
      const h = Math.min(dt, step.strike - t)
      const f = this.runForce(t + h / 2, planted)
      for (const c of [0, 1] as const) {
        if (f) v[c] += (x[c] - f.at[c]) * f.w2 * h
        x[c] += v[c] * h
      }
    }
    const contact = step.lift - step.strike
    const side = signOf(step.side)
    const want = [
      Math.sin(step.heading) * step.speed - Math.cos(step.heading) * side * 0.1,
      Math.cos(step.heading) * step.speed + Math.sin(step.heading) * side * 0.1,
    ]
    const h = Math.max(0.3, this.massHeight)
    const ankle: [number, number] = [0, 0]
    for (const c of [0, 1] as const) {
      const dir = c === 0 ? Math.sin(step.yaw) : Math.cos(step.yaw)
      const exit = (at: number) => {
        let p = x[c], speed = v[c]
        const n = Math.ceil(contact / dt)
        for (let i = 0; i < n; i++) {
          const u = (i + 0.5) / n
          speed += (p - (at + mix(SHAPE.runFirst, SHAPE.runLast, u) * dir)) * (((G * step.time) / contact) * 6 * u * (1 - u) / h) * (contact / n)
          p += speed * (contact / n)
        }
        return speed
      }
      const e0 = exit(x[c]), e1 = exit(x[c] + 0.1)
      ankle[c] = x[c] + (0.1 * (want[c] - e0)) / (e1 - e0 || 1)
    }
    // a leg only reaches so far ahead of or behind the body
    const middle = [x[0] + (v[0] * contact) / 2, x[1] + (v[1] * contact) / 2]
    const off = [ankle[0] - middle[0], ankle[1] - middle[1]]
    const far = Math.hypot(off[0], off[1])
    const most = 0.3 * this.traits.leg
    const k = far > most ? most / far : 1
    step.x = middle[0] + off[0] * k
    step.z = middle[1] + off[1] * k
    step.cx = step.x - Math.cos(step.heading) * side * this.traits.halfWidth
    step.cz = step.z + Math.sin(step.heading) * side * this.traits.halfWidth
    step.y = this.under(step)
  }

  // --- feet --------------------------------------------------------------------------------------------------

  private cycle(s: Step): Cycle {
    if (s.kind === 'run') return runCycle(s.speed)
    if (s.kind === 'up' || s.kind === 'down') return stairCycle(s.kind, s.riser)
    return walkCycle(Math.max(0.88, s.speed))
  }

  /** The leg the studies show at this moment of the stride, bent to this person and to how full the step is. */
  private reference(s: Step, following: Step | undefined, phase: number): Leg3 {
    let leg = legAt(this.cycle(s), phase)
    // late in the stance and in the swing the leg already works for the step it goes to
    if (following && (following.kind !== s.kind || following.riser !== s.riser)) {
      const u = smooth((phase - 0.2) / 0.25)
      if (u > 0) {
        const next = legAt(this.cycle(following), phase)
        leg = { thigh: mix(leg.thigh, next.thigh, u), knee: mix(leg.knee, next.knee, u), ankle: mix(leg.ankle, next.ankle, u) }
      }
    }
    const t = this.traits
    const push = phase > 0.45 && phase < 0.75 && leg.ankle < 0
    return { thigh: leg.thigh, knee: leg.knee * (phase > 0.5 ? t.knee : 1), ankle: leg.ankle * (push ? t.ankle : 1) }
  }

  /** Where the foot is in its own stride: 0 at its strike, the stance share at its lift. */
  private phaseOf(foot: Foot): { phase: number; stance: number } {
    const s = foot.current
    const next = foot.next
    const nominal = s.kind === 'run' ? clamp((s.lift - s.strike) / (2 * s.time), 0.25, 0.45) : s.kind === 'up' ? 0.63 : s.kind === 'down' ? 0.6 : clamp(0.62 - 0.035 * (s.speed - 1.26) + this.traits.stanceExtra, 0.57, 0.7)
    const lift = s.lift < Infinity ? s.lift : s.strike + nominal * 2 * s.time
    if (this.time < lift || !next) return { phase: nominal * clamp((this.time - s.strike) / (lift - s.strike), 0, 1), stance: nominal }
    return { phase: nominal + (1 - nominal) * clamp((this.time - lift) / Math.max(0.05, next.strike - lift), 0, 1), stance: nominal }
  }

  /** Angle of the sole to the floor along the stance: heel rocker, flat, heel rise. */
  private stancePitch(s: Step, following: Step | undefined, phase: number, stance: number): number {
    const at = (p: number) => {
      const leg = this.reference(s, following, p)
      return leg.thigh - leg.knee + leg.ankle
    }
    const flat = at(s.kind === 'run' ? stance * 0.45 : 0.24)
    const measured = at(phase) - flat
    const late = smooth((phase - stance * 0.4) / (stance * 0.25))
    const rising = Math.min(0, measured) * late
    if (s.kind === 'down') {
      // the ball of the foot lands first and the heel is lowered onto the tread
      const land = Math.min(0, at(0) - flat) * (1 - smooth(phase / 0.16))
      return (land * SHAPE.downLand + rising) * s.gait * deg
    }
    const strike = Math.max(0, measured) * (1 - late) * (1 - smooth((phase - stance * 0.15) / (stance * 0.2)))
    return (s.kind === 'up' ? rising * SHAPE.upRoll : strike * SHAPE.strike + rising * SHAPE.push) * s.gait * deg
  }

  private measuredPitch(s: Step, following: Step | undefined, phase: number, stance: number) {
    const at = (p: number) => {
      const leg = this.reference(s, following, p)
      return leg.thigh - leg.knee + leg.ankle
    }
    return (at(phase) - at(s.kind === 'run' ? stance * 0.45 : 0.24)) * s.gait * deg
  }

  private stanceFoot(foot: Foot, phase: number, stance: number, hip: Vec3): FootGoal {
    const s = foot.current
    const following = foot.next
    let pitch = this.standing || s.lift === Infinity ? 0 : this.stancePitch(s, following, phase, stance)
    if (s.lift === Infinity && !this.standing) pitch = this.stancePitch(s, undefined, Math.min(phase, 0.24), stance)
    // out of standing the heel comes up as the body gets going, not at once
    // and somebody who sets off again before they had come to rest does not take up what was left of the walk before
    const going = clamp((this.move.x - this.kept * (1 - smooth((this.time - this.began) / 0.3))) / 0.3, 0, 1)
    pitch *= going
    let goal = planted(this.foot, s.x, s.y, s.z, s.yaw, pitch)
    // late in the stance, a heel that stays down would ask the leg to be longer than it is: it rises instead
    const longest = this.longest()
    const far = (g: FootGoal) => Math.hypot(g.ankle[0] - hip[0], g.ankle[1] - hip[1], g.ankle[2] - hip[2])
    if (phase > stance * 0.45 && s.lift < Infinity) {
      const bend = this.reference(s, following, phase).knee
      const wanted = Math.min(longest, this.legLength(Math.max(3, bend) * deg))
      if (far(goal) > wanted) {
        const rise = (target: number, low: number) => {
          let lo = low, hi = goal.pitch
          if (far(planted(this.foot, s.x, s.y, s.z, s.yaw, hi)) <= target) return hi
          for (let i = 0; i < 18; i++) {
            const middle = (lo + hi) / 2
            if (far(planted(this.foot, s.x, s.y, s.z, s.yaw, middle)) > target) hi = middle
            else lo = middle
          }
          return hi
        }
        // as far as the measured foot would, and further only when the leg would otherwise be too short
        let high = rise(wanted, Math.min(goal.pitch, this.measuredPitch(s, following, phase, stance) - 4 * deg))
        const u = smooth((phase - stance * 0.45) / (stance * 0.3))
        high = mix(pitch, high, u * going)
        if (far(planted(this.foot, s.x, s.y, s.z, s.yaw, high)) > longest) {
          let lo = -80 * deg, hi = high
          for (let i = 0; i < 18; i++) {
            const middle = (lo + hi) / 2
            if (far(planted(this.foot, s.x, s.y, s.z, s.yaw, middle)) > longest) hi = middle
            else lo = middle
          }
          high = hi
        }
        goal = planted(this.foot, s.x, s.y, s.z, s.yaw, high)
      }
    }
    return goal
  }

  /** The hip joint of one side, from where the pelvis is now. */
  private hip(side: Side, pelvis: Vec3): Vec3 {
    const q = localRotations(this.rig.measures, { pelvis: this.pelvisAngles() })[bone('pelvis')]
    return add(pelvis, rotate(q, sub(this.rig.rest[bone(`thigh_${side}`)], this.rig.rest[bone('pelvis')])))
  }

  private swingFoot(foot: Foot, stance: number, pelvis: Vec3): FootGoal {
    const from = foot.current, to = foot.next!
    const side = to.side
    const hip = this.hip(side, pelvis)
    if (to.small && foot.takeoff) return smallStep(this.foot, from, to, foot.takeoff.goal, (this.time - foot.takeoff.time) / Math.max(0.1, to.strike - foot.takeoff.time), this.freeing === side)
    const walking = from.kind === 'walk' && to.kind === 'walk'
    // the last place on the floor belongs to the tick before; the clearing of an edge below counts from now
    if (!foot.takeoff) foot.takeoff = { time: walking && from.y === to.y ? this.time - this.dt : this.time, ankle: [...foot.goal.ankle], velocity: [...foot.velocity], pitch: foot.goal.pitch, pitchRate: foot.pitchRate, hip, yaw: foot.goal.yaw, toes: foot.goal.toes ?? 0, goal: foot.goal, raised: 0, back: 0 }
    if (to.small) return smallStep(this.foot, from, to, foot.takeoff.goal, 0)
    const off = foot.takeoff
    const span = Math.max(0.1, to.strike - off.time)
    const u = clamp((this.time - off.time) / span, 0, 1)
    const forwardX = Math.sin(to.heading), forwardZ = Math.cos(to.heading)
    const thigh = Math.hypot(...sub(this.rig.rest[bone('calf_l')], this.rig.rest[bone('thigh_l')]))
    const shin = Math.hypot(...sub(this.rig.rest[bone('foot_l')], this.rig.rest[bone('calf_l')]))
    /** ankle from hip of a leg shaped like the measured one, along the way of travel and down */
    const shape = (p: number) => {
      const leg = this.reference(from, to, p)
      const a = leg.thigh * deg, b = (leg.thigh - leg.knee) * deg
      return { ahead: thigh * Math.sin(a) + shin * Math.sin(b), down: thigh * Math.cos(a) + shin * Math.cos(b), pitch: (leg.thigh - leg.knee + leg.ankle) * deg }
    }
    const start = stance, end = 0.999
    // the knee of a swing leads or trails the clock of the stride a little
    const here = shape(mix(start, end, u) + SHAPE.lead * Math.sin(Math.PI * u) * to.gait), first = shape(start), last = shape(end)
    const landing = to.kind === 'down' || to.kind === 'run' || to.kind === 'up' ? this.stancePitch(to, undefined, 0, to.kind === 'run' ? 0.35 : 0.62) : this.stancePitch(to, undefined, 0, 0.62)
    const on = planted(this.foot, to.x, to.y, to.z, to.yaw, landing)
    // where the hip will be when the foot lands
    const left = to.strike - this.time
    const hipLand: Vec3 = [hip[0] + this.velocity[0] * left, to.kind === 'run' || from.kind === 'run' ? hip[1] : hip[1] + this.floorLevel(to.strike).y - this.floorLevel().y, hip[2] + this.velocity[1] * left]

    // forwards and up: the measured leg under the moving hip, corrected to leave and land exactly where planned
    const project = (v: Vec3) => v[0] * forwardX + v[2] * forwardZ
    const startError = [project(sub(off.ankle, off.hip)) - first.ahead, off.ankle[1] - off.hip[1] + first.down]
    const endError = [project(sub(on.ankle, hipLand)) - last.ahead, on.ankle[1] - hipLand[1] + last.down]
    const ease = smooth(u)
    // the speed the foot left with dies away without a corner
    const carry = u * (1 - u) * (1 - u) * span
    const e = 1e-3
    const earlier = shape(start + e)
    const refRate = [(earlier.ahead - first.ahead) / e * ((end - start) / span), -(earlier.down - first.down) / e * ((end - start) / span)]
    const hipRate = [this.velocity[0] * forwardX + this.velocity[1] * forwardZ, 0]
    const rate = [project(off.velocity) - hipRate[0] - refRate[0], off.velocity[1] - refRate[1]]
    const ahead = here.ahead + mix(startError[0], endError[0], ease) + rate[0] * carry * (to.kind === 'run' ? SHAPE.runCarry : SHAPE.carry)
    let y = hip[1] - here.down + mix(startError[1], endError[1], ease) + rate[1] * carry * (to.kind === 'run' ? SHAPE.runCarry : SHAPE.carry)
    // onto another level the foot does not trust where the hip will be: it closes on the tread itself
    if (to.kind === 'up' || to.kind === 'down') {
      const home = smooth((u - 0.55) / 0.45)
      y = mix(y, on.ankle[1] + 0.05 * (1 - u), home)
    }
    // across: from the old footprint to the new, a little further out in the middle to pass the other leg
    const acrossX = Math.cos(to.heading), acrossZ = -Math.sin(to.heading)
    const lateralFrom = (off.ankle[0] - hip[0]) * acrossX + (off.ankle[2] - hip[2]) * acrossZ
    const lateralTo = (on.ankle[0] - hipLand[0]) * acrossX + (on.ankle[2] - hipLand[2]) * acrossZ
    const across = mix(lateralFrom, lateralTo, ease) + signOf(side) * 0.012 * Math.sin(Math.PI * u) ** 2
    const ankle: Vec3 = [hip[0] + forwardX * ahead + acrossX * across, y, hip[2] + forwardZ * ahead + acrossZ * across]
    if (to.kind === 'up' || to.kind === 'down') {
      // over the tread a little before it has to be on it
      const over = smooth((u - 0.45) / 0.4)
      ankle[0] = mix(ankle[0], on.ankle[0], over)
      ankle[2] = mix(ankle[2], on.ankle[2], over)
    }

    // the angle left with is forgotten early in the swing
    const early = 1 - smooth(u * SHAPE.forget)
    const late = smooth((u - 0.45) / 0.55)
    // the measured swing between two ends that are exactly the footprints
    const swung = to.gait * (to.kind === 'walk' ? mix(1, SHAPE.swing, smooth(u * ENDS) * smooth((1 - u) * ENDS)) : 1)
    const pitch = here.pitch * swung + (off.pitch - first.pitch * to.gait) * early + clamp(off.pitchRate, -7, 7) * carry * 0.6 + (on.pitch - last.pitch * to.gait) * late
    const goal: FootGoal = { ankle, pitch, yaw: off.yaw + wrap(to.yaw - off.yaw) * ease, toes: off.toes * early + Math.max(0, -landing) * smooth((u - 0.7) / 0.3) }
    // nothing of the sole goes through the floor or catches the edge of a step
    const points = goalSole(this.foot, goal)
    const clear = 0.016 * smooth(u * 5) * smooth((1 - u) * 5) * Math.max(to.gait, 0.6)
    // the tread after the one it lands on is nothing to climb
    const top = Math.max(from.y, to.y)
    let need = 0
    for (const p of [points.heel, points.ball, points.toe]) {
      let floor = Math.min(top, this.ground(p[0], p[2]))
      // rise early for an edge ahead and leave one behind slowly; one beside a foot just leaving counts little yet
      for (const d of [0.02, 0.05, 0.1, 0.15, 0.2]) {
        const ahead = Math.min(top, this.ground(p[0] + forwardX * d, p[2] + forwardZ * d)) - d * 0.8
        const near = d > 0.05 ? ahead : Math.max(ahead, this.ground(p[0] - forwardX * d, p[2] - forwardZ * d) - d * 1.6)
        floor = Math.max(floor, near - (1 - smooth((1 - u) * 2.5 - 0.1)) * 0.5 - (1 - smooth(u * 3)) * 0.25)
      }
      need = Math.max(need, floor + clear - p[1])
    }
    const wanted = need > 0.02 ? need : need > -0.02 ? ((need + 0.02) ** 2) / 0.08 : 0
    const most = CLEARING * this.dt
    off.raised = Math.min(clamp(wanted, off.raised - most, off.raised + most), Math.max(0.02, CLEARING * left))
    // until it is above an edge the foot waits behind it
    const inside = (back: number) => [points.heel, points.ball, points.toe].some((p) => this.ground(p[0] - forwardX * back, p[2] - forwardZ * back) > p[1] + off.raised + 0.002)
    let back = Math.max(0, off.back - most)
    while (back < 0.3 && inside(back)) back += 0.002
    off.back = back
    goal.ankle[0] -= forwardX * back
    goal.ankle[1] += off.raised
    goal.ankle[2] -= forwardZ * back
    return goal
  }

  // --- pose --------------------------------------------------------------------------------------------------

  private smoothed(name: string, target: number, omega: number, dt: number) {
    let s = this.springs.get(name)
    if (!s) this.springs.set(name, (s = spring(target)))
    return follow(s, target, omega, dt)
  }

  /** A wish that eases in, and back to nothing when it is no longer there. Undefined while nobody has wished for it. */
  private eased(name: string, wish: number | undefined, omega: number, dt: number): number | undefined {
    if (wish === undefined && !this.springs.has(name)) return undefined
    if (!this.springs.has(name)) this.springs.set(name, spring())
    return this.smoothed(name, wish ?? 0, omega, dt)
  }

  /** Where the hips turn to: from the way the feet point a little towards the wish, as far as the planted legs allow. */
  private hipsTowards(wish: number): number {
    const { l, r } = this.feet
    const mean = ((l.next ?? l.current).heading + (r.next ?? r.current).heading) / 2
    const asked = this.ask.face !== undefined, ahead = (asked && !this.standing ? 24 : 18) * deg
    let to = mean + clamp(wrap(wish - mean), -ahead, ahead)
    for (const { current } of [l, r]) {
      // a foot that is about to leave turns on its ball and holds nobody back
      const most = asked ? mix(HIP_TO_FOOT, 62 * deg, smooth((this.peeling(current) - 0.1) * 3)) : 40 * deg
      if (this.time < current.lift) to = current.yaw + clamp(wrap(to - current.yaw), -most, most)
    }
    return mean + wrap(to - mean)
  }

  /** Turning on the spot, how far the foot left behind has given up its load: 0 on the whole sole, 1 as it leaves. */
  private peeling(s: Step): number {
    const landed = this.feet[other(s.side)].current
    if (this.standing || this.goal.speed > 0 || this.ask.face === undefined || s.gait > 0 || s.lift === Infinity || landed.strike <= s.strike || this.time < landed.strike) return 0
    // nobody has begun to leave the floor before the first step begins
    const from = Math.max(landed.strike, this.began)
    return clamp((this.time - from) / Math.max(0.08, s.lift - from), 0, 1)
  }

  /** The hips never go further from a planted foot than the leg can turn: that foot goes round on its ball, heel up. */
  private pivot(s: Step, hips: number) {
    const over = wrap(hips - s.yaw)
    const extra = Math.sign(over) * Math.max(0, Math.abs(over) - HIP_TO_FOOT) * smooth((this.peeling(s) - 0.2) * 3)
    if (!extra) return
    const { rest } = this.rig
    const [x, , z] = sub(rest[bone(`ball_${s.side}`)], rest[bone(`foot_${s.side}`)])
    s.x += x * (Math.cos(s.yaw) - Math.cos(s.yaw + extra)) + z * (Math.sin(s.yaw) - Math.sin(s.yaw + extra))
    s.z += z * (Math.cos(s.yaw) - Math.cos(s.yaw + extra)) - x * (Math.sin(s.yaw) - Math.sin(s.yaw + extra))
    s.yaw += extra
  }

  private pelvisNow = { tilt: 0, list: 0, turn: 0 }
  private pelvisAngles() {
    return this.pelvisNow
  }

  /** Height of the pelvis that bends the knee of this planted foot as the studies show. */
  private heightOver(s: Step, following: Step | undefined, phase: number, goal: FootGoal, offset: Vec3): number {
    const t = this.traits
    const rest = mix(t.standKnee, t.softKnee, this.move.x)
    let bend = this.standing || s.lift === Infinity ? rest : Math.max(t.softKnee * 0.7, this.reference(s, following, phase).knee)
    bend = mix(rest, bend, Math.max(s.gait, following?.gait ?? 0))
    const d = this.legLength(bend * deg)
    const flat = Math.hypot(goal.ankle[0] - (this.com[0] + this.offset[0] + offset[0]), goal.ankle[2] - (this.com[1] + this.offset[1] - this.rig.rest[bone('pelvis')][2] + this.rig.rest[bone('pelvis')][2] + offset[2]))
    return goal.ankle[1] + Math.sqrt(Math.max(d * d - flat * flat, (d * 0.55) ** 2)) - offset[1]
  }

  private tick(dt: number) {
    this.pose(this.decide(dt))
  }

  /** The plan of one tick without a body: steps, balance, the way to go. A pose made elsewhere (real/learned.ts) comes back through `adopt`. */
  decide(dt: number): Moment {
    this.time += dt
    this.dt = dt
    this.schedule()
    const t = this.traits
    const phases = { l: this.phaseOf(this.feet.l), r: this.phaseOf(this.feet.r) }
    const moving = follow(this.move, this.standing ? 0 : 1, 5, dt)
    const speed = Math.hypot(this.velocity[0], this.velocity[1])
    const last = this.last
    const running = this.running
    const lead = this.goal.speed > 0 ? undefined : this.ask.lead
    if (this.ask.lead && !lead) this.refuse('lead', 'on the way somewhere')
    const hips = this.goal.speed > 0 ? undefined : lead?.hips ?? this.ask.face
    const heading = this.smoothed('heading', hips !== undefined ? this.hipsTowards(hips) : this.standing ? last.heading : (this.feet.l.next ?? this.feet.l.current).heading * 0.5 + (this.feet.r.next ?? this.feet.r.current).heading * 0.5, hips !== undefined && !this.standing ? 12 : 7, dt)
    const crouch = follow(this.crouch, this.standing ? this.goal.crouch : 0, 3.6 * t.agility, dt)

    const { stand } = this.ask
    // a foot about to be lifted hands over all it carries
    const share = this.freeing ? (this.freeing === 'r' ? 0.97 : 0.03) : (stand?.left ?? 0.5)
    follow(this.left, this.standing ? mix(share, 0.5, crouch) : 0.5, 8, dt)
    // the hip of the free leg hangs lower
    const hang = this.eased('hang', stand && 4.5 * deg * (this.person.age > 65 ? 0.7 : 1) * clamp((this.left.x - 0.5) / 0.37, -1, 1), 4, dt)

    // --- pelvis and trunk angles, from where each leg is in its stride
    const pl = phases.l.phase
    const walkness = moving * clamp(speed / 0.9, 0, 1)
    const pace = clamp(0.55 + 0.4 * speed, 0.55, 1.3)
    const stairs = last.kind === 'up' ? 1 : last.kind === 'down' ? -1 : 0
    const turnAmp = (t.pelvisTurn / 2) * deg * pace * walkness * (running ? 1.3 : 1)
    const listAmp = (t.pelvisList / 2) * deg * pace * walkness * (running ? 0.8 : stairs ? 0.8 : 1)
    const oscTurn = this.smoothed('turn', -turnAmp * Math.cos(TAU * pl), 30, dt)
    const list = this.smoothed('list', listAmp * Math.sin(TAU * (pl + 0.1)), 30, dt) + (stand ? 0 : this.smoothed('settle', this.standing ? this.evenLegs(heading) * (1 - crouch) : 0, 4, dt))
    const forwardAcc = this.acceleration[0] * Math.sin(heading) + this.acceleration[1] * Math.cos(heading)
    const trend = this.smoothed('acc', forwardAcc, 3.5, dt)
    // forward lean: with the acceleration, with speed when running, more going up and with age
    const leanTarget = clamp(Math.atan(trend / G) * 0.55, -0.12, 0.2) + (running ? (4 + 2.2 * speed) * deg : (SHAPE.lean * speed) * deg * moving) + (stairs > 0 ? 9 * deg : stairs < 0 ? 1.5 * deg : 0) + crouch * 30 * deg
    const lean = follow(this.lean, leanTarget, 5, dt)
    const tilt = lean * 0.6 + 0.8 * deg * Math.cos(2 * TAU * pl) * walkness + crouch * 8 * deg
    this.pelvisNow = { tilt, list: hang === undefined ? list : list + hang, turn: heading + oscTurn }

    for (const side of ['l', 'r'] as const) if (this.peeling(this.feet[side].current) > 0 && this.time < this.feet[side].current.lift) this.pivot(this.feet[side].current, heading)

    // --- centre of mass across the floor
    const comHeight = this.frame ? this.frame.com[1] : this.pelvisY
    this.moveMass(dt, comHeight)

    const { look } = this.ask
    const ahead = look ? look.yaw : this.standing ? this.goal.heading : heading + clamp(wrap(this.goal.heading - heading), -0.6, 0.6)
    follow(this.look, this.look.x + wrap(ahead - this.look.x), look ? 8 : 6, dt)
    const contact = { l: !(this.feet.l.next && this.time >= this.feet.l.current.lift), r: !(this.feet.r.next && this.time >= this.feet.r.current.lift) }
    const state = this.standing ? (crouch > 0.03 ? 'crouch' : 'stand') : last.kind
    const breath = this.ask.breath ? breathing(this.ask.breath) : Math.sin(this.time * TAU * (running || speed > 2 ? 0.55 : 0.25))
    return { dt, phases, contact, state, speed, heading, breath, look: this.look.x, running, moving, walkness, crouch, stairs, lead, hang, oscTurn, list, lean, tilt }
  }

  /** The frame of a plan that somebody else makes the body for: what is known of it before there is one, on top of the last body. */
  outline(m: Moment): Frame {
    const { dt, phases, contact, speed, heading, state, breath } = m, f = this.frame
    const own = this.armGoals(dt, speed, m.walkness, m.running, m.crouch, breath, heading, { pitch: m.tilt, roll: m.list * 0.3 })
    const angles = { ...f.angles, l: { ...f.angles.l, arm: own.l }, r: { ...f.angles.r, arm: own.r } }
    return { ...f, angles, time: this.time, contact: { ...contact }, phase: { l: phases.l.phase, r: phases.r.phase }, step: { l: this.feet.l.next ?? this.feet.l.current, r: this.feet.r.next ?? this.feet.r.current }, cop: [...this.cop], speed, heading, breath: this.ask.breath ? breath : 0, state }
  }

  /** The pose somebody else made of the last plan: the next one goes on from it. */
  adopt(frame: Frame, dt: number) {
    const at = frame.world.position[bone('pelvis')], speed = (at[1] - this.pelvisY) / dt
    this.pelvisAy = (speed - this.pelvisVy) / dt
    this.pelvisVy = speed
    this.pelvisY = this.heightGeom = at[1]
    this.height = { x: at[1], v: speed }
    this.arc = this.flight = undefined
    this.sag = 0
    this.offset = [at[0] - frame.com[0], at[2] - frame.com[2]]
    this.angles = frame.angles
    for (const side of ['l', 'r'] as const) {
      const foot = this.feet[side], goal = frame.feet[side]
      foot.velocity = goal.ankle.map((v, k) => (v - foot.goal.ankle[k]) / dt) as Vec3
      foot.pitchRate = (goal.pitch - foot.goal.pitch) / dt
      foot.goal = goal
      foot.takeoff = undefined
    }
    this.frame = frame
  }

  /** The body for the plan of this tick. */
  pose(m: Moment): Frame {
    const { dt, phases, running, speed, heading, crouch, hang, walkness, stairs, lead, oscTurn, list, lean, tilt, contact, breath } = m
    const t = this.traits
    // --- feet, against the pelvis as it was a moment ago
    const offset3: Vec3 = [this.offset[0], this.pelvisY, this.offset[1]]
    const pelvis: Vec3 = [this.com[0] + this.offset[0], offset3[1], this.com[1] + this.offset[1]]
    const goals = {} as Record<Side, FootGoal>
    for (const side of ['l', 'r'] as const) {
      const foot = this.feet[side]
      let goal = contact[side]
        ? this.stanceFoot(foot, phases[side].phase, phases[side].stance, this.hip(side, pelvis))
        : this.swingFoot(foot, phases[side].stance, pelvis)
      const peel = contact[side] ? -14 * deg * smooth(this.peeling(foot.current)) : 0
      if (peel < 0 && peel < goal.pitch) goal = planted(this.foot, foot.current.x, foot.current.y, foot.current.z, foot.current.yaw, peel)
      if (dt > 0) {
        foot.velocity = [(goal.ankle[0] - foot.goal.ankle[0]) / dt, (goal.ankle[1] - foot.goal.ankle[1]) / dt, (goal.ankle[2] - foot.goal.ankle[2]) / dt]
        foot.pitchRate = (goal.pitch - foot.goal.pitch) / dt
      }
      foot.goal = goal
      goals[side] = goal
    }

    // --- height of the pelvis
    this.verticalMotion(dt, goals, contact, phases, running, crouch)

    // --- upper body
    const chest = -oscTurn * (t.chestTurn / t.pelvisTurn)
    const spine = {
      twist: this.smoothed('twist', chest - oscTurn, 24, dt),
      side: list * 0.7,
      flex: lean * 0.4 - tilt * 0.25 + (t.stoop * 0.55) * deg - this.smoothed('back', STANDS.back * deg * (this.standing ? 1 - crouch : 0), 2.5, dt) + crouch * 14 * deg + breath * 0.5 * deg * (1 - walkness),
    }
    if (hang !== undefined) {
      // the spine curves back past level, a little late, and the chest turns away from the loaded leg
      const curve = this.smoothed('curve', hang, 6, dt)
      spine.side += curve * 1.95
      spine.twist -= curve * 0.6
    }
    const chestLead = this.eased('chestLead', lead && clamp(wrap(lead.chest - heading), -25 * deg, 25 * deg), 6, dt)
    if (chestLead !== undefined) spine.twist += chestLead
    const shoulderTurn = heading + chest
    const { look } = this.ask
    // looking at the floor takes the upper back along
    const bow = this.eased('bow', look && 0.28 * clamp(-look.pitch - 6 * deg, 0, 30 * deg), 4, dt)
    if (bow !== undefined) spine.flex += bow
    const down = mix(4 * walkness + crouch * 14, stairs < 0 || this.nextFlight?.f.riser! < 0 ? 28 : 16, this.minding(stairs))
    const pitch = look ? this.smoothed('gaze', clamp(look.pitch, -40 * deg, 25 * deg), 6, dt) : this.smoothed('gaze', -down * deg, 4, dt)
    const gaze = { yaw: this.look.x, pitch, tilt: this.eased('tilt', look?.tilt, 4, dt), forward: t.neck * deg }

    const arms = this.armGoals(dt, speed, walkness, running, crouch, breath, shoulderTurn, { pitch: tilt + spine.flex, roll: this.pelvisNow.list - spine.side })

    const balance = { over: [this.com[0], this.com[1]] as [number, number] }
    const position: Vec3 = [this.com[0] + this.offset[0], this.pelvisY, this.com[1] + this.offset[1]]
    const run = () => solve(this.rig, { pelvis: { position: [...position] as Vec3, ...this.pelvisNow }, spine, feet: goals, hands: arms, gaze, balance }, this.angles)
    // what a stretched leg took off the pelvis comes back gently, never in one frame
    // a body held up by its folded legs stays up, so the next frame starts from the answer
    this.sag *= Math.exp(-(this.sag < 0 && this.crouch.x > 0.3 ? 0.7 : 7) * dt)
    position[1] -= this.sag
    let solved = run()
    // what the plan could not know: a leg that cannot reach its planted foot lowers the pelvis
    for (let pass = 0; pass < 5; pass++) {
      let drop = 0, raise = 0, lifted = false
      for (const side of ['l', 'r'] as const) {
        if (!contact[side]) continue
        const got = solved.world.position[bone(`foot_${side}`)]
        const miss = Math.hypot(got[0] - goals[side].ankle[0], got[1] - goals[side].ankle[1], got[2] - goals[side].ankle[2])
        if (miss <= 0.0015) continue
        // lowering only helps a leg that is too short for the goal, not one folded too tight
        const hip = solved.world.position[bone(`thigh_${side}`)]
        const a = goals[side].ankle
        if (Math.hypot(hip[0] - a[0], hip[1] - a[1], hip[2] - a[2]) < this.legLength(30 * deg)) {
          // folded past what the hip can bend: the body stays a little higher
          if (this.crouch.x > 0.3) raise = Math.max(raise, miss)
          continue
        }
        // the leg left behind lifts its heel before it pulls the body down
        const trailing = contact[other(side)] && this.feet[side].current.strike < this.feet[other(side)].current.strike
        if (trailing && goals[side].pitch > HIGHEST) {
          const s = this.feet[side].current
          goals[side] = planted(this.foot, s.x, s.y, s.z, s.yaw, Math.max(HIGHEST, Math.min(0, goals[side].pitch) - Math.min(8 * deg, (miss - 0.0015) * 9)))
          this.feet[side].goal = goals[side]
          lifted = true
        } else if (!trailing || this.feet[side].current.lift - this.time > 0.15) drop = Math.max(drop, (miss - 0.0013) * 1.3) // what is over, and no more: all of it at once was a fall of 3 mm in one tick
        // about to leave anyway: it leaves now rather than pull the whole body down
        else {
          this.feet[side].current.lift = this.time
          contact[side] = false
        }
      }
      // a shin that cannot lean further over the foot lifts the heel
      for (const side of ['l', 'r'] as const) {
        const dorsi = solved.angles[side]!.leg!.dorsi!
        const over = dorsi - (t.dorsi - 0.5) * deg
        if (contact[side] && over > 0.002 && goals[side].pitch > -55 * deg) {
          const s = this.feet[side].current
          goals[side] = planted(this.foot, s.x, s.y, s.z, s.yaw, Math.min(0, goals[side].pitch) - Math.min(8 * deg, over * 1.4))
          this.feet[side].goal = goals[side]
          lifted = true
        }
      }
      if (!drop && !lifted && !raise) break
      position[1] += Math.min(raise, 0.05)
      this.sag -= Math.min(raise, 0.05)
      position[1] -= Math.min(drop, 0.05)
      this.sag = Math.min(0.12, this.sag + Math.min(drop, 0.05))
      solved = run()
    }
    this.angles = solved.angles
    for (const side of ['l', 'r'] as const) {
      const at = solved.world.position[bone(`foot_${side}`)]
      this.answer.missed[side] = Math.hypot(...sub(at, goals[side].ankle))
      // a foot goes on from where it is, not from where it was wanted
      if (this.answer.missed[side] > 0.0015) this.feet[side].goal = { ...goals[side], ankle: [...at] }
    }
    this.answer.arrived = this.standing && Math.abs(wrap(this.goal.heading - this.heading)) < 4 * deg
    const com = centreOfMass(this.rig, solved.world)
    const at = solved.world.position[bone('pelvis')]
    // how the pelvis sits against the centre of mass, for the next moment's plan
    this.offset = [at[0] - com[0], at[2] - com[2]]
    this.frame = {
      ...solved,
      time: this.time,
      feet: { l: goals.l, r: goals.r },
      contact: { l: contact.l, r: contact.r },
      phase: { l: phases.l.phase, r: phases.r.phase },
      step: { l: this.feet.l.next ?? this.feet.l.current, r: this.feet.r.next ?? this.feet.r.current },
      com,
      cop: [...this.cop],
      speed,
      heading,
      breath: this.ask.breath ? breath : 0,
      state: m.state,
    }
    return this.frame
  }

  /** The highest the pelvis can be for the leg to reach a step that is still to land. */
  private reachAt(to: Step, stance: number): number {
    const left = to.strike - this.time
    const q = localRotations(this.rig.measures, { pelvis: this.pelvisNow })[bone('pelvis')]
    const o = rotate(q, sub(this.rig.rest[bone(`thigh_${to.side}`)], this.rig.rest[bone('pelvis')]))
    const on = planted(this.foot, to.x, to.y, to.z, to.yaw, this.stancePitch(to, undefined, 0, stance))
    const flat = Math.hypot(on.ankle[0] - (this.com[0] + this.velocity[0] * left + this.offset[0] + o[0]), on.ankle[2] - (this.com[1] + this.velocity[1] * left + this.offset[1] + o[2]))
    const longest = this.legLength(3 * deg)
    return on.ankle[1] + Math.sqrt(Math.max(longest * longest - flat * flat, 0.3)) - o[1]
  }

  private verticalMotion(dt: number, goals: Record<Side, FootGoal>, contact: Record<Side, boolean>, phases: Record<Side, { phase: number; stance: number }>, running: boolean, crouch: number) {
    const before = this.pelvisY, beforeV = this.pelvisVy
    const t = this.traits
    let model: number
    const pushing = this.pushing()
    // a flight a run has started is ballistic to its end, whatever gait the next foot lands in
    const ballistic = !!(this.arc || this.flight) && (running || !pushing) || running && !!pushing
    if (ballistic) {
      // the last step of a walk into a run is pushed off into the first flight like any other
      const contactStep = pushing
      if (contactStep && (!this.arc || this.arc.step !== contactStep)) {
        const next = this.feet[other(contactStep.side)].next
        const flight = Math.max(0.04, contactStep.kind === 'run' ? contactStep.time - (contactStep.lift - contactStep.strike) : (next?.strike ?? contactStep.lift) - contactStep.lift)
        const bend = legAt(runCycle(this.last.speed), 0).knee
        const d = this.legLength(bend * deg)
        const ahead = (this.last.speed * this.contactTime(this.last)) / 2 - 0.03
        let level = contactStep.y + this.foot.ankle + Math.sqrt(Math.max(d * d - ahead * ahead, 0.3 * d * d)) + (this.rig.rest[bone('pelvis')][1] - this.rig.measures.joints.hip[1]) + SHAPE.runLevel
        // the flight ends at this height: no higher than the leg that lands can reach from there
        if (next) level = Math.min(level, this.reachAt(next, 0.35) + (next.kind === 'run' ? 0.04 : 0))
        const t0 = Math.max(contactStep.strike, this.time - dt)
        this.arc = { step: contactStep, t0, t1: Math.max(contactStep.lift, t0 + 0.08), y0: this.pelvisY + this.pelvisVy * (t0 - this.time), v0: this.pelvisVy, a0: this.flight ? -G : this.pelvisAy, y1: level, v1: (G * flight) / 2, a1: -G }
        this.flight = undefined
      }
      if (contactStep) model = arcAt(this.arc!, this.time).y
      else {
        if (!this.flight) {
          const end = this.arc ? arcAt(this.arc, this.arc.t1) : { y: this.pelvisY, v: this.pelvisVy }
          this.flight = { t0: this.arc ? this.arc.t1 : this.time, y0: end.y, v0: end.v }
          this.arc = undefined
        }
        const u = this.time - this.flight.t0
        model = this.flight.y0 + this.flight.v0 * u - (G * u * u) / 2
        // coming down on a leg that reaches less far than planned, the body is lower by the time it lands
        for (const side of ['l', 'r'] as const) {
          const to = this.feet[side].next
          const left = to ? to.strike - this.time : Infinity
          if (to && left < 0.15) model -= Math.max(0, model - this.reachAt(to, to.kind === 'run' ? 0.35 : 0.62)) * smooth(1 - left / 0.15)
        }
      }
    } else {
      const offset: Vec3 = [0, 0, 0]
      const heights: { y: number; w: number; most: number }[] = []
      for (const side of ['l', 'r'] as const) {
        if (!contact[side]) continue
        const foot = this.feet[side]
        const s = foot.current
        const q = localRotations(this.rig.measures, { pelvis: this.pelvisNow })[bone('pelvis')]
        const o = rotate(q, sub(this.rig.rest[bone(`thigh_${side}`)], this.rig.rest[bone('pelvis')]))
        offset[0] = o[0]; offset[1] = o[1]; offset[2] = o[2]
        const y = this.heightOver(s, foot.next, phases[side].phase, goals[side], offset)
        const flat = Math.hypot(goals[side].ankle[0] - (this.com[0] + this.offset[0] + o[0]), goals[side].ankle[2] - (this.com[1] + this.offset[1] + o[2]))
        const longest = this.longest()
        const most = goals[side].ankle[1] + Math.sqrt(Math.max(longest * longest - flat * flat, 0.3)) - o[1]
        // weight comes onto a new foot over the double support, and leaves the old one as it does
        const mine = s.strike, theirs = this.feet[other(side)].current.strike
        const double = Math.max(0.08, (phases[side].stance - 0.5) * 2 * s.time)
        const w = !contact[other(side)] ? 1 : this.standing ? (this.ask.stand ? this.shareOf(side) ** 2 : 1) : mine > theirs ? smooth((this.time - mine) / double) : 1 - smooth((this.time - theirs) / double)
        // a leg whose load is leaving no longer holds the body down: its heel rises instead
        heights.push({ y, w: w + 1e-4, most: most + (mine < theirs ? (1 - w) * 0.12 : 0) })
      }
      // a foot about to land says in time how high the pelvis can be, so that it does not drop at the strike
      let landing = Infinity
      for (const side of ['l', 'r'] as const) {
        const to = this.feet[side].next
        const left = to ? to.strike - this.time : Infinity
        // somebody standing sinks towards a small step all the while the foot is in the air
        const calm = to?.small && this.standing
        if (!to || contact[side] || left > (calm ? 1 : 0.25) || to.kind === 'run' || to.kind === 'down') continue
        landing = Math.min(landing, this.reachAt(to, 0.62) + (calm ? 0.02 : 0.25) * Math.max(0, left))
      }
      if (heights.length) {
        let sum = 0, total = 0, most = Infinity
        for (const h of heights) {
          sum += h.y * h.w
          total += h.w
          most = Math.min(most, h.most)
        }
        let wanted = sum / total
        // on level ground the pelvis rides the arc of a leg over its foot: lowest with both feet down, highest
        // above one, by as much as the centre of mass of walkers rises (Lencioni 2019)
        const level = !this.standing && this.last.kind === 'walk' && this.feet.l.current.kind === 'walk' && this.feet.r.current.kind === 'walk'
        this.level = follow(this.arcShare, level ? 1 : 0, 8, dt)
        if (this.level > 0.001) {
          const speed = Math.hypot(this.velocity[0], this.velocity[1])
          const full = Math.max(this.feet.l.current.gait, this.feet.r.current.gait, this.last.gait)
          const rise = comRise(speed) * SHAPE.rise * (t.leg / 0.88) * full
          const mid = this.foot.ankle + this.legLength(Math.max(t.softKnee, SHAPE.midKnee) * deg) + (this.rig.rest[bone('pelvis')][1] - this.rig.measures.joints.hip[1])
          const floor = (this.feet.l.current.y + this.feet.r.current.y) / 2
          const arc = floor + mid - (rise * (1 + Math.cos(TAU * 2 * (phases.l.phase - SHAPE.low)))) / 2
          wanted = mix(wanted, arc, this.level)
        }
        const carried = this.floorLevel()
        const onStairs = carried.moving || Math.abs(this.feet.l.current.y - this.feet.r.current.y) > 0.03
        const share = this.smoothed('stairs', onStairs ? 1 : 0, 9, dt)
        if (share > 0.001) {
          const mid = this.foot.ankle + this.legLength(Math.max(t.softKnee, this.last.kind === 'down' ? SHAPE.downKnee : SHAPE.upKnee) * deg) + (this.rig.rest[bone('pelvis')][1] - this.rig.measures.joints.hip[1])
          wanted = mix(wanted, carried.y + mid, share)
        }
        // smooth minimum, 8 mm wide: no leg is asked to be longer than straight
        most = Math.min(most, landing)
        const k = clamp(0.5 + (most - wanted) / 0.016, 0, 1)
        this.heightGeom = most * (1 - k) + wanted * k - 0.008 * k * (1 - k)
        // on a leg nearly straight, two millimetres of that softness are five degrees of knee: it comes with moving
        this.heightGeom = mix(Math.min(wanted, most), this.heightGeom, this.standing ? 0 : this.move.x)
      }
      const down = crouch * t.leg * 0.56
      // back from a flight the height goes on from where the body is
      if (this.source === 'run') this.height = { x: before, v: clamp(beforeV, -0.6, 0.6) }
      // the mass of the body does not follow corners
      if (dt > 0) follow(this.height, this.heightGeom - down, this.standing ? 14 : 26, dt)
      else this.height.x = this.heightGeom - down
      model = this.height.x + (this.standing ? 0 : this.height.v * (2 / 26) * this.move.x)
      this.arc = undefined
      this.flight = undefined
    }
    // when the model of height changes, the difference fades away instead of jumping
    const source = ballistic ? 'run' : 'walk'
    if (this.source && this.source !== source) {
      this.carried = { e: before + beforeV * dt - model, v: 0 }
      this.carried.v = beforeV - (model - before) / Math.max(dt, 1e-3)
      this.carried.v = clamp(this.carried.v, -0.6, 0.6)
    }
    this.source = source
    if (dt > 0) {
      const w = 11
      const k = this.carried.v + w * this.carried.e
      const decay = Math.exp(-w * dt)
      this.carried = { e: (this.carried.e + k * dt) * decay, v: (this.carried.v - w * k * dt) * decay }
    }
    this.pelvisY = model + this.carried.e
    if (dt > 0) {
      this.pelvisVy = (this.pelvisY - before) / dt
      this.pelvisAy = clamp((this.pelvisVy - beforeV) / dt, -G, 25)
    }
  }

  private source?: string
  private ramps: { strike: number; time: number; rise: number }[] = []
  private sag = 0
  private massHeight = 1
  private arcShare = spring()
  private level = 0

  private armGoals(dt: number, speed: number, walkness: number, running: boolean, crouch: number, breath: number, chest: number, trunk: { pitch: number; roll: number }): { l: ArmGoal; r: ArmGoal } {
    const t = this.traits
    const m = this.rig.measures
    const thigh = (side: Side) => (this.angles?.[side]?.leg?.flex ?? 0) - this.pelvisNow.tilt
    const runness = this.smoothed('runness', running ? 1 : 0, 6, dt)
    // arms hang clear of hips and belly
    const wide = Math.max(m.breadth.hip / 2, m.breadth.waist / 2) + 0.035 - m.joints.shoulder[0]
    const swings = Math.max(7 * deg, Math.asin(clamp(wide / (m.length.upperArm + m.length.forearm), 0, 0.6)) + 3 * deg)
    // standing they lie against shirt and trousers, which are widest a little below the elbow, and more to the side the hips have gone to under the shoulders
    const under = hipsUnder(this.frame?.world.position ?? this.rig.rest), aside = this.smoothed('hipsAside', under.hips, 5, dt), arm = m.girth.forearm / TAU
    // A longer hand curls further around the trouser leg as the wrist comes to rest.
    const curled = Math.max(CURLED, 0.56 * m.length.hand)
    const opens = (s: Side) => Math.max(
      ...(['waist', 'hip'] as const).map((n) => Math.atan((m.breadth[n] / 2 + DRESSED + arm - m.joints.shoulder[0] + signOf(s) * aside) / (WIDEST[n] * m.length.upperArm))),
      Math.atan((this.smoothed(`thighOut_${s}`, under[s], 5, dt) + m.girth.thigh / TAU + curled) / (m.length.upperArm + m.length.forearm + m.length.hand / 2)),
    )
    const clears = Object.fromEntries((['l', 'r'] as const).map((s) => [s, mix(Math.max(5 * deg, opens(s)), swings, Math.max(walkness, crouch))])) as Record<Side, number>
    const out = {} as { l: ArmGoal; r: ArmGoal }
    const { rest } = this.ask
    const resting = this.eased('rest', rest && 1, 3, dt)
    // arms hang plumb whatever the trunk does, a little late
    const plumb = resting === undefined ? trunk : { pitch: this.smoothed('plumbPitch', trunk.pitch, 5, dt), roll: this.smoothed('plumbRoll', trunk.roll, 5, dt) }
    // and trail behind when the body turns
    const swing = this.ask.turn?.arms ?? 1, twist = this.springs.get('chestLead')?.x ?? 0
    const trail = resting === undefined ? 0 : this.smoothed('trail', this.springs.get('heading')!.v + (this.springs.get('chestLead')?.v ?? 0), 7, dt)
    for (const side of ['l', 'r'] as const) {
      const clear = clears[side]
      // each arm swings with the leg of the other side
      const climbing = this.last.kind === 'up' || this.last.kind === 'down' ? 1 : 0
      const drive = clamp((thigh(other(side)) - thigh(side)) / (running ? 48 * deg : 42 * deg), -1, 1)
      const amplitude = (mix(t.armSwing * clamp(0.3 + 0.55 * speed, 0.3, 1.3), 84 * t.agility, runness) / 2) * deg
      const flex = this.smoothed(`sh_${side}`, (mix(-3, 6, runness) * deg + drive * amplitude) * Math.max(walkness, 0.7 * climbing * (this.standing ? 0 : 1)), mix(17, 32, runness), dt)
      const swingSpeed = this.springs.get(`sh_${side}`)!.v
      // the elbow is loose: it bends more as the arm comes forward, and late
      // running, the elbow closes as the hand comes up in front and opens as it goes back
      const elbowTarget = mix(13 + 5 * walkness, 82, runness) * deg + mix(Math.max(0, flex) * 0.9, flex * 0.6, runness) + swingSpeed * 0.035
      const elbow = this.smoothed(`el_${side}`, elbowTarget, 13, dt)
      const wrist = this.smoothed(`wr_${side}`, -swingSpeed * 0.09 + 3 * deg, 10, dt)
      const reaching = crouch * (1 - smooth((crouch - 0.75) / 0.2))
      out[side] = {
        flex: mix(flex, 55 * deg, reaching) - this.lean.x * 0.55 * runness + crouch * smooth((crouch - 0.75) / 0.2) * 55 * deg,
        abd: clear + runness * 10 * deg + crouch * 8 * deg,
        rot: mix(4, 14, runness) * deg,
        elbow: clamp(mix(elbow, 25 * deg, crouch), 0, 2.4),
        wrist,
        fist: mix(0.22, 0.45, runness) * (1 - crouch * 0.8),
        shrug: (breath * 0.012 + 0.02 * this.pelvisNow.list * signOf(side) * -3) * 1,
      }
      if (resting !== undefined) {
        const share = resting * (1 - walkness) * (1 - crouch)
        // while the legs step the hands keep clear of the thighs
        const named = rest?.[side] ?? { kind: 'side', loose: 0.5 }
        const steady = this.standing && this.freeing !== side
        const wanted = restAngles(steady ? named : { ...named, kind: 'side' }, steady ? clear : swings * 1.5)
        // a hand goes with the thigh beside it, forward on the front of it and out along its side
        const beside = this.angles?.[side]?.leg
        if (named.kind === 'front' && steady) wanted.flex += 0.8 * clamp(beside?.flex ?? 0, 0, 30 * deg)
        wanted.abd += 0.35 * clamp((beside?.abd ?? 0) - 6 * deg, 0, 15 * deg)
        for (const key of Object.keys(wanted) as (keyof typeof wanted)[]) {
          const plain = this.smoothed(`rest_${side}_${key}`, wanted[key], HAND_KEYS.has(key) ? 1.6 : steady ? 3 : 8, dt)
          const hung = key === 'flex' ? plain + plumb.pitch + signOf(side) * (trail * 0.085 * swing - twist * 0.25) : key === 'abd' ? plain - signOf(side) * plumb.roll + Math.abs(trail) * 0.025 * swing : key === 'elbow' ? plain + Math.abs(trail) * 0.05 * swing : plain
          // the hand stays this person's own while they walk; only the wrist goes on giving to the swing
          if (HAND_KEYS.has(key)) out[side][key] = mix(out[side][key] ?? 0, hung + (key === 'wrist' ? wrist * walkness : 0), resting * (1 - runness) * (1 - crouch))
          else out[side][key] = mix(out[side][key] ?? 0, hung, share)
        }
      }
      // deep enough, the hands go down to the floor in front of the feet
      const floorward = smooth((crouch - 0.85) / 0.12)
      if (floorward > 0) {
        const y = (this.feet.l.current.y + this.feet.r.current.y) / 2
        const f = [Math.sin(chest), Math.cos(chest)]
        const ankle = this.feet[side].current
        // outside the knees, so that no arm crosses a thigh
        const out_ = 0.21 * m.stature / 1.75
        out[side].reach = [ankle.x + f[0] * 0.28 + f[1] * signOf(side) * out_, y + m.length.hand * 0.75, ankle.z + f[1] * 0.28 - f[0] * signOf(side) * out_]
        out[side].weight = floorward
      }
    }
    return out
  }

  /** Heel, ball and toe of both posed feet. */
  soles(frame: Frame = this.frame) {
    return { l: sole(this.rig, frame.world, 'l'), r: sole(this.rig, frame.world, 'r') }
  }

  ground(x: number, z: number) {
    return this.base + ground(this.flights, x, z)
  }
}

/** The closest point of the convex hull of `points` to `p`, or `p` itself when inside. */
export function clampToHull(p: [number, number], points: [number, number][]): [number, number] {
  const hull = convexHull(points)
  let inside = true
  let best: [number, number] = p, far = Infinity
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length]
    const ex = b[0] - a[0], ez = b[1] - a[1]
    if (ex * (p[1] - a[1]) - ez * (p[0] - a[0]) < 0) inside = false
    const u = clamp(((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1)
    const q: [number, number] = [a[0] + ex * u, a[1] + ez * u]
    const d = Math.hypot(p[0] - q[0], p[1] - q[1])
    if (d < far) (far = d), (best = q)
  }
  return inside ? p : best
}

export function convexHull(points: [number, number][]): [number, number][] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const turn = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: [number, number][]) => {
    const out: [number, number][] = []
    for (const p of list) {
      while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop()
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...half(sorted), ...half(sorted.reverse())]
}
