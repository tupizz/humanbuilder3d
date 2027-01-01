/** One person moving, without anything that draws: orders in, a pose out. The clock runs in sixtieths of a second. */
import { EASE as OVER, easing, liftOf } from '../body/ease.ts'
import { forward, type Pose } from '../body/pose.ts'
import { inverse, mul, rotate, ry } from '../body/quat.ts'
import { bone } from '../body/skeleton.ts'
import { shared } from '../motion/files.ts'
import type { Command, Frame } from '../motion/mover.ts'
import { move, type Moving, type Shared, type Taken, type Thing, type Wish } from '../motion/moves.ts'
import { createRig } from '../motion/solver.ts'
import type { Measures } from '../person/measure.ts'
import type { Worn } from '../motion/worn.ts'
import type { Person } from '../person/person.ts'
import type { Vec3 as Point } from '../person/vec.ts'
import { createRng } from '../person/rng.ts'
import type { Action, Actions, Flight, Held, Job, Load, Spot, Target, Vec3 } from './act.ts'

export const TICK = 1 / 60

/** Animation samples since the last picture. Keep only short gaps.
 * A consumer that missed a whole picture can also tell by the tick number. */
export interface SampledPose extends Pose {
  tick: number
  /** Tick of the previous picture. A cut to a new place breaks continuity. */
  fromTick?: number
  earlier?: { pose: Pose; breath: number }[]
}

const HEAD = bone('head'), PELVIS = bone('pelvis'), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const TAKES: Record<Action, readonly string[]> = { wave: ['width', 'side', 'speed'], talk: ['turn'], point: ['to'], walk: ['to', 'heading', 'speed'], run: ['to', 'heading', 'speed'], turn: ['to'], crouch: ['depth'], stairs: ['direction', 'riser', 'count'], take: ['thing', 'to', 'side'], put: [], stop: [] }
const PLACES: readonly Taken[] = ['belly', 'shoulder', 'hand']
/** metres from the goal at which nobody has to go any more, and how much of the way left they walk in a second */
const NEAR = 0.3, EASE = 0.75, SLOWEST = 0.35
/** How far somebody still goes who is told to stop, metres: so much, and so much for each metre a second of their pace. Chosen so that people end about as often short of the
 *  place as past it, 0.15 m either way: a step is a step. Slower than `STEPS` they are only setting off. */
const COASTS = [0.3, 0.44], STEPS = 0.45
/** Off by less than this they have the place in front of them, radians; and farther from it than this, metres, they have missed it and try again, so many times. */
const FACED = 0.3, MISSED = 0.4, TRIES = 3
/** From this far on, metres, there is room to turn on the way: so many radians for each metre. */
const BENDS = 2.5, BEND = 0.32
/** slower than this with both feet down somebody has arrived, metres a second: from there on a recorded stop only settles */
const RESTS = 0.08
/** A goal that went farther than `STIRS` metres in the last `CALM` ticks is still on its way: nobody has arrived there yet. */
const STIRS = 0.1, CALM = 30
/** ticks somebody may stand about on the way before they decide again, and before the order is given up */
const PAUSE = 60, STUCK = 180

/** Told apart as an array, because arrays have a method called `at`. */
export const placeOf = (target: Target): Vec3 => (Array.isArray(target) ? (target as Vec3) : (target as { at: Vec3 }).at)
const valid = (at: Vec3) => Array.isArray(at) && at.length === 3 && Number.isFinite(at[0]) && Number.isFinite(at[1]) && Number.isFinite(at[2])
function checked(at: Vec3, name: string): Vec3 {
  if (!valid(at)) throw new TypeError(`${name} must be [x, y, z] in metres, or something with an \`at\` like that.`)
  return at
}
/** A moving target may reuse one array and lose a coordinate for a frame.
 * Validate the first sample, then keep a copy of the last complete position. */
export function track(target: Target, name = 'to') {
  let last: Vec3 = [...checked(placeOf(target), name)]
  return (): Vec3 => {
    const at = placeOf(target)
    if (valid(at) && (at[0] !== last[0] || at[1] !== last[1] || at[2] !== last[2])) last = [...at]
    return last
  }
}
function number(value: number | undefined, name: string, least: number, most: number): void {
  if (value !== undefined && !(value >= least && value <= most)) throw new RangeError(`${name} must be a number from ${least} to ${most}, not ${value}.`)
}

