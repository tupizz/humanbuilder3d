/**
 * Road C: what happens once - a first step, a stop from a walk, a stop from a run - is a short real piece, made to fit
 * this body, this speed, this foot and this place on the floor. Between the pieces the learned gait goes on (learned.ts),
 * and at the end somebody stands at ease as `atEase` says.
 *
 * Gait, piece and rest are three sources that say the same things: where hips, trunk, head and arms are and where the
 * feet stand. One place turns that into a pose (`pose`). When the source changes, what the body did less what the new
 * source says dies away, place and speed; a planted foot stays where it is until it is lifted.
 */
import { localRotations, type Angles, type Arm } from '../../body/joints.ts'
import type { World } from '../../body/pose.ts'
import { mul, rotate, ry, rz } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import { clamp, mix, type Person } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import type { Ask, Told } from '../ask.ts'
import { footShape, goalSole, planted, sole, type FootShape } from '../feet.ts'
import { STARTS, type Command, type Frame, type Mover } from '../mover.ts'
import { centreOfMass, solve, type ArmGoal, type FootGoal, type Rig, type Solved } from '../solver.ts'
import { ground, type Flight } from '../terrain.ts'
import { SHIFTS } from './clasp.ts'
import { checked, type Worn } from '../worn.ts'
import type { Acting, Thing } from './acting.ts'
import { done, type Work } from './work.ts'
import { Clearance } from './clear.ts'
import type { Doer, Doing } from './doing.ts'
import type { Laden } from './laden.ts'
import type { Shouldered } from './shoulder.ts'
import type { Handed } from './handed.ts'
import { drawOf } from './gait.ts'
import { FIT, Learned } from './learned.ts'
import { borne, FREE, LIFTS, shorter, type Lifts } from './load.ts'
import { deg, follow, G, heelLift, lower, other, SIDES, smooth, stretch, SWUNG, within, wrap, type Side } from './legs.ts'
import type { Known } from './known.ts'
import { ARM, BEND, Piece, pin, Playing, put, settle, type Body, type Kind, type Look, type Place, type Recorded, type Source, type Stand } from './piece.ts'

/** The gait, carried to where it goes on. */
class Walking implements Source {
  readonly gait: Learned
  at: Place
  private readonly read: (angles: Angles, world: World) => Body
  constructor(gait: Learned, read: Walking['read'], at: Place = { x: 0, y: 0, z: 0, heading: 0 }) {
    this.gait = gait
    this.read = read
    this.at = at
  }
  advance(dt: number, ask?: Ask) {
    this.gait.advance(dt, ask)
  }
  get home() {
    return !this.at.x && !this.at.y && !this.at.z && !this.at.heading
  }
  /** a point of the world as the gait sees it */
  into(x: number, z: number): [number, number] {
    const o = this.at, c = Math.cos(o.heading), s = Math.sin(o.heading), a = x - o.x, b = z - o.z
    return [a * c - b * s, a * s + b * c]
  }
  /** Tells the gait the stairs of the world. */
  among(flights: readonly Flight[]) {
    const { mover } = this.gait
    mover.base = -this.at.y
    mover.flights.length = 0
    for (const f of flights) { const [x, z] = this.into(f.x, f.z); mover.flights.push({ ...f, x, z, heading: f.heading - this.at.heading }) }
    return this
  }
  /** The stairs an order to the gait put into the world. */
  added(known: number): Flight[] {
    return this.gait.mover.flights.slice(known).map((f) => { const [x, z] = put(this.at, f.x, f.z); return { ...f, x, z, heading: f.heading + this.at.heading } })
  }
  /** the frame of the gait where it is in the world */
  frame(): Frame {
    const f = this.gait.current, o = this.at
    if (this.home) return f
    const q = ry(o.heading), move = (p: Vec3): Vec3 => { const [x, z] = put(o, p[0], p[2]); return [x, p[1] + o.y, z] }
    const goal = (g: FootGoal): FootGoal => ({ ...g, ankle: move(g.ankle), yaw: g.yaw + o.heading })
    const step = (s: Frame['step']['l']) => { const [x, z] = put(o, s.x, s.z), [cx, cz] = put(o, s.cx, s.cz); return { ...s, x, z, cx, cz, y: s.y + o.y, yaw: s.yaw + o.heading, heading: s.heading + o.heading } }
    const angles: Angles = { ...f.angles, pelvis: { ...f.angles.pelvis, turn: f.angles.pelvis!.turn! + o.heading } }
    const world = { position: f.world.position.map(move), rotation: f.world.rotation.map((r) => mul(q, r)) }
    const rotations = [...f.pose.rotations], root = bone('pelvis')
    rotations[root] = mul(q, rotations[root])
    const now = f.world.position[root], to = world.position[root], t = f.pose.translation
    return { ...f, angles, world, pose: { rotations, translation: [t[0] + to[0] - now[0], t[1] + o.y, t[2] + to[2] - now[2]] }, feet: { l: goal(f.feet.l), r: goal(f.feet.r) }, step: { l: step(f.step.l), r: step(f.step.r) }, com: move(f.com), cop: put(o, ...f.cop), heading: f.heading + o.heading }
  }
  look(): Look {
    const f = this.frame(), feet = {} as Look['feet']
    for (const s of SIDES) feet[s] = { stand: f.contact[s] ? f.step[s] : undefined, goal: f.feet[s], left: f.contact[s] ? 0 : Math.max(0, f.step[s].strike - this.gait.time) }
    return { body: this.read(f.angles, f.world), feet, state: f.state, still: f.state === 'stand' || f.state === 'crouch' ? 1 : 0 }
  }
}

/** how much faster than recorded one step still stops a walk */
const QUICK = 1.5
/** The first two steps against those of the walk they lead to. The five recorded took a whole one at once, two of them deep into the knees, their
 *  trunk 10 to 13 degrees ahead and their arms still. On our longer legs that was a lunge: seen beside a softer start without names, it lost
 *  every time. So these steps, `BOWED` and the swing of the arms are judged by eye, against five recordings. */
const FIRST = 0.72, SECOND = 0.92
/** and in so much less time: a shorter step is a quicker one */
const HASTE = 1.08
/** how far to either side of its way the feet of a recorded stop may come down, metres */
const FEET = 0.25
/** how far ahead of a foot in the air an edge is looked for while the walk is not alone, metres, and how steeply it rises to it */
const EDGE = Array.from({ length: 21 }, (_, k) => k / 100), STEEP = 0.9
/** what somebody says who is to take or to put down something on a flight of stairs, or beside one */
const STEPS = 'nobody can take or put down something on the stairs: go on to level floor first'
/** to a place nearer than this nobody sets off with a recorded start, which is longer than the way, metres */
const NEAR = 3.5
/** somebody told to stop puts the foot that is in the air down nearer, as if walking this much slower */
const BRAKE = 0.8
/** how much of the recorded bow of the trunk is left in the first steps */
const BOWED = 0.35
/** how much deeper than in the walk the first steps may go into the knees, shares of the leg */
const DEEPER = 0.006
/** how far into a recorded stop a runner may come in at most, seconds */
const LATE = 0.12
/** how much less the hips of a runner who stops sink than those of the one recorded: to a critic they were about to sit down */
const LESS = 0.3
/** and the leg that lands has caught their fall within so long, seconds */
const CATCHES = 0.25
/** A foot that lands later than this after the order to stop comes down nearer and the other one beside it, seconds; one that is about to land
 *  lands, and one more step follows. The step before the last is at most `LAST` long, shares of the leg. */
const SOON = 0.25, LAST = 0.55
/** and from then on its way becomes that of the recording within so long, seconds */
const SETTLES = 0.6
/** a first step begins this long before its foot leaves the floor, seconds: people lean before they step */
const LEAN = 0.26

/** below this nobody needs a recorded stop: somebody turning on the spot, or as good as there, metres a second */
const SLOW = 0.4

/** how much shorter the leg of somebody laden is taken to be before it lands, shares of the leg */
const SOONER = 0.01

/** how much too bent the knees of the archive are */
const TOO_BENT = 16 * deg

interface Held { goal: FootGoal; down: boolean; /** ours less the source's: where it stands, or its path */ fix: { p: Vec3; yaw: number; pitch: number; toes: number }; rate: Vec3; slow?: Vec3; /** how fast its ankle moves, metres a second */ goes?: Vec3; t: number; /** it is in the air of a run, to the end of that step */ runs?: boolean; /** how far behind the place it was meant for its leg leaves it */ short?: Vec3; source: FootGoal }

/** Learned gaits, with real pieces for what happens once. */
/** What became of something that was asked for: a refusal says why. */
export interface Wish { state: 'thinks' | 'goes' | /** it is where it was to go, in the hands or on the floor */ 'done' | 'refused' | 'dropped'; error?: Error }
const refuse = (wish: Wish, e: unknown) => { wish.state = 'refused'; wish.error = e as Error }
/** how much of it is worked out in each tick, in bodies posed: about 2 ms on a busy Mac */
const EACH = 72
/** the first ticks do less of it, as long as the browser has not seen this code often enough to be quick at it */
const EASES = 7

export class People {
  readonly rig: Rig
  time = 0
  /** the stairs of the world */
  readonly flights: Flight[] = []
  private readonly person: Person
  private readonly known: Known
  private readonly draw: number[]
  private readonly shape: FootShape
  private readonly leg: number
  private readonly hips: Vec3
  private walking: Walking
  private source: Source
  /** a gait that is brought to its full stride while the first steps are played */
  private spare?: { gait: Learned; seen: boolean; ready: boolean; foot: Side }
  private waiting = false
  /** how long a foot of the walk has been in the air, seconds */
  private aloft = 0
  private readonly later: Command[] = []
  private count = 0
  /** time since the source changed, what is left of the change, and whether the pose has to be solved here */
  private t = 0
  private left: Body = {}
  private rate: Body = {}
  private fades = 0
  /** whether the leg that lands catches the fall of a flight */
  private caught = false
  /** when the foot lands that somebody told to stop puts down nearer: their body goes on as it was until then */
  private lands = 0
  private own = false
  private body: Body
  private bodyWas: Body
  private feet!: Record<Side, Held>
  private frame: Frame
  private before: Frame
  private sag = 0
  /** where the hips were asked to be a tick ago */
  private hipsAt?: Vec3
  /** how far the flight of a run took the body from where the recording has it, how fast that changes, and how fast its mass goes: aside, up and ahead */
  private fall = { e: [0, 0, 0], v: [0, 0, 0], goes: [0, 0, 0] }
  /** as in the gait: 1 for the legs of somebody standing */
  private readonly straight = { x: 1, v: 0 }
  private readonly clear: Clearance
  /** whose hand is on something, or on its way there: the arm is told as it is posed then */
  private readonly holds: Record<Side, boolean> = { l: false, r: false }
  private fromKnees?: Frame['pose']
  private worn?: Worn
  /** this person at ease, standing at the origin */
  private readonly ease: { body: Body; feet: Record<Side, Stand>; free: Side }
  /** the most this person lifts, for whoever uses the library to change */
  lifts: Lifts = { ...LIFTS }
  /** for trying one piece on purpose: its number among those of its kind and its bend */
  only?: { kind?: Kind; piece?: number; bend?: number }

  /** `mover` is somebody who already stands there. */
  constructor(rig: Rig, person: Person, known: Known, draw: number[] = drawOf(1), mover?: Mover) {
    this.rig = rig
    this.person = person
    this.known = known
    this.draw = draw
    this.clear = new Clearance(rig)
    this.shape = footShape(rig.measures)
    const gait = new Learned(rig, person, known.curves, draw, mover)
    this.time = gait.time
    this.leg = gait.leg
    this.hips = gait.hips
    this.source = this.walking = new Walking(gait, (a, w) => this.read(a, w))
    this.frame = this.before = gait.current
    this.count = Math.abs(Math.round((draw[1] ?? 0) * 40))
    this.body = this.bodyWas = this.read(this.frame.angles, this.frame.world)
    this.ease = this.restOf()
  }
  get gait() {
    return this.walking.gait
  }
  get current() {
    return this.frame
  }
  get traits() {
    return this.gait.mover.traits
  }
  get runSpeed() {
    return this.gait.mover.runSpeed
  }
  /** What this person wears; whoever is down in a crouch heeds it the next time. */
  wear(worn?: Worn) {
    this.worn = checked(worn)
  }
  /** What became of the last `ask`. */
  get told(): Told {
    return this.gait.mover.told
  }
  ground(x: number, z: number) {
    return ground(this.flights, x, z)
  }
  /** The height of what a foot stands on with its ankle there, told by the middle of its sole: on a tread the ankle may be out past the edge. */
  private bears(x: number, z: number, yaw: number) {
    const mid = this.shape.ball / 2
    return this.ground(x + mid * Math.sin(yaw), z + mid * Math.cos(yaw))
  }
  /** Heel, ball and toe of both posed feet. */
  soles(frame: Frame = this.frame) {
    return { l: sole(this.rig, frame.world, 'l'), r: sole(this.rig, frame.world, 'r') }
  }
  /** no stairs for so many metres ahead, or the way told, nor so far to either side of it */
  private clearFor(far: number, heading = this.frame.heading, aside = 0) {
    const { com } = this.frame, y = this.level(), sin = Math.sin(heading), cos = Math.cos(heading)
    for (const by of aside ? [-aside, 0, aside] : [0]) for (let d = 0; d <= far; d += 0.1) if (Math.abs(this.ground(com[0] + sin * d + cos * by, com[2] + cos * d - sin * by) - y) > 1e-6) return false
    return true
  }

  /** whether both feet have left the stairs behind them, soles and all: a recorded stop knows nothing of the edge under one of them */
  private off() {
    const soles = this.soles(), y = Math.min(this.frame.step.l.y, this.frame.step.r.y)
    return !this.flights.length || SIDES.every((s) => Object.values(soles[s]).every(([x, , z]) => Math.abs(this.ground(x, z) - y) < 1e-6))
  }

  /** Whether the floor is level where a foot or a thing may come to lie while somebody goes down for it. */
  private get flat() {
    const { com, heading, state } = this.frame, y = this.level(), s = Math.sin(heading), c = Math.cos(heading)
    if (state === 'up' || state === 'down') return false
    for (const ahead of [-0.5, -0.25, 0, 0.25, 0.5, 0.75]) for (const aside of [-0.25, 0.25]) if (Math.abs(this.ground(com[0] + s * ahead + c * aside, com[2] + c * ahead - s * aside) - y) > 1e-6) return false
    return true
  }

  /** A promise only when curves have to come first; it rejects when they cannot be had, and then nothing changes. */
  command(c: Command): Promise<void> | undefined {
    const full = (this.laden && !this.one) || (this.source instanceof Playing && this.source.boxed)
    if (this.one && c.action === 'crouch') throw new Error('nobody can crouch with something in one hand: put it down first')
    if (full && c.action !== 'walk' && c.action !== 'turn' && c.action !== 'stop') throw new Error(`nobody can ${c.action === 'stairs' ? 'take the stairs' : c.action} with both hands full: put the box down first`)
    // from somewhat above two metres a second on people run, and with a box nobody does
    if (full && c.action === 'walk' && c.speed !== undefined) c = { ...c, speed: Math.min(c.speed, this.runSpeed) }
    if (c.action !== 'turn') (this.wanted = undefined), this.leaves()
    const load = c.action === 'stairs' ? this.known.need('stairs') : c.action === 'crouch' ? this.known.need('acts') : undefined
    if (!load) return void this.order(c)
    // whoever asks for something else meanwhile gets that
    this.wanted = c
    const mine = () => this.wanted === c && !(this.wanted = undefined)
    return load.then(() => { if (mine()) this.order(c) }, (why) => { if (mine()) throw why })
  }
  /** Something that is asked of whoever is on their way: it begins once they stand. */
  private first?: { is: Wish; begin(): void }
  private leaves() {
    if (this.first) this.first.is.state = 'dropped'
    this.first = undefined
  }
  /** what is being done about the last thing that was asked for, and when that is through */
  private does?: { is: Wish; through(): boolean }
  /** what is in the hands, or on its way there or to the floor */
  get has(): Thing | undefined {
    const { acting } = this
    // on its way to a shoulder it is in the hands long before it lies there
    return this.laden?.thing ?? (acting && !(acting.sinks && acting.over) ? acting.thing : undefined)
  }
  /** an order whose curves are on the way */
  private wanted?: Command