function loaded(thing: Load): Load {
  if (!thing || !Array.isArray(thing.size) || thing.size.length !== 3 || !thing.size.every((v) => v > 0 && v < Infinity)) throw new TypeError('`thing` needs a `size` of three lengths in metres.')
  if (!(thing.mass > 0 && thing.mass < Infinity)) throw new TypeError(`\`thing\` needs a \`mass\` in kilograms, not ${thing.mass}.`)
  return thing
}

interface Running extends Job { status: Job['status']; error?: Error; end(how: 'done' | 'interrupted'): void; follow?: () => void }
/** where something is in one tick, in the frame of the pose */
interface Lies { at: Vec3; turn: Held['turn'] }

export class Mind {
  readonly person: Person
  private readonly measures: Measures
  private readonly pace: number
  private readonly from: Shared
  private mover!: Moving
  private before!: Frame
  private now!: Frame
  private origin!: Vec3
  private turn = 0
  private worn?: Worn
  private job?: Running
  private aim?: Vec3
  get pointing() {
    return this.job?.action === 'point' ? this.aim : undefined
  }
  /** orders whose curves are on the way: whoever stands meanwhile is not stuck */
  private coming = 0
  private breath: number
  /** what they were last told to take: as it was given, and as movement writes it */
  private load?: { given: Load; thing: Thing }
  private lay?: Lies
  private lies?: Lies
  private share = 1
  private tickNumber = 0
  private pending = 0
  private earlier: SampledPose['earlier']
  private readonly between: Pose = { rotations: [], translation: [0, 0, 0] }
  /** on their way from how their body before this one stood, and how much of that is left */
  private over?: { from: ReturnType<typeof easing>; left: number }

  /** `from`: the curves of movement, one set for everybody. `was` is the same person before their body changed: their breath and how they shift their weight go on, and arms and legs leave from where they were. */
  constructor(person: Person, measures: Measures, spot: Spot = {}, from: Shared = shared(), was?: Mind) {
    this.person = person
    this.measures = measures
    this.from = from
    const lungs = createRng(person.seed, 'human.breath')
    this.pace = lungs.range(12, 16) / 60
    this.breath = was?.breath ?? lungs.next()
    this.place(spot, was?.mover.time)
    if (was) this.over = { from: this.leaving(was), left: 1 }
  }

  /** From the pose of `was`, as this body would hold it at that place of the world. */
  private leaving(was: Mind): ReturnType<typeof easing> {
    const [rest, before] = [this.measures.rest as Point[], was.measures.rest as Point[]], old = was.pose(was.share).pose, now = this.now.pose, root = now.rotations[0], back = ry(was.turn - this.turn), stood = forward(rest, old), stands = forward(rest, now)
    const [x, y, z] = rotate(back, stood.position[PELVIS]), [ox, oy, oz] = rotate(ry(-this.turn), [0, 1, 2].map((k) => was.origin[k] - this.origin[k]) as Point), at = stands.position[PELVIS]
    const rotations = old.rotations.slice()
    rotations[0] = root
    rotations[PELVIS] = mul(inverse(root), back, stood.rotation[PELVIS])
    return easing({ ...old, rotations }, now, [x + ox - at[0], y + oy + liftOf(before, rest, old) - at[1], z + oz - at[2]])
  }

  /** A cut to another place: standing, with nothing left to do. */
  place({ at = [0, 0, 0], facing = 0 }: Spot, time = 0): void {
    checked(at, 'at')
    if (!Number.isFinite(facing)) throw new TypeError(`facing must be a number of radians, not ${facing}.`)
    if (this.mover?.has) throw new Error('nobody can be put elsewhere with something in their hands: put it down first')
    this.job?.end('interrupted')
    this.load = this.lay = this.lies = this.over = undefined
    this.origin = [...at]
    this.turn = facing
    if (this.mover) this.tickNumber++
    this.mover = move(createRig(this.measures), this.person, this.from, time)
    this.mover.wear(this.worn)
    this.before = this.now = this.mover.advance(0)
    this.pending = 0
    this.earlier = undefined
    // the pose begins with the feet a little before its origin
    const [x, , z] = this.at
    this.origin = [this.origin[0] + at[0] - x, at[1], this.origin[2] + at[2] - z]
  }

  /** How high their clothes lie over a thigh, for the hands of a crouch. */
  wear(lap: Worn['lap']): void {
    if (lap && lap !== this.worn?.lap) this.mover.wear((this.worn = { lap }))
  }

  /** Where the frame that the pose is written in stands in the world. */
  get root(): { at: Vec3; facing: number } { return { at: this.origin, facing: this.turn } }
  get at(): Vec3 {
    const { l, r } = this.now.step, x = this.now.com[0], z = this.now.com[2], y = this.mover.ground((l.x + r.x) / 2, (l.z + r.z) / 2)
    return this.outside(x, y, z)
  }
  get facing(): number { return wrap(this.turn + this.now.heading) }
  get speed(): number { return this.now.speed }
  get doing(): Frame['state'] { return this.now.state }
  get stairs(): readonly Flight[] { return this.mover.flights.map((f) => ({ at: this.outside(f.x, this.mover.ground(f.x - 0.01 * Math.sin(f.heading), f.z - 0.01 * Math.cos(f.heading)), f.z), facing: wrap(this.turn + f.heading), riser: f.riser, tread: f.tread, count: f.count })) }
  /** What is in their hands, or on its way there or down, as it is in the pose last asked for. */
  get has(): Held | undefined {
    const { lies: b, lay: a = b, load, share } = this
    if (!a || !b || !load) return undefined
    const same = a.turn[0] * b.turn[0] + a.turn[1] * b.turn[1] + a.turn[2] * b.turn[2] + a.turn[3] * b.turn[3] < 0 ? -1 : 1, mix = (p: number, q: number) => p * (1 - share) + q * share
    const [x, y, z, w] = b.turn.map((q, k) => mix(a.turn[k] * same, q)), s = Math.sin(this.turn / 2), c = Math.cos(this.turn / 2), size = Math.hypot(x, y, z, w)
    return {
      thing: load.given,
      at: this.outside(mix(a.at[0], b.at[0]), mix(a.at[1], b.at[1]), mix(a.at[2], b.at[2])),
      turn: [(c * x + s * z) / size, (c * y + s * w) / size, (c * z - s * x) / size, (c * w - s * y) / size],
    }
  }
  /** Whether nothing is in their hands, on its way there or still being set down, and nobody waits for them to take it. */
  get free(): boolean { return !this.mover.has && this.job?.action !== 'put' && this.job?.action !== 'take' }
  /** The middle of the head in the frame of the pose. */
  get head(): Vec3 { return this.now.world.position[HEAD] }

  inside([x, y, z]: Vec3): [number, number, number] {
    const s = Math.sin(this.turn), c = Math.cos(this.turn), dx = x - this.origin[0], dz = z - this.origin[2]
    return [dx * c - dz * s, y - this.origin[1], dx * s + dz * c]
  }
  private outside(x: number, y: number, z: number): Vec3 {
    const s = Math.sin(this.turn), c = Math.cos(this.turn)
    return [this.origin[0] + x * c + z * s, this.origin[1] + y, this.origin[2] - x * s + z * c]
  }

  /** An order whose curves cannot be had ends the job with the reason, and leaves nobody walking on. */
  private tell(c: Command, route?: 'walk' | 'run' | 'wave'): void {
    const { mover } = this
    const comes = mover.command(c, route)
    if (!comes) return
    this.coming++
    comes.finally(() => this.coming--).catch((why: Error) => {
      const { job } = this
      if (mover !== this.mover || !job) return
      job.error = why
      job.end('interrupted')
      mover.command({ action: 'stop' })
      console.error(why)
    })
  }

  do<A extends Action>(action: A, how: Actions[A]): Job {
    const takes = TAKES[action], given = how as Record<string, unknown>
    if (!takes) throw new TypeError(`Nobody knows how to "${action}". They can ${Object.keys(TAKES).join(', ')}.`)
    for (const key of Object.keys(given)) if (!takes.includes(key)) throw new TypeError(`"${action}" does not take "${key}".${takes.length ? ` It takes ${takes.join(', ')}.` : ''}`)
    const run = this.order(action, given as never), wish = this.barred(action) ?? this.wishes(action, given)
    // what they cannot do is said at once, and what they do goes on
    if (wish instanceof Error) return { action, status: 'interrupted', error: wish, done: Promise.resolve('interrupted'), stop() {} }
    this.job?.end('interrupted')
    let tell!: (how: 'done' | 'interrupted') => void
    const job: Running = {
      action, status: 'running', done: new Promise((resolve) => (tell = resolve)), follow: run((is) => {
        if (is?.error) job.error = is.error
        job.end(is && is.state !== 'done' ? 'interrupted' : 'done')
      }, (why) => { job.error = new Error(why); job.end('interrupted') }, wish),
      end: (how) => {
        if (job.status !== 'running') return
        job.status = how
        if (this.job === job) this.job = undefined
        tell(how)
      },
      stop: () => {
        if (job.status !== 'running') return
        this.tell({ action: 'stop' })
        job.end('interrupted')
      },
    }
    if (job.status === 'running') this.job = job
    return job
  }