  private order(c: Command) {
    // whoever stops to set a box down is at it already
    if (this.lowers && (this.low || this.wish) && c.action === 'stop') return
    if (c.action === 'walk' || c.action === 'turn') this.stays()
    if (this.wish) this.wish.is.state = 'dropped'
    this.wish = this.low = undefined
    const { acting } = this
    // whoever is told to stop meanwhile stays once they are up
    if (acting && c.action === 'stop') this.later.splice(0)
    if (acting?.boxed) {
      if (c.action !== 'walk' && c.action !== 'turn') return
      // a box is held before the belly or lies on the shoulder by the time whoever has it sets off or turns
      if (!acting.laden) return void this.later.splice(0, Infinity, ...this.later.filter((q) => c.action === 'turn' && q.action !== 'turn'), c)
      this.takes(acting)
    } else if (acting) {
      // up first, then whatever comes next
      if (c.action === 'crouch' && acting.hold) return
      acting.hold = false
      if (c.action === 'stop') return
    } else if (c.action === 'crouch' && this.landed && this.known.Doing) {
      this.waiting = false
      this.prepare('crouch', undefined, false, c.depth).hold = true
      return void this.act()
    }
    const still = this.standing || !!this.laden && !!acting, plays = this.source !== this.walking, { state } = this.frame
    // the newest wish takes the place of one that still waits, unless it only says which way
    if (c.action !== 'turn') this.later.splice(0, Infinity, ...this.later.filter((q) => q.action === 'turn' && this.spare))
    const later = () => { if (c.action === 'turn') this.later.splice(0, Infinity, ...this.later.filter((q) => q.action !== 'turn')); this.later.push(c) }
    if (this.spare || (plays && !still)) return void (this.spare || c.action !== 'stop' ? later() : 0)
    // who is about to stop does that first and turns on the spot
    if (this.waiting && c.action === 'turn') return later()
    this.waiting = false
    if (still) {
      if (c.action === 'stop' && plays) return
      // a recorded start goes ahead first and then round in a bend: with stairs on their way they turn on the spot instead
      if (c.action === 'walk' && !(c.far !== undefined && c.far < NEAR) && this.clearFor(STARTS) && this.clearFor(STARTS, c.heading)) return this.setOff(c)
      if (plays) this.fresh()
      return this.pass(c)
    }
    const rests = c.action === 'stop' || c.action === 'crouch'
    if (state === 'crouch' && !rests && c.action !== 'turn') {
      // up first, then off
      this.pass({ action: 'stop' })
      this.later.push(c)
    } else if (rests && (state === 'walk' || state === 'run') && this.frame.speed > SLOW && this.clearFor(state === 'run' ? 4 : 2.2, undefined, FEET)) {
      this.waiting = true
      if (state === 'walk' && c.action === 'stop') this.pass({ action: 'walk', speed: this.frame.speed * BRAKE })
      if (c.action === 'crouch') this.later.push(c)
    } else this.pass(c)
  }
  /** Crouching, or with something in the hands. */
  private get acting() {
    return this.source instanceof Playing && this.source.hold !== undefined ? this.source : undefined
  }
  /** What one hand has, of somebody who goes about or has just taken it. */
  private get one() {
    return !!this.laden && 'grasp' in this.laden
  }
  /** Whoever has taken something with one hand and stands has it from now on, whatever they do. */
  private keeps() {
    const { acting } = this, has = acting?.single
    if (!has || !acting?.laden) return
    const laden = (this.laden = this.doing!.hands(acting.thing!, has.grasp, this.ease.body, has.off, this.facing(), has.held))
    // a hand that is still on its way to where it hangs goes on from where it is
    if (this.holds[has.grasp.side]) this.clear.off(has.grasp.side, this.body, this.bodyWas, 1 / 60)
    this.body = laden.bare(this.body)
    this.bodyWas = laden.bare(this.bodyWas)
  }
  /** Sets down the box that is in both hands, before the feet; somebody who walks stops first. */
  putDown(): Wish {
    const { acting, does } = this
    // it is on its way there: said twice it is done once
    if (acting?.sinks && !acting.over && does) {
      // and it takes the place of what was to come after it
      this.later.splice(0)
      this.wanted = undefined
      this.leaves()
      return does.is
    }
    const is: Wish = { state: 'thinks' }
    if (!this.has) refuse(is, new Error('nobody can put down what they do not have'))
    else if (!this.flat) refuse(is, new Error(STEPS))
    else return this.moves('floor')
    return is
  }
  /** Takes what is in both hands somewhere else; somebody who walks stops first. */
  private moves(to: 'floor' | Side): Wish {
    if (this.aims) this.aims.is.state = 'dropped'
    if (this.wish) this.wish.is.state = 'dropped'
    this.wish = this.low = undefined
    this.later.splice(0)
    const { is } = (this.aims = { to, is: { state: 'thinks' } as Wish })
    this.laden?.ready(true)
    if (this.laden && !this.standing) this.order({ action: 'stop' })
    return is
  }
  /** Leaves it where it is after all. */
  private stays() {
    if (this.aims) this.aims.is.state = 'dropped'
    this.aims = undefined
    this.laden?.ready(false)
  }
  /** where what is in both hands is about to go */
  private aims?: { to: 'floor' | Side; is: Wish }
  private get lowers() {
    return !!this.aims
  }
  /** the recording they lifted by: they put down by the same one, which has room for what is in their hands */
  private by?: Recorded
  /** and how, once that is worked out */
  private low?: Acting
  /** Works out how, a little in each tick, from the last steps on: where the feet will be is known then. It begins once they are there, and the hands as well. */
  private lower() {
    if (this.acting?.laden && this.acting.single) this.fresh()
    if (this.aims!.to !== 'floor' && this.acting && !this.laden) {
      // the hands go back to where they took it from: who still stands there from the lift comes to rest first
      if (!this.acting.over) return false
      this.takes(this.acting)
      this.fresh()
      this.laden!.ready(true)
    }
    const { laden, acting } = this
    if (laden ? !this.landed && !this.stopping : !acting?.laden || acting.moved < SHIFTS.all) return false
    if (!this.low && !this.wish) this.wish = { is: this.aims!.is, sees: this.aims!.to === 'floor', work: this.lowering(), owes: 0, then: (act) => { laden?.reach(act.place); return !!(this.low = act) } }
    if (!this.low || (laden && !(this.landed && laden.still))) return false
    const { is, to } = this.aims!, act = this.low
    // they may have come to stand on a flight of stairs
    if (to === 'floor' && !this.flat) {
      this.stays()
      refuse(is, new Error(STEPS))
      return false
    }
    this.does = { is, through: () => (to === 'floor' ? this.source !== act || act.over : !!this.laden || act.laden) }
    this.aims = undefined
    this.sets(this.low)
    this.low = undefined
    return true
  }
  private lowering() {
    const { laden, acting } = this, { names } = this.known.lib, who = this.doer(!this.landed), thing = (laden?.thing ?? acting?.thing)!, { to } = this.aims!
    if (to !== 'floor') return this.doing!.raises(names, this.by!, who, thing, to)
    return laden && 'grasp' in laden ? this.doing!.lays(names, this.by!, who, thing, laden.grasp.side) : this.doing!.lowers(names, this.by!, who, thing, !!laden, (laden ?? acting)?.lies?.side)
  }
  /** the recorded end of a walk plays: the last footprints are known */
  private get stopping() {
    return this.source instanceof Playing && this.source.piece.kind === 'stop'
  }
  private sets(act: Acting) {
    act.begins()
    // what the load did to the body goes over into what this does for it
    const back = this.laden?.shift(this.frame.com) ?? [0, 0], own = this.laden ? act.borne(this.frame.com) : [0, 0], by = { x: own[0] - back[0], z: own[1] - back[1] }
    if (this.laden) for (const b of [(this.body = this.laden.now(this.body, this.roomy())), (this.bodyWas = this.laden.now(this.bodyWas, this.roomy()))]) (b.x += by.x), (b.z += by.z)
    if (this.laden) act.going(this.laden.goes)
    const lays = !!this.laden && 'grasp' in this.laden
    this.laden = undefined
    this.change(act, 1 / 60, 0, lays)
    return true
  }
  /** what is in the hands of somebody who goes about */
  private laden?: Laden | Shouldered | Handed
  private takes({ thing, moved, lies }: Playing) {
    if (!lies) return void (this.laden = this.doing!.carries(thing!, this.shape, this.middle(this.frame), this.facing(), this.ease.body, this.gait.walk, moved))
    const laden = (this.laden = this.doing!.shoulders(thing!, lies, this.frame))
    this.body = laden.bare(this.body)
    this.bodyWas = laden.bare(this.bodyWas)
  }
  /** the middle of the hip joints of a pose */
  private middle({ world }: Pick<Frame, 'world'>): Vec3 {
    const p = world.position[bone('pelvis')], by = rotate(world.rotation[bone('pelvis')], this.hips)
    return [p[0] + by[0], p[1] + by[1], p[2] + by[2]]
  }
  /** a gait of this person, with what they carry */
  private newGait() {
    const gait = new Learned(this.rig, this.person, this.known.curves, this.draw)
    gait.burden = this.laden?.change ?? FREE
    return gait
  }
  private doing?: Doing
  private next?: Acting
  /** Gets something done standing ready without starting it, so that its thing lies where it will be taken. `known.need('acts')` comes first. */
  prepare(kind: 'crouch' | 'lift' | 'pick', thing?: Thing, up: boolean | Side = false, depth = 1): Acting {
    return (this.next = done(this.works(kind, thing, up, depth)))
  }
  private works(kind: 'crouch' | 'lift' | 'pick', thing: Thing | undefined, up: boolean | Side, depth: number): Work<Acting> {
    const { lib, Doing } = this.known, of = (k: string) => lib.pieces.filter((p) => p.kind === k), lean = (p: Recorded) => { const at = Math.round((p.low ?? 0) / p.step); return p.rows[lib.names.indexOf('tilt')][at] + p.rows[lib.names.indexOf('flex')][at] }
    // a leg behind is for those who trust the other one: from 60 on, or heavy, people keep both feet down and stoop, as the two who bent their backs most for a box
    const both = kind === 'pick' && (this.person.age >= 60 || this.rig.measures.bmi >= 30), all = both ? of('lift').sort((a, b) => lean(b) - lean(a)).slice(0, 2) : of(kind)
    if (!Doing) throw new Error(`nothing is known yet of how people ${kind}`)
    if (this.laden || this.acting?.boxed || this.acting?.single) throw new Error(`nobody can ${kind} with something in their hands: put it down first`)
    this.doing ??= new Doing(this.rig)
    const who = this.doer()
    const first = (this.only?.piece ?? this.count++) % all.length, from = this.only?.piece !== undefined ? [all[first]] : [...all.slice(first), ...all.slice(0, first)]
    if (kind === 'pick') {
      if (!thing) throw new Error('nobody can pick up nothing')
      return this.doing.picks(lib.names, from[0], who, thing, up === 'l' ? 'l' : 'r')
    }
    return this.doing.ready(lib.names, from, who, thing, up === true ? 'r' : up || undefined, depth)
  }
  /** Asks for something to be done as soon as it is worked out, a little in each tick, so that no picture waits for it. Whatever is asked for next takes its place. `up` takes a box on to a shoulder: that one, or the right one; for something light it is the hand that takes it.
   *  A box they have before the belly already goes up from there; somebody on their way stops first. */
  asks(kind: 'crouch' | 'lift' | 'pick', thing?: Thing, up: boolean | Side = false): Wish {
    const is: Wish = { state: 'thinks' }, has = this.laden ?? (this.acting?.boxed ? this.acting : undefined)
    // what is known at once is said before anything is touched: whoever cannot have this goes on with what they do
    try {
      if (kind === 'lift' && up && thing && has?.thing === thing && !has.lies && !this.one) {
        if (this.acting?.sinks) throw new Error('nobody can take up what they are putting down: once it is on the floor they can')
        this.doing!.fits(thing)
        return this.moves(up === true ? 'r' : up)
      }
      if (has || this.acting?.single || this.acting?.sinks) throw new Error(`nobody can ${kind} with something in their hands: put it down first`)
      if (thing) borne(thing.mass, this.rig.measures.weight, this.lifts, kind === 'pick')
      if (thing && this.known.Doing) {
        this.doing ??= new this.known.Doing(this.rig)
        if (kind === 'pick') this.doing.holds(thing)
        else this.doing.lifts(thing, this.lifts, up === true ? 'r' : up || undefined)
      }
      if (thing && !this.flat) throw new Error(STEPS)
      // nobody walks on past the place they were going to while the files are on their way: they stop, and are asked again
      if (thing && !this.known.Doing) {
        this.command({ action: 'stop' })
        return is
      }
    } catch (e) {
      refuse(is, e)
      return is
    }
    if (this.wish) this.wish.is.state = 'dropped'
    this.wish = this.wanted = undefined
    this.leaves()
    try {
      const begin = () => {
        if (thing && !this.flat) throw new Error(STEPS)
        const work = this.works(kind, thing, up, 1), step = work.next(), then = (act: Acting) => { this.next = act; this.does = { is, through: () => !!this.laden || act.laden || (!thing && act.over) || this.source !== act }; return this.act() }
        // what is light is worked out at once
        if (step.done) is.state = then(step.value) ? 'goes' : 'dropped'
        else this.wish = { is, sees: kind !== 'crouch', work, owes: step.value, then }
      }
      if (this.standing && !this.spare) begin()
      else {
        this.later.splice(0)
        this.order({ action: 'stop' })
        this.first = { is, begin }
      }
    } catch (e) { refuse(is, e) }
    return is
  }
  private wish?: { is: Wish; /** they look at it meanwhile */ sees: boolean; work: Work<Acting>; /** bodies already posed that belong to the next tick */ owes: number; /** in this tick */ share?: number; then(act: Acting): boolean }
  private thinks() {
    const { wish } = this
    if (!wish) return
    const share = (wish.share = Math.min(EACH, (wish.share ?? 0) + EASES))
    try {
      for (; wish.owes < share; ) {
        const step = wish.work.next()
        if (!step.done) { wish.owes += step.value; continue }
        this.wish = undefined
        wish.is.state = wish.then(step.value) ? 'goes' : 'dropped'
        return
      }
      wish.owes -= share
    } catch (e) {
      this.wish = undefined
      if (this.lowers) this.stays()
      refuse(wish.is, e)
    }
  }
  private doer(ends = false): Doer {
    return { age: this.person.age, odd: 20 * (this.draw[3] ?? 0), calm: this.draw[9] ?? 0, lead: this.draw[4] ?? 0, prints: this.prints(ends), heading: this.facing(), level: this.level(), walk: this.gait.walk, ease: this.ease, body: this.body, leg: this.leg, shape: this.shape, worn: this.worn, lifts: this.lifts }
  }
  /** Starts what was prepared. */
  act() {
    if (!this.next || !(this.next.piece.kind === 'crouch' ? this.landed : this.standing)) return false
    this.waiting = false
    if (this.next.thing) this.by = this.next.by
    this.change(this.next, 1 / 60)
    this.next = undefined
    return true
  }
  /** An order goes to the gait, and through it to the engine. */
  private pass(c: Command) {
    const known = this.gait.mover.flights.length
    this.gait.command(this.turned(c))
    this.flights.push(...this.walking.added(known))
  }
  /** a heading of the world for a gait that was carried and turned */
  private turned(c: Command): Command {
    return 'heading' in c && c.heading !== undefined ? { ...c, heading: c.heading - this.walking.at.heading } : c
  }
  private get standing() {
    return this.source instanceof Playing ? this.source.quiet : this.frame.state === 'stand' && this.frame.contact.l && this.frame.contact.r
  }