  /** Why this cannot be done with what they have, or without anything. What goes on is not touched by it. */
  private barred(action: Action): Error | undefined {
    const { has } = this.mover, one = this.to === 'hand'
    if (has && (action === 'wave' || action === 'talk' || action === 'point')) return new Error('Put down the load before gesturing.')
    if (action === 'put') return has ? undefined : new Error('nobody can put down what they do not have')
    if (has && (action === 'crouch' || (!one && (action === 'run' || action === 'stairs')))) return new Error(`nobody can ${action === 'stairs' ? 'take the stairs' : action} with ${one ? 'something in one hand' : 'both hands full'}: put it down first`)
    return undefined
  }

  /** Checks an order and gives back what starts it, which gives back what goes on in every tick. */
  private order(action: Action, how: Actions['walk'] & Actions['wave'] & Actions['talk'] & Partial<Actions['stairs']> & { to?: Target | number; depth?: number }): (finish: (is?: Wish) => void, fail: (why: string) => void, wish?: Wish) => (() => void) | undefined {
    const say = (c: Command) => this.tell(c), { to } = how
    // whatever is taken goes to a part of the body, and everybody else to a place
    const heading = (at: Vec3) => { const [x, , z] = this.inside(at); return Math.atan2(x - this.now.com[0], z - this.now.com[2]) }
    switch (action) {
      case 'walk':
      case 'run': {
        number(how.speed, 'speed', 0.2, action === 'run' ? 7 : 2.5)
        number(how.heading, 'heading', -Infinity, Infinity)
        if (to === undefined) return () => { say({ action, speed: how.speed, heading: how.heading === undefined ? undefined : how.heading - this.turn }); return undefined }
        if (typeof to === 'number') throw new TypeError(`"${action}" goes to a place. For a direction use heading: ${to}.`)
        const read = track(to)
        if (how.heading !== undefined) throw new TypeError('Give `to` or `heading`, not both.')
        return (finish, fail) => {
          // A wave inherits this route. Its steering and arrival must not end the wave.
          const say = (c: Command) => this.tell(c, this.job?.action === 'wave' ? 'wave' : action)
          const arrive = (why?: string) => {
            if (this.job?.action === 'wave') this.job.follow = undefined
            else if (why) fail(why)
            else finish()
          }
          let phase: 'stand' | 'turn' | 'go' | 'stop' = 'stand', top = how.speed ?? 0, tries = 0, asked = 0, since = 0, idle = 0, calm = CALM, spot = read()
          const [still, each] = COASTS
          const turn = (way: number) => { phase = 'turn'; asked = way; since = 0; say({ action: 'stop' }); say({ action: 'turn', heading: way }) }
          return () => {
            const goal = read()
            if (Math.hypot(goal[0] - spot[0], goal[2] - spot[2]) > STIRS) { spot = goal; calm = tries = 0 } else calm++
            const { com, heading: facing, state, speed, contact } = this.now, [x, , z] = this.inside(goal), far = Math.hypot(x - com[0], z - com[2])
            const way = heading(goal), aside = Math.abs(wrap(way - facing)), down = contact.l && contact.r, stands = state === 'stand' && down
            // whoever takes something, puts it down or comes up again is at work, and not stuck
            idle = state === 'stand' && speed < RESTS && far > MISSED && !this.coming ? idle + 1 : 0
            if (idle > STUCK) return say({ action: 'stop' }), arrive(`They did not get to [${goal.map((v) => v.toFixed(2)).join(', ')}].`)
            if (phase === 'stop') {
              if (down && speed < RESTS && calm >= CALM && (far < MISSED || tries >= TRIES)) return arrive()
              if (!stands || speed >= RESTS || far < MISSED) return
              tries++
              phase = 'stand'
            }
            if (phase === 'turn') {
              since++
              if (stands && aside <= FACED) phase = 'stand'
              // the place has moved on, or the order was not heard
              else return void ((Math.abs(wrap(way - asked)) > FACED || (stands && speed < RESTS && since > PAUSE)) && turn(way))
            }
            if (phase === 'stand' && stands) {
              if (far < NEAR) {
                if (calm < CALM) return
                // what was asked for before may have set them off already: they stop, and come back if that took them away. It shows within the next half second
                calm = 0
                return (phase = 'stop'), say({ action: 'stop' })
              }
              // they face the place first, unless there is room to turn to it on the way: near it they would walk round it
              if (aside > Math.max(FACED, far < BENDS ? 0 : far * BEND)) return turn(way)
            }
            phase = 'go'
            top = Math.max(top, speed)
            // past it, or beside it: they stop, and turn to it standing
            if (far < (speed > STEPS ? still + each * speed : NEAR) || (far < 2 && aside > 0.8 && speed > 0.05)) return (phase = 'stop'), say({ action: 'stop' })
            const pace = Math.max(SLOWEST, far * EASE)
            // the last metres of a run are walked
            if (pace < top || (action === 'run' && far < 1.6 * top)) say({ action: 'walk', speed: Math.min(pace, 1.6), heading: way, far })
            else say({ action, speed: how.speed, heading: way, far })
          }
        }
      }
      case 'wave': {
        number(how.width, 'width', 0, 1)
        number(how.speed, 'speed', 0.2, 2.5)
        if (how.side !== undefined && how.side !== 'left' && how.side !== 'right') throw new TypeError('Choose the left or right hand.')
        const previous = this.job
        const follow = how.speed === undefined && (previous?.action === 'walk' || previous?.action === 'wave') ? previous.follow : undefined
        return () => {
          // A run to a place only sends its first command on the next tick.
          // Until then the feet can still be following the preceding walk.
          if (how.speed === undefined && previous?.action === 'run') say({ action: 'stop' })
          say({ action, width: how.width, speed: how.speed, side: how.side === 'left' ? 'l' : 'r' })
          return follow
        }
      }
      case 'talk':
        if (how.turn !== undefined && how.turn !== 0 && how.turn !== 1) throw new TypeError('Choose turn 0 or 1.')
        return () => { say({ action, turn: how.turn }); return undefined }
      case 'point': {
        if (to === undefined || typeof to === 'number') throw new TypeError('Point needs a target in the world.')
        const read = track(to)
        return () => {
          this.aim = read()
          say({ action, to: () => this.inside(this.aim!) })
          return () => { this.aim = read() }
        }
      }
      case 'turn': {
        if (to === undefined || (typeof to === 'number' && !Number.isFinite(to))) throw new TypeError('"turn" needs `to`: a place, or a direction in radians.')
        const goal = typeof to === 'number' ? to - this.turn : heading(checked(placeOf(to), 'to'))
        return (finish) => {
          say({ action: 'stop' })
          say({ action: 'turn', heading: goal })
          return () => void (this.now.state === 'stand' && Math.abs(wrap(this.now.heading - goal)) < 0.05 && this.now.contact.l && this.now.contact.r && finish())
        }
      }
      case 'crouch':
        number(how.depth, 'depth', 0, 1)
        return () => { say({ action: 'crouch', depth: how.depth }); return undefined }
      case 'stairs': {
        if (how.direction !== 'up' && how.direction !== 'down') throw new TypeError('"stairs" needs `direction`: \'up\' or \'down\'.')
        number(how.riser, 'riser', 0.05, 0.22)
        number(how.count, 'count', 1, 100)
        return (finish) => {
          say({ action: 'stairs', direction: how.direction!, riser: how.riser, count: how.count })
          let begun = false
          return () => {
            const on = this.now.state === 'up' || this.now.state === 'down'
            if (on) begun = true
            else if (begun) finish()
          }
        }
      }
      case 'take':
        this.checks(how as Actions['take'])
      // both wait for what movement makes of it
      case 'put':
        return (finish, _, wish) => this.waits(wish!, finish)
      case 'stop':
        return (finish) => { say({ action: 'stop' }); return () => void (this.now.state === 'stand' && this.now.speed < 0.05 && !this.mover.gesturing && finish()) }
    }
  }

  /** where the last thing was to go */
  private to: Taken = 'belly'
  private checks({ thing, to = 'belly', side = 'right' }: Actions['take']): void {
    if (!PLACES.includes(to)) throw new TypeError(`"take" goes to ${PLACES.join(', ')}, not "${to}".`)
    if (side !== 'left' && side !== 'right') throw new TypeError(`\`side\` is 'left' or 'right', not "${side}".`)
    if (thing) loaded(thing)
    else if (!this.mover.has) throw new TypeError('"take" needs a `thing`: { size: [x, y, z], mass }.')
  }
  /** Asks movement to take something or to put it down: what comes of it, or why it cannot be. */
  private wishes(action: Action, how: Actions['take']): Wish | Error | undefined {
    if (action !== 'take' && action !== 'put') return undefined
    const { thing, to = 'belly', side = 'right' } = how, had = this.mover.has && this.load
    const load = had && (!thing || thing === had.given) ? had : { given: thing!, thing: { ...thing!, at: [0, 0, 0], yaw: 0, roll: 0 } as Thing }
    const wish = action === 'put' ? this.mover.putDown() : this.mover.take(load.thing, to, side === 'left' ? 'l' : 'r')
    if (wish.state === 'refused') return wish.error
    // with their hands full the answer is no, and what they have stays theirs
    if (action === 'take' && !had) [this.load, this.to] = [load, to]
    return wish
  }
  private waits(wish: Wish, finish: (is: Wish) => void): () => void {
    return () => {
      if (wish.state === 'thinks' || wish.state === 'goes') return
      // no curves is a fault, too heavy is an answer
      if (wish.error && !this.from.known?.Doing) console.error(wish.error)
      finish(wish)
    }
  }