  /** both feet are down for good: people go down out of the end of a stop, without coming to rest first */
  private get landed() {
    return this.standing || (this.source instanceof Playing && this.source.landed)
  }

  /** Advances the movement and returns the pose at the new time. */
  advance(dt: number, ask: Ask = {}): Frame {
    const ticks = Math.ceil(dt * 60 - 1e-6)
    for (let i = 0; i < ticks; i++) this.tick(dt / ticks, ask)
    return this.frame
  }

  private tick(dt: number, ask: Ask) {
    const was = this.source === this.walking ? { ...this.gait.current.contact } : undefined
    this.aloft = was && (!was.l || !was.r) ? this.aloft + dt : 0
    this.time += dt
    // the engine turns the head of whoever stands, and `sight` that of whoever plays something
    this.source.advance(dt, this.source === this.walking ? this.asked(ask, dt) : ask)
    if (this.source !== this.walking) this.turns.x = this.turns.v = 0
    this.t += dt
    this.bodyWas = this.body
    this.before = this.frame
    if (this.source === this.walking && !this.own) {
      this.frame = this.walking.frame()
      this.body = this.read(this.frame.angles, this.frame.world)
    } else this.frame = this.pose(dt)
    this.source.follow?.(this.frame, this.rig)
    if (this.laden && 'grasp' in this.laden) this.laden.follow(this.frame.world, this.frame.com, dt)
    const { has } = this
    if (has && !this.one && !this.acting?.grasp) has.turn = mul(ry(has.yaw), rz(has.roll))
    if (this.spare) this.warm()
    this.thinks()
    if (this.waiting && was && this.off()) for (const s of SIDES) {
      const lands = this.gait.current.contact[s] && !was[s], left = this.frame.step[s].strike - this.gait.time
      if (lands || (left > SOON && this.nears(s))) { this.halt(s, dt, lands ? 0 : left); break }
    }
    if (this.does?.through()) {
      if (this.does.is.state === 'goes') this.does.is.state = 'done'
      this.does = undefined
    }
    if (this.lowers && !this.spare && !this.waiting && this.lower()) return
    if (this.first && this.standing && !this.spare && !this.waiting && !this.later.length) {
      const { is, begin } = this.first
      this.first = undefined
      try { begin() } catch (e) { refuse(is, e) }
    }
    if (this.source instanceof Playing) {
      if (this.spare?.ready && this.source.over) this.join(dt)
      else if (this.later.length && !this.spare && (this.source.quiet || this.source.laden || (this.later[0].action === 'crouch' && this.landed))) this.order(this.later.shift()!)
      else if (!this.spare && this.source.over && !this.source.holding) this.fresh()
    } else if (this.later.length && !this.waiting && this.standing) this.order(this.later.shift()!)
  }

  /** The gait of the coming walk is walked out of sight until it strikes with the right foot: first in the plan alone, and its last stride
   *  with a body, a tick for each one shown. */
  private warm() {
    const s = this.spare!, lands = (go: () => void) => { const down = s.gait.current.contact[s.foot]; go(); return !down && s.gait.current.contact[s.foot] }
    for (let i = 0; i < 10 && !s.seen; i++) s.seen = lands(() => s.gait.glide(1 / 60)) && s.gait.time > 1.8
    if (s.seen && !s.ready) s.ready = lands(() => s.gait.advance(1 / 60))
  }

  // --- the three changes of source