  tick(sample = false): void {
    // At share zero a picture shows the previous simulation frame.
    // Preserve it only when another tick arrives before the picture.
    this.tickNumber++
    // The mover makes a new frame each tick. Keep references, without
    // copying a pose or fitting skin here. Bound catch-up on long stalls.
    if (sample && ++this.pending > 1) {
      if (this.pending > 5) this.earlier = undefined
      else {
        // During a body change the mover is already upright. Match the
        // easing that pose(0) would have shown before this tick.
        const pose = this.over ? this.over.from(this.before.pose, Math.min(1, this.over.left + TICK / OVER)) : this.before.pose
        ;(this.earlier ??= []).push({ pose, breath: this.before.breath / 2 })
      }
    }
    this.job?.follow?.()
    this.breath = (this.breath + TICK * this.pace) % 1
    if (this.over && (this.over.left -= TICK / OVER) <= 0) this.over = undefined
    this.before = this.now
    this.now = this.mover.advance(TICK, { breath: { phase: this.breath, depth: 1 } })
    const { has } = this.mover
    this.lay = has && this.lies
    this.lies = has && { at: [...has.at], turn: has.turn ? [...has.turn] : [0, Math.sin(has.yaw / 2), 0, Math.cos(has.yaw / 2)] }
  }

  /** The pose between the last two ticks, and how far the chest is raised. Mostly the same object every time. */
  pose(share: number): { pose: SampledPose; breath: number } {
    const a = this.before.pose, b = this.now.pose, out = this.between
    this.share = share
    b.rotations.forEach((q, i) => {
      const p = a.rotations[i], to = (out.rotations[i] ??= [0, 0, 0, 1]), same = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0 ? -1 : 1
      let size = 0
      for (let k = 0; k < 4; k++) size += (to[k] = p[k] * same * (1 - share) + q[k] * share) ** 2
      for (let k = 0; k < 4; k++) to[k] /= Math.sqrt(size)
    })
    for (let k = 0; k < 3; k++) out.translation[k] = a.translation[k] * (1 - share) + b.translation[k] * share
    // each shape is a whole breath in, and the person was made half way
    const { over } = this, pose = over ? over.from(out, Math.min(1, over.left + ((1 - share) * TICK) / OVER)) : out
    const sampled = Object.assign(pose, { tick: this.tickNumber, fromTick: this.tickNumber - this.pending, earlier: this.earlier })
    this.pending = 0
    this.earlier = undefined
    return { pose: sampled, breath: (this.before.breath * (1 - share) + this.now.breath * share) / 2 }
  }

  end(): void { this.job?.end('interrupted') }
}