  /** Which recording: of the four nearest in speed the next one of this person, so that nobody stops twice alike. */
  private choose(kind: Kind, speed: number): { r: Recorded; bend: number } {
    const froude = speed / Math.sqrt(G * this.leg), all = this.known.lib.pieces.filter((p) => p.kind === kind)
    const off = (p: Recorded) => Math.abs(Math.log(froude / p.froude)), [lo, hi] = BEND[kind]
    const near = [...all].sort((a, b) => off(a) - off(b)).filter((p, i) => i === 0 || (i < 4 && froude / p.froude > lo && froude / p.froude < hi))
    const r = this.only?.piece !== undefined ? all[this.only.piece] : near[this.count++ % near.length]
    return { r, bend: this.only?.bend ?? clamp(froude / r.froude, lo, hi) }
  }

  /** Whether somebody walking can still put the foot that is in the air down nearer, and stand beside it, at any age: faster ones take one more step. */
  private nears(side: Side) {
    const f = this.frame
    return this.aloft > 0.06 && f.state === 'walk' && !f.contact[side] && f.contact[other(side)] && f.speed / Math.sqrt(G * this.leg) < QUICK * this.known.lib.pieces.find((p) => p.kind === 'stop')!.froude
  }
  /** `side` lands now, or in `left` seconds. */
  private halt(side: Side, dt: number, left = 0) {
    this.waiting = false
    const f = this.frame, step = f.step[side]
    // speed of travel over the last step, the way the pieces were measured
    const { r, bend } = this.choose(this.only?.kind ?? (f.state === 'run' ? 'halt' : 'stop'), step.speed || f.speed)
    const near = left > 0, on = near ? other(side) : side
    const piece = new Piece(this.known.lib.names, r, this.leg, (side !== r.foot) === !near, bend)
    if (near) piece.enter(piece.stands[side].find((q) => q.from > 0)!.from - left)
    const first = piece.stands[on].find((q) => q.to > piece.from)!, stands = f.step[on]
    const at: Place = { x: 0, y: this.ground(stands.x, stands.z), z: 0, heading: f.heading }
    const [x, z] = put(at, first.x, first.z)
    at.x = stands.x - x
    at.z = stands.z - z
    for (const s of SIDES) {
      const q = piece.stands[s][0], down = q.from < piece.from || s === on
      // a foot that is in the air stays there, whatever the recorded one still did
      if (down && f.contact[s]) pin(q, f.step[s], at)
      else if (down) piece.stands[s].shift()
    }
    if (f.state === 'run') {
      const over = this.ahead(at) / this.leg
      piece.enter(piece.when(over, LATE))
      piece.onward(on, over - piece.at('z', piece.from))
    }
    else piece.nearer(near ? side : other(side), LAST * this.leg)
    // the last footprints are those of this person at ease, about where the recorded ones were
    const [mx, mz] = settle(piece, this.ease.feet)
    const [rx, rz] = put(at, mx, mz), b = this.ease.body, [px, pz] = put({ ...at, x: rx, z: rz }, b.x, b.z)
    const rest = { ...b, x: px, z: pz, y: b.y + at.y, turn: b.turn + at.heading, face: b.face + at.heading }
    piece.straighten(this.shape, this.rig.measures.joints.hip[0], TOO_BENT)
    if (f.state === 'run') piece.lighter(LESS)
    piece.comes(mx + b.x, b.y - this.shape.ankle, mz + b.z)
    piece.bow(this.shape, this.rig.measures.joints.hip[0])
    if (f.state !== 'run') piece.dies(this.gait.walk, f.phase.l)
    this.change(new Playing(piece, at, this.leg, this.shape, this.body, rest), dt, near ? left : 0)
  }
  /** how far the body is ahead of a place, metres */
  private ahead(at: Place) {
    return (this.body.x - at.x) * Math.sin(at.heading) + (this.body.z - at.z) * Math.cos(at.heading)
  }
  private setOff(c: { speed?: number; heading?: number }) {
    this.keeps()
    const gait = this.newGait(), speed = c.speed ?? gait.chosen
    gait.command({ action: 'walk', speed })
    if (c.heading !== undefined) this.later.push({ action: 'turn', heading: c.heading })
    // the foot that carries less goes first
    const stands = this.prints(), over = this.body, near = (s: Side) => Math.hypot(over.x - stands[s].x, over.z - stands[s].z)
    const free: Side = Math.abs(near('l') - near('r')) < 0.02 ? this.ease.free : near('l') > near('r') ? 'l' : 'r'
    const { r, bend } = this.choose('start', speed)
    // the steps are as long as those of the walk they lead to: the legs of the recorded skeletons are too short for theirs
    const long = clamp(gait.walk.at(speed / Math.sqrt(G * this.leg)).scale('step') / new Piece(this.known.lib.names, r, this.leg, false, 1).step, 0.8, 1.15) * shorter(gait.burden)
    const lead = (mirror: boolean) => { const p = new Piece(this.known.lib.names, r, this.leg, mirror, bend * HASTE, long); return { p, first: p.stands.l[0].to < p.stands.r[0].to ? 'l' : 'r' } }
    const tried = lead(false), piece = tried.first === free ? tried.p : lead(true).p
    const foot: Side = tried.first === free ? r.foot : other(r.foot), stay = other(free), first = piece.stands[stay][0]
    const heading = this.facing(), at: Place = { x: 0, y: this.level(), z: 0, heading }, [x, z] = put(at, first.x, first.z)
    at.x = stands[stay].x - x
    at.z = stands[stay].z - z
    for (const s of SIDES) pin(piece.stands[s][0], stands[s], at)
    const said = piece.said
    const full = gait.walk.at(speed / Math.sqrt(G * this.leg)).scale('step') * this.leg * shorter(gait.burden)
    piece.shorten(free, FIRST * full)
    piece.shorten(stay, SECOND * full)
    piece.straighten(this.shape, this.rig.measures.joints.hip[0], TOO_BENT)
    piece.bow(this.shape, this.rig.measures.joints.hip[0])
    piece.carried(gait.walk, free, FIT.walk.up - DEEPER)
    piece.roll(this.shape, this.rig.measures.joints.hip[0], TOO_BENT, said)
    piece.enter(Math.max(0, piece.stands[free][0].to - LEAN))
    piece.walks(gait.walk, free, BOWED)
    // the gait takes over at the very moment the last foot is down
    piece.seconds = piece.stands[foot].at(-1)!.from
    this.spare = { gait, seen: false, ready: false, foot }
    this.change(new Playing(piece, at, this.leg, this.shape, this.body), 1 / 60)
  }

  /** The gait takes over from the first steps as a foot lands. */
  private join(dt: number) {
    const { gait, foot } = this.spare!, p = this.source as Playing, step = gait.current.step[foot], lands = p.piece.stands[foot].at(-1)!
    // the footprint itself: a hair before it lands the foot is still in the air, and its ankle is 2 cm from there
    const print = this.feet[foot].down ? this.prints()[foot] : (([x, z]) => ({ x, z }))(put(p.at, lands.x, lands.z))
    const at: Place = { x: 0, y: p.at.y, z: 0, heading: p.at.heading - gait.current.heading }, [x, z] = put(at, step.x, step.z)
    at.x = print.x - x
    at.z = print.z - z
    this.spare = undefined
    this.walking = new Walking(gait, (a, w) => this.read(a, w), at).among(this.flights)
    this.change(this.walking, dt)
    for (const c of this.later.splice(0)) this.order(c)
  }

  /** The engine stands where this person stands, for whatever has no recording yet. */
  private fresh() {
    this.keeps()
    const gait = this.newGait(), p = this.prints()
    this.walking = new Walking(gait, (a, w) => this.read(a, w), { x: (p.l.x + p.r.x) / 2, y: this.level(), z: (p.l.z + p.r.z) / 2, heading: this.facing() }).among(this.flights)
    this.change(this.walking, 1 / 60)
  }

  private facing() {
    return this.source instanceof Playing ? this.source.at.heading : this.frame.heading
  }
  private level() {
    return this.source instanceof Playing ? this.source.at.y : this.frame.step.l.y
  }
  /** where the feet stand now, or where they will once this has come to its end */
  private prints(ends = false): Record<Side, Stand> {
    const out = {} as Record<Side, Stand>, now = this.source.look()
    if (ends && this.source instanceof Playing) {
      const { piece, at } = this.source
      for (const s of SIDES) { const q = piece.stands[s].at(-1)!, [x, z] = put(at, q.x, q.z); out[s] = { x, z, yaw: q.yaw + at.heading } }
      return out
    }
    for (const s of SIDES) {
      const q = now.feet[s].stand ?? { x: now.feet[s].goal.ankle[0], z: now.feet[s].goal.ankle[2], yaw: now.feet[s].goal.yaw }, h = this.own && this.feet[s].down ? this.feet[s].fix : undefined
      out[s] = { x: q.x + (h?.p[0] ?? 0), z: q.z + (h?.p[2] ?? 0), yaw: q.yaw + (h?.yaw ?? 0) }
    }
    return out
  }

  /** From now on `source` leads, with a foot that lands in `lands` seconds if one is about to. It says the present moment; what the body does differently dies away, and with it, where the arms `hang` by what they have, the way we kept them off the body. */
  private change(source: Source, dt: number, lands = 0, hangs = false) {
    const now = source.look(), stood = this.prints(), f = this.frame
    // hands that still lie on the knees of somebody who comes up go on from where they are
    this.fromKnees = this.acting?.piece.kind === 'crouch' && (this.holds.l || this.holds.r) ? f.pose : undefined
    if (this.fromKnees) for (const s of SIDES) if (this.holds[s]) this.clear.off(s, this.body, this.bodyWas, dt)
    // the arms of the gait are out of the body's way already: from here on that is ours to hold, and not to die away with the rest
    if (this.source === this.walking) this.clear.take(this.gait.clear, this.own ? this.yields() : 0, this.body, this.bodyWas, dt)
    else if (source === this.walking) this.clear.give(now.state === 'stand' ? undefined : this.gait.clear, this.body, this.bodyWas, now.body, dt)
    // an arm that hangs with something in its hand has its room beside the hip in `source`: twice that held it out to the side
    if (hangs) this.clear.give(undefined, this.body, this.bodyWas, now.body, dt)
    const back = source instanceof Playing ? (source.advance(0.02), source.look()) : undefined
    if (back) source.advance(-0.02)
    for (const n of Object.keys(this.body)) {
      const turn = n === 'turn' || n === 'face', less = (a: number, b: number) => (turn ? wrap(a - b) : a - b)
      this.left[n] = less(this.body[n], now.body[n])
      const own = back ? less(back.body[n], now.body[n]) / 0.02 : less(this.body[n], this.bodyWas[n]) / dt
      this.rate[n] = clamp(less(this.body[n], this.bodyWas[n]) / dt - own, -8, 8)
    }
    const feet = {} as Record<Side, Held>
    for (const s of SIDES) {
      const goal = f.feet[s], q = now.feet[s], down = f.contact[s] && !!q.stand
      const p: Vec3 = down ? [stood[s].x - q.stand!.x, 0, stood[s].z - q.stand!.z] : [0, 1, 2].map((k) => goal.ankle[k] - q.goal.ankle[k]) as Vec3
      const moves = back && !down ? [0, 1, 2].map((k) => (back.feet[s].goal.ankle[k] - q.goal.ankle[k]) / 0.02) : undefined
      feet[s] = {
        goal, down, source: q.goal, t: 0, fix: { p, yaw: wrap((down ? stood[s].yaw : goal.yaw) - (down ? q.stand!.yaw : q.goal.yaw)), pitch: goal.pitch - q.goal.pitch, toes: (goal.toes ?? 0) - (q.goal.toes ?? 0) },
        rate: moves && !this.before.contact[s] ? [0, 1, 2].map((k) => clamp((goal.ankle[k] - this.before.feet[s].ankle[k]) / dt - moves[k], -4, 4)) as Vec3 : [0, 0, 0],
      }
    }
    this.feet = feet
    // who sets off from rest stands otherwise than those in the hall did, and has the whole first step to lose it
    this.lands = lands
    this.fades = source instanceof Playing && source.piece.kind === 'start' ? 1.1 : 0.45
    this.caught = source instanceof Playing && source.piece.kind === 'halt'
    this.source = source
    this.own = true
    this.t = 0
    if (source instanceof Playing) { const from = source.t; source.throw((n, t) => this.rests(n, t - from)) }
  }

  // --- one pose

  private read(a: Angles, w: World): Body {
    const p = w.position[bone('pelvis')], pel = a.pelvis!, sp = a.spine ?? {}, nk = a.neck ?? {}, hd = a.head ?? {}
    const mid = rotate(localRotations(this.rig.measures, { pelvis: pel })[bone('pelvis')], this.hips)
    const out: Body = {
      x: p[0] + mid[0], y: p[1] + mid[1], z: p[2] + mid[2], tilt: pel.tilt ?? 0, list: pel.list ?? 0, turn: pel.turn ?? 0, flex: sp.flex ?? 0, side: sp.side ?? 0, twist: sp.twist ?? 0,
      look: (pel.tilt ?? 0) + (sp.flex ?? 0) + (nk.flex ?? 0) + (hd.flex ?? 0), roll: -(pel.list ?? 0) + (sp.side ?? 0) + (nk.side ?? 0) + (hd.side ?? 0),
      face: (pel.turn ?? 0) + (sp.twist ?? 0) + (nk.twist ?? 0) + (hd.twist ?? 0),
    }
    for (const s of SIDES) for (const n of ARM) out[`${s}.${n}`] = (a[s]?.arm?.[n] as number | undefined) ?? 0
    return out
  }

  /** The engine at rest, at the origin: every stop ends there, and the engine goes on from it. */
  private restOf(): People['ease'] {
    const f = this.gait.current, feet = {} as Record<Side, Stand>
    for (const s of SIDES) feet[s] = { x: f.step[s].x, z: f.step[s].z, yaw: f.step[s].yaw }
    return { body: this.read(f.angles, f.world), feet, free: (this.draw[2] ?? 0) > 0 ? 'l' : 'r' }
  }

  /** What is left of the movement before the change, `t` seconds after it. Along the floor it waits for the foot that is about to land, and begins without a push. */
  private rests(n: string, t: number): number {
    const waits = this.lands > 0 && (n === 'x' || n === 'z'), u = clamp(waits ? (t - this.lands) / SETTLES : t / (n === 'y' && this.caught ? CATCHES : this.fades), 0, 1), left = this.left[n] ?? 0, rate = this.rate[n] ?? 0
    return (1 - u) ** 3 * (left * (1 + 3 * u + (waits ? 6 * u * u : 0)) + rate * t * (waits ? 1 + 3 * u : 1))
  }
  /** What the source says plus what is left of the change: it starts with the value and the speed the body had. */
  private blend(now: Body): Body {
    return Object.fromEntries(Object.entries(now).map(([n, v]) => [n, v + this.rests(n, this.t)]))
  }

  /** Where the eyes look, as far as neck and head turn: somebody bent double looked at the wall by arching the upper back too, which our trunk does not have. */
  private sight(b: Body, pelvis: { tilt: number; list: number }, spine: { flex: number; side: number }, dt: number) {
    const bow = pelvis.tilt + spine.flex, level = pelvis.list - spine.side
    const played = bow + within(b.look - bow, 35 * deg, 52 * deg)
    // whoever is to take something looks at it from when they are asked, long before the recorded head goes down
    const more = this.spots() - played, down = played + follow(this.eyes, this.source !== this.walking && this.sees ? 1 : 0, 9, dt) * (more + Math.hypot(more, 8 * deg)) / 2
    // the neck takes half of a deep look down, on top of how far it is carried ahead
    return { yaw: b.face, pitch: -down, tilt: within(level + b.roll, 24 * deg, 40 * deg) - level, forward: Math.min(this.gait.mover.traits.neck * deg, 27 * deg - Math.max(0, down) / 2) }
  }

  private readonly turns = { x: 0, v: 0 }
  private asked(ask: Ask, dt: number): Ask {
    const { look } = ask, on = follow(this.turns, this.wish?.sees ? 1 : 0, 10, dt)
    return on < 1e-3 ? ask : { ...ask, look: { yaw: look?.yaw ?? 0, tilt: look?.tilt, pitch: mix(look?.pitch ?? 0, -this.spots(), on) } }
  }
  private aim = 0
  private readonly eyes = { x: 0, v: 0 }
  /** something on the floor that is about to be taken, or the floor it is about to be set on */
  private get sees() {
    return this.wish ? this.wish.sees : this.source instanceof Playing && !!this.source.sees
  }
  /** How far down the head turns to see that: the eyes do the other half. Until it is known where it will be, half a step ahead. */
  private spots() {
    // the head comes up from where it was looking
    if (!this.sees) return this.aim
    const head = this.frame.world.position[bone('head')], prints = this.prints(), at = this.source instanceof Playing ? this.source.sees?.at : undefined
    const far = at ? Math.hypot(at[0] - head[0], at[2] - head[2]) : 0.6 * this.leg, floor = at ? at[1] : this.ground((prints.l.x + prints.r.x) / 2, (prints.l.z + prints.r.z) / 2)
    return (this.aim = Math.min(35 * deg, Math.atan2(head[1] - floor, far) / 2))
  }

  /** how much of our own way out of the body the arms still take */
  private yields() {
    return this.source === this.walking ? 1 - smooth((this.t - 0.5) / 1.2) : 1
  }

  /** Whether the legs of two poses are one to the eye: only then one of them stops being solved. */
  private same(a: Solved, b: Frame) {
    return SIDES.every((s) => (['flex', 'knee'] as const).every((n) => Math.abs(((a.angles[s]?.leg?.[n] ?? 0) as number) - ((b.angles[s]?.leg?.[n] ?? 0) as number)) < 0.3 * deg))
  }

  /** how far our own clearance keeps the arms off the body, radians */
  private roomy(): Record<Side, number> {
    const own = this.yields(), { l, r } = this.clear.out
    return { l: l * own, r: r * own }
  }
  private pose(dt: number): Frame {
    const look = this.source.look(), L = this.leg, { laden } = this
    this.body = this.blend(look.body)
    const b = laden ? laden.bend(this.body, dt, this.roomy()) : this.body
    // no higher than a leg from the floor: that of the higher foot, or the body fell by 12 cm as the other one set out for the step below
    const floor = this.source instanceof Playing ? this.level() : Math.max(this.frame.step.l.y, this.frame.step.r.y)
    const pelvis = { tilt: b.tilt, list: b.list, turn: b.turn }, spine = { flex: b.flex, side: b.side, twist: b.twist }
    const local = localRotations(this.rig.measures, { pelvis })[bone('pelvis')], mid = rotate(local, this.hips), [aside, ahead] = laden?.shift(this.frame.com) ?? [0, 0]
    const position: Vec3 = [b.x - mid[0] - aside, Math.min(b.y, floor + this.shape.ankle + 1.005 * L) - mid[1], b.z - mid[2] - ahead]
    const hipOf = (side: Side): Vec3 => {
      const h = rotate(local, [0, 1, 2].map((k) => this.rig.rest[bone(`thigh_${side}`)][k] - this.rig.rest[bone('pelvis')][k]) as Vec3)
      return [position[0] + h[0], position[1] + h[1], position[2] + h[2]]
    }
    const air: Partial<Record<Side, number>> = {}, goals = {} as Record<Side, FootGoal>, contact = {} as Record<Side, boolean>
    follow(this.straight, look.still, 9, dt)
    const goes = this.hipsAt && position.map((v, k) => (v - this.hipsAt![k]) / dt)
    this.hipsAt = [...position]
    let drop = 0
    for (const side of SIDES) {
      const st = this.feet[side], now = look.feet[side], h = hipOf(side)
      st.t += dt
      contact[side] = !!now.stand
      if (now.stand) {
        st.runs = false
        if (!st.down) st.fix = { p: st.short ?? [0, 0, 0], yaw: 0, pitch: 0, toes: 0 }, (st.down = true), (st.t = dt)
        const { x, z, yaw } = now.stand, dead = st.fix.pitch * (1 - smooth(st.t / 0.15)), under = this.bears(x + st.fix.p[0], z + st.fix.p[2], yaw)
        let pitch = now.goal.pitch + dead
        const set = (a: number) => planted(this.shape, x + st.fix.p[0], under, z + st.fix.p[2], yaw + st.fix.yaw, a)
        const reach = (a: number) => Math.hypot(...set(a).ankle.map((k, i) => k - h[i])), wanted = mix(stretch(reach(pitch), L), Math.min(reach(pitch), 0.9998 * L), this.straight.x)
        if (wanted < reach(pitch) - 1e-5) {
          // behind the body the heel rises for it, elsewhere the pelvis comes down
          const at = set(pitch).ankle, behind = (h[0] - at[0]) * Math.sin(b.turn) + (h[2] - at[2]) * Math.cos(b.turn), heel = look.state === 'stand' ? 0 : smooth((behind / L - 0.12) / 0.15)
          let lo = Math.max(-75 * deg, pitch - 0.6), hi = pitch
          for (let i = 0; i < 16; i++) {
            const half = (lo + hi) / 2
            if (reach(half) > wanted) hi = half
            else lo = half
          }
          pitch = mix(pitch, lo, heel)
          drop = Math.max(drop, lower(set(pitch).ankle, h, wanted))
        }
        goals[side] = set(pitch)
      } else {
        if (st.down) {
          // it leaves from where it really stood
          const g = st.goal, q = st.source
          st.down = false
          st.t = dt
          st.rate = [0, 0, 0]
          // a foot leaves the floor as fast as its heel was rolling: the recorded one was on its way before ours is allowed to lift
          // on a straight leg it cannot wait: the hip is already pulling
          const bent = smooth((1 - Math.hypot(g.ankle[0] - h[0], g.ankle[1] - h[1] + this.sag, g.ankle[2] - h[2]) / L) / 0.005)
          st.slow = now.goal.ankle.map((k, i) => ((st.goes?.[i] ?? 0) - (k - q.ankle[i]) / dt) * bent) as Vec3
          st.fix = { p: [0, 1, 2].map((k) => g.ankle[k] - q.ankle[k]) as Vec3, yaw: wrap(g.yaw - q.yaw), pitch: g.pitch - q.pitch, toes: (g.toes ?? 0) - (q.toes ?? 0) }
        }
        const u = clamp(st.t / Math.max(0.05, st.t + now.left), 0, 1), w = 1 - smooth(u), soon = 1 - smooth(u * (this.source instanceof Playing && this.source.piece.kind === 'halt' ? 1 : 1.35)), quick = 1 - smooth(u * 1.6), run = st.t * (1 - u) ** 3, lag = st.t * Math.exp(-st.t / 0.05) * (1 - u)
        const goal: FootGoal = {
          ankle: now.goal.ankle.map((k, i) => k + st.fix.p[i] * soon + st.rate[i] * run + (st.slow?.[i] ?? 0) * lag) as Vec3,
          pitch: now.goal.pitch + st.fix.pitch * quick, yaw: now.goal.yaw + st.fix.yaw * w, toes: (now.goal.toes ?? 0) + st.fix.toes * quick,
        }
        const q = goalSole(this.shape, goal), clear = 0.012 * smooth(u * 5) * smooth((1 - u) * 5)
        // a tip over the edge of the next tread does not send the foot up there
        const top = Math.max(this.level(), this.frame.step.l.y, this.frame.step.r.y), ahead = [Math.sin(goal.yaw), Math.cos(goal.yaw)]
        // and it rises for that edge on the way there, or it would hop over it, as far as it is off the way of its source, which sees to its own edges and may be that little behind
        const off = smooth((Math.hypot(...st.fix.p) * soon) / 0.03)
        const past = clamp((goal.ankle[0] - now.goal.ankle[0]) * ahead[0] + (goal.ankle[2] - now.goal.ankle[2]) * ahead[1], 0, 0.013) + 0.002
        const floor = (k: Vec3) => Math.max(...(this.flights.length ? EDGE : [0]).map((d) => Math.min(this.ground(k[0] + ahead[0] * (d - past), k[2] + ahead[1] * (d - past)), top) - (d > 0 ? STEEP * d + 0.25 * (1 - smooth(u * 3) * off) : 0)))
        const need = Math.max(...[q.heel, q.ball, q.toe].map((k) => floor(k) + clear - k[1]))
        // the margin comes in with the first ticks, or the foot would leave with a hop
        const soft = 0.015 * smooth(st.t / 0.06) + 1e-6
        if (need > -soft) goal.ankle[1] += need > soft ? need : (need + soft) ** 2 / (4 * soft)
        const far = Math.hypot(...goal.ankle.map((k, i) => k - h[i]))
        // with a load the hips are further back, and come down for the leg in front before it lands
        drop = Math.max(drop, lower(goal.ankle, h, stretch(far, L) - (laden && !this.one ? SOONER * L : 0)) * smooth((u - 0.5) / 0.3))
        // who steps up to something comes down for the leg while the foot is still on its way: they fell by 6 mm in the two ticks before it stood
        // Hips on their way up are not taken for higher than they are: they slow down before they stand.
        if (this.acting && now.lands && goes) {
          const soon = Math.min(now.left, 0.25), hip = h.map((v, k) => v + (k === 1 ? Math.min(0, goes[k]) : goes[k]) * soon) as Vec3, far = Math.hypot(...now.lands.map((v, k) => v - hip[k]))
          drop = Math.max(drop, lower(now.lands, hip, stretch(far, L)) * smooth((u - 0.3) / 0.65))
        }
        goals[side] = goal
        st.runs ||= look.state === 'run'
        if (st.runs) air[side] = u
      }
      st.source = now.goal
    }
    this.sag = Math.max(Math.min(drop, 0.12 * L), this.sag * Math.exp(-8 * dt))
    position[1] -= this.sag
    const arm = (s: Side): ArmGoal => ({ ...(Object.fromEntries(ARM.map((n) => [n, b[`${s}.${n}`]])) as Arm), elbow: Math.max(2 * deg, b[`${s}.elbow`]) })
    const hands = { l: arm('l'), r: arm('r') }, gaze = this.sight(b, pelvis, spine, dt)
    // A hand swinging in from the knee can reach the thigh before clearance
    // reacts. Open towards five degrees beyond rest and let the gait inherit
    // that room. Limit the correction while the elbow is still bent.
    if (this.fromKnees && this.source instanceof Playing && this.source.piece.kind === 'start') {
      for (const s of SIDES) {
        const extra = this.ease.body[`${s}.abd`] + 5 * deg - hands[s].abd!
        this.clear.out[s] = Math.max(this.clear.out[s], smooth(this.t / 0.16) * Math.min(9 * deg, extra))
      }
    }
    // a pose of the gait keeps its hands out of the body by itself: once the change is over ours has nothing to add, and was a jump of 8 mm as it ended
    const own = this.yields()
    const arms = (s: Side): ArmGoal => {
      const free = this.clear.free(hands[s], s)
      return own === 1 ? free : (Object.fromEntries(Object.entries(free).map(([n, v]) => [n, typeof v === 'number' ? mix((hands[s] as Record<string, number>)[n] ?? v, v, own) : v])) as ArmGoal)
    }
    if (look.load) {
      // whoever holds something heavy leans back until both weights together are where the own one was
      const { at, mass, share, gone = 0, leant = [0, 0] } = look.load, part = (share * mass) / (mass + this.rig.measures.weight), c = this.frame.com, by = [0, 2].map((k) => part * clamp(at[k] - c[k], -0.45, 0.45)), far = Math.hypot(...by), left = far > 0 ? Math.max(0, far - gone) / far : 0
      position[0] -= by[0] * left + leant[0]
      position[2] -= by[1] * left + leant[1]
    }
    // A foot in the air of a run that is asked for further off than its leg goes stays behind a little, and lands where the leg takes it: the leg came
    // quite straight, waited there and sprang open again under the weight. Whoever has nearly stopped stands where they meant to.
    const reached = (side: Side): FootGoal => {
      const goal = goals[side], u = air[side], st = this.feet[side]
      st.short = undefined
      if (u === undefined) return goal
      const h = hipOf(side), to = goal.ankle.map((k, i) => k - h[i]), far = Math.hypot(...to), flat = Math.hypot(to[0], to[2]), most = mix(far, stretch(far, L, SWUNG), smooth(u / 0.25) * smooth(this.frame.speed - 1))
      const level = flat > 0 && most > Math.abs(to[1]) ? Math.sqrt(most ** 2 - to[1] ** 2) / flat : 1, lands = smooth((u - 0.4) / 0.4), all = most / far
      const ankle = to.map((v, k) => h[k] + v * mix(all, k === 1 ? 1 : level, lands)) as Vec3
      st.short = [ankle[0] - goal.ankle[0], 0, ankle[2] - goal.ankle[2]]
      return { ...goal, ankle }
    }
    const run = (): Solved => {
      const out = solve(this.rig, { pelvis: { position, ...pelvis }, spine, feet: { l: reached('l'), r: reached('r') }, hands: { l: arms('l'), r: arms('r') }, gaze }, this.frame.angles)
      return this.acting ? this.doing!.legs(out, position, local, goals, this.frame.angles) : out
    }
    const missed = () => Math.max(...SIDES.map((side) => (contact[side] ? Math.hypot(...solved.world.position[bone(`foot_${side}`)].map((k, i) => k - goals[side].ankle[i])) : 0)))
    // with both feet off the floor of a run the body falls as anything does: whoever was recorded had other legs and another weight
    const flies = look.state === 'run' && !contact.l && !contact.r, { fall } = this
    if (!flies) {
      const fade = Math.exp(-14 * dt), k = fall.e.map((e, c) => fall.v[c] + 14 * e)
      fall.e = fall.e.map((e, c) => (e + k[c] * dt) * fade)
      fall.v = fall.v.map((v, c) => (v - 14 * k[c] * dt) * fade)
      fall.e.forEach((e, c) => (position[c] += e))
    }
    let solved = run()
    if (flies) {
      const from = [...position], wants = this.frame.com.map((c, k) => c + (fall.goes[k] - (k === 1 ? G * dt : 0)) * dt)
      for (let pass = 0; pass < 3; pass++) {
        const mass = centreOfMass(this.rig, solved.world), off = wants.map((w, k) => w - mass[k])
        if (Math.hypot(...off) < 2e-4) break
        off.forEach((v, k) => (position[k] += v))
        solved = run()
      }
      const e = position.map((v, k) => v - from[k])
      fall.v = e.map((v, k) => clamp((v - fall.e[k]) / dt, -0.5, 0.5))
      fall.e = e
    }
    // a leg behind the body that is at the end of its hip lifts the heel: the hips came down by 2 cm in two ticks for a foot about to leave
    for (const side of SIDES) {
      const on = look.feet[side].stand, { fix } = this.feet[side], off = () => Math.hypot(...solved.world.position[bone(`foot_${side}`)].map((k, i) => k - goals[side].ankle[i])), h = hipOf(side)
      if (!on || look.state === 'stand') continue
      for (let n = 0; n < 6; n++) {
        const miss = off(), was = goals[side], a = was.ankle
        if (miss < 1e-4 || (h[0] - a[0]) * Math.sin(b.turn) + (h[2] - a[2]) * Math.cos(b.turn) < 0.12 * L) break
        goals[side] = planted(this.shape, on.x + fix.p[0], this.bears(on.x + fix.p[0], on.z + fix.p[2], on.yaw), on.z + fix.p[2], on.yaw + fix.yaw, was.pitch - clamp(miss * 6, 0.3 * deg, 8 * deg))
        solved = run()
        if (off() < miss) continue
        goals[side] = was
        solved = run()
        break
      }
    }
    for (let pass = 0; pass < 6; pass++) {
      let again = false
      for (const side of SIDES) {
        const lift = contact[side] && Math.abs(goals[side].pitch) < 60 * deg ? heelLift(solved.world, side, goals[side]) : 0, on = look.feet[side].stand, fix = this.feet[side].fix
        if (lift < 0.3 * deg || !on) continue
        goals[side] = planted(this.shape, on.x + fix.p[0], this.bears(on.x + fix.p[0], on.z + fix.p[2], on.yaw), on.z + fix.p[2], on.yaw + fix.yaw, goals[side].pitch - lift * 1.1)
        again = true
      }
      if (again) solved = run()
      const miss = missed(), by = Math.min(miss * 1.05, 0.12 * L - this.sag)
      // to a tenth of a millimetre: a nearly straight knee trembles by degrees when this is let go by one
      if (miss < 1e-4 || by <= 0) break
      position[1] -= by
      solved = run()
      // a leg at the end of what its hip and knee give is not helped by going down
      if (missed() > 0.9 * miss) {
        position[1] += by
        solved = run()
        break
      }
      this.sag += by
    }
    this.clear.watch(solved, dt, this.frame.speed)
    if (laden) look.hands = laden.hold(solved, this.middle(solved), this.source === this.walking ? this.walking.frame().heading : this.facing(), dt)
    if (look.hands) {
      solved = this.doing!.grip(solved, look.hands, this.frame.pose, dt)
    }
    const left = look.hands?.l, right = look.hands?.r
    const kneeSupport = Math.max(left?.over ? left.weight : 0, right?.over ? right.weight : 0)
    if (this.fromKnees || left?.over || right?.over)
      solved = this.doing!.easeFingers(solved, this.frame.pose, dt, this.fromKnees, this.t, look.hands)
    // what comes next takes the arms over from where they are, not from where they would hang; the tick in which a hand comes or goes is no jump of its arm, only another way to tell it
    for (const s of SIDES) {
      const holds = !!look.hands?.[s]?.weight, changes = holds !== this.holds[s]
      this.holds[s] = holds
      if (holds || changes) for (const n of ARM) if (n !== 'shrug') {
        const key = `${s}.${n}`, own = this.body[key], posed = solved.angles[s]!.arm![n] ?? 0
        if (changes) this.bodyWas[key] += (posed - own) * (holds ? 1 : -1)
        if (holds) this.body[key] = posed
      }
    }
    for (const side of SIDES) {
      const st = this.feet[side], was = st.goal.ankle
      st.goes = goals[side].ankle.map((v, k) => (v - was[k]) / dt) as Vec3
      st.goal = goals[side]
    }
    const com = centreOfMass(this.rig, solved.world), old = this.frame.com, base = this.source === this.walking ? this.walking.frame() : this.frame
    if (this.source === this.walking && !laden && this.t > 0.5 && this.eyes.x < 1e-3 && SIDES.every((s) => (this.feet[s].down ? Math.hypot(...this.feet[s].fix.p, this.feet[s].fix.yaw) < 1e-4 : this.feet[s].t > 0.5 || Math.hypot(...this.feet[s].fix.p) < 1e-4)) && this.sag < 1e-3 && (this.t > 3 || (own * Math.max(this.clear.out.l, this.clear.out.r) < 1e-3 && this.same(solved, base)))) this.own = false
    this.fall.goes = com.map((c, k) => (c - old[k]) / dt)
    const heading = this.source === this.walking ? base.heading : this.facing()
    return { ...base, ...solved, feet: goals, contact, com, time: this.time, speed: Math.hypot(com[0] - old[0], com[2] - old[2]) / dt, heading, state: look.state, kneeSupport }
  }
}
