/**
 * The one door to the movement of a person. Everybody who moves is made by `move`, from curves everybody shares:
 *
 *   const from = curves(files)            // one address for each of CURVE_FILES; nothing is fetched yet
 *   const m = move(rig, person, from)     // stands at rest at once
 *   m.command({ action: 'walk' })         // obeyed when the curves are here
 *   m.advance(dt).pose
 *
 * The curves of walking, running, first steps and stops are asked for with the first person, those of stairs and of crouching
 * with the first order for them, or ahead of it with `from.bring`. Until they are here somebody stands. When they cannot be had
 * the order is refused with an error that names the address, and somebody stays as they are; the next order asks for them again.
 */
import type { gesture, Request } from './real/gesture.ts'
import type { Action } from './real/gestureFile.ts'
import { deg, wrap } from './real/legs.ts'
import { headFollows } from '../head/gaze.ts'
import type { Person } from '../person/person.ts'
import type { Ask, Told } from './ask.ts'
import { Mover, type Command, type Frame } from './mover.ts'
import { drawOf, type Curves } from './real/gait.ts'
import { Learned } from './real/learned.ts'
import { Known, type Run, type Stairs } from './real/known.ts'
import type { Thing } from './real/acting.ts'
import { People, type Wish } from './real/people.ts'
import type { Side } from './real/legs.ts'
import type { Library } from './real/piece.ts'
import type { Rig } from './solver.ts'
import { CURVE_FILES } from './where.ts'
import type { Flight } from './terrain.ts'
import { checked, type Worn } from './worn.ts'

export { CURVE_FILES }
export type CurveFile = (typeof CURVE_FILES)[number]
/** what can be asked for ahead: `walk` is also running, first steps and stops */
export type Movement = 'walk' | 'stairs' | 'crouch' | 'gesture' | Action
export type Read = (url: string) => Promise<unknown>

/** The curves everybody shares. */
export interface Shared {
  /** Gets the curves of a movement here. Rejects with the address that failed; asking again tries again. */
  bring(what: Movement): Promise<void>
  /** the curves, once those of walking are here */
  readonly known?: Known
}

/** Where something is taken to: before the belly with both hands, on to a shoulder, or into one hand. */
export type Taken = 'belly' | 'shoulder' | 'hand'
export type { Thing, Wish }

/** Somebody who can be told what to do. */
export interface Moving {
  readonly current: Frame
  readonly gesturing: boolean
  readonly time: number
  readonly flights: readonly Flight[]
  readonly told: Told
  /** A promise only when curves have to come first: it ends when the order is obeyed or a newer one took its place, and rejects when they cannot be had. */
  command(c: Command, route?: 'walk' | 'run' | 'wave'): Promise<void> | undefined
  /**
   * Takes `thing` from the floor before the feet, or on to a shoulder when it is before the belly already. Somebody on their way stops first. Its place is written into it from then
   * on, for whoever draws it. `side` is the shoulder or the hand. The answer goes from `thinks`, while it is worked out, to `goes` and to `done` when they have it; `refused` comes
   * with an error that says how large or heavy it may be, and `dropped` when another order took its place.
   */
  take(thing: Thing, to?: Taken, side?: Side): Wish
  /** Sets down what they have, before the feet; `done` once it is there and they stand. */
  putDown(): Wish
  /** what is in the hands, or on its way there or down */
  readonly has?: Thing
  advance(dt: number, ask?: Ask): Frame
  /** What this person wears, as soon as the clothes know it and again when they change. */
  wear(worn?: Worn): void
  ground(x: number, z: number): number
  soles(frame?: Frame): ReturnType<Mover['soles']>
}

const overNet: Read = async (url) => {
  const answer = await fetch(url)
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`)
  return answer.json()
}

/** `read` gets one file of JSON; by default it is fetched. */
export function curves(files: Record<CurveFile, string>, read: Read = overNet): Shared {
  const got = new Map<CurveFile, Promise<unknown>>()
  const get = <T>(name: CurveFile) => {
    let file = got.get(name)
    if (!file) {
      file = read(files[name]).catch((why: unknown) => {
        got.delete(name)
        throw new Error(`The movement could not be read from ${files[name]}: ${why instanceof Error ? why.message : String(why)}`, { cause: why })
      })
      got.set(name, file)
    }
    return file as Promise<T>
  }
  let known: Known | undefined
  const walk = async () => {
    const [gait, run, steps] = await Promise.all([get<Curves>('gait.json'), get<Run>('run.json'), get<Library>('steps.json')])
    return (known ??= new Known(gait, run, steps, {
      stairs: () => get<Stairs>('stairs.json'),
      acts: async () => { const [lib, { Doing }] = await Promise.all([get<Library>('acts.json'), import('./real/doing.ts')]); return { lib, Doing } },
    }))
  }
  return {
    get known() {
      return known
    },
    async bring(what) {
      const all = known ?? (await walk())
      const load = async (action: Action) => {
        if (all.gestures[action]) return
        const name = `${action}.json` as const
        const [data, player] = await Promise.all([get(name), import('./real/gesture.ts')])
        try {
          all.gestures[action] ??= player.readGesture(action, data)
          all.gesture = player.gesture
        } catch (error) {
          got.delete(name)
          throw error
        }
      }
      if (what === 'gesture') await Promise.all([load('wave'), load('talk'), load('point')])
      else if (what === 'wave' || what === 'talk' || what === 'point') await load(what)
      else if (what !== 'walk') await all.need(what === 'stairs' ? 'stairs' : 'acts')
    },
  }
}

/** `at`: seconds on the clock somebody begins with. How they shift their weight goes by it, so whoever is made again takes over the `time` of the one before. */
export const move = (rig: Rig, person: Person, from: Shared, at = 0): Moving => new Someone(rig, person, from, at)

/**
 * A continuous walk for files that may contain only CC0 curves.
 * Skip the recorded starts and stops. Learned evaluates both gaits before mixing,
 * so supply the walk in both slots and expose no other commands.
 */
export function cc0Walk(rig: Rig, person: Person, gait: Curves, requested?: number) {
  const walking = new Learned(rig, person, { ...gait, run: gait.walk }, drawOf(person.seed))
  // A faster command would switch the planner to a run without running curves.
  const speed = Math.min(requested ?? walking.chosen, walking.mover.runSpeed)
  walking.command({ action: 'walk', speed })
  return { speed, atLimit: speed === walking.mover.runSpeed, advance: (dt: number) => walking.advance(dt) }
}

class Someone implements Moving {
  private readonly rig: Rig
  private readonly person: Person
  private readonly from: Shared
  /** stands until the curves are here, and is then carried on by `people` */
  private readonly rest: Mover
  private people?: People
  /** the order that waits for the curves of walking, and the way to face */
  private walking = false
  private wanted?: Command
  private turned?: Command
  private facing?: number
  private worn?: Worn
  constructor(rig: Rig, person: Person, from: Shared, at: number) {
    this.rig = rig
    this.person = person
    this.from = from
    this.rest = new Mover(rig, person)
    this.rest.time = at
    // an order asks for them again and says why they do not come
    if (!this.begin()) from.bring('walk').then(() => this.begin(), () => {})
  }
  private begin() {
    const { known } = this.from
    if (!known) return false
    if (this.people) return true
    this.people = new People(this.rig, this.person, known, drawOf(this.person.seed), this.rest)
    this.people.wear(this.worn)
    for (const c of [this.turned, this.wanted])
      // `obey` is the one to say what could not be had
      if (c) this.people.command(c)?.catch(() => {})
    return true
  }
  private get now() {
    return this.people ?? this.rest
  }
  private play?: ReturnType<typeof gesture>
  private pending?: Request
  private leaving: ReturnType<typeof gesture>[] = []
  private shown?: Frame
  get gesturing() {
    return !!this.pending || !!this.play || this.leaving.some(g => !g.done)
  }
  get current() {
    return this.shown ?? this.now.current
  }
  get time() {
    return this.now.time
  }
  get flights() {
    return this.now.flights
  }
  get told() {
    const { told } = this.now
    // nobody turns while standing at rest
    return this.people || this.facing === undefined ? told : { ...told, arrived: Math.abs(wrap(this.facing - this.rest.current.heading)) < 0.05 }
  }
  /** what is asked for before its curves are here */
  private asked?: { is: Wish }
  private drops() {
    if (this.asked) this.asked.is.state = 'dropped'
    this.asked = undefined
  }
  take(thing: Thing, to: Taken = 'belly', side: Side = 'r'): Wish {
    const ask = (p: People) => p.asks(to === 'hand' ? 'pick' : 'lift', thing, to !== 'belly' && side)
    this.drops()
    if (this.people) {
      // what is known without the curves is said at once: too heavy, or on the stairs
      const now = ask(this.people)
      if (now.state === 'refused') return now
      if (this.from.known?.Doing) {
        this.walking = false
        this.release()
        return now
      }
    }
    this.walking = false
    this.release()
    const is: Wish = { state: 'thinks' }, mine = (this.asked = { is })
    this.wanted = undefined
    this.from.bring('crouch').then(() => {
      if (this.asked !== mine) return
      this.asked = undefined
      this.begin()
      // from here on the answer is that of the one who does it
      const now = ask(this.people!)
      this.follows = { is, now }
    }, (why: Error) => {
      if (this.asked !== mine) return
      this.asked = undefined
      Object.assign(is, { state: 'refused', error: why })
    })
    return is
  }
  private follows?: { is: Wish; now: Wish }
  putDown() {
    this.drops()
    if (this.people) return this.people.putDown()
    return { state: 'refused', error: new Error('nobody can put down what they do not have') } satisfies Wish
  }
  get has() {
    return this.people?.has
  }
  private turning?: { heading: number; wait: boolean }
  private release() {
    this.turning = undefined
    this.pending = undefined
    if (this.play) {
      this.play.stop()
      if (this.play.started) this.leaving.push(this.play)
      this.play = undefined
    }
  }
  private start(c: Request) {
    const file = this.from.known?.gestures[c.action], player = this.from.known?.gesture
    if (!file || !player) throw new Error('No source for ' + c.action)
    const { seed, age } = this.person
    const play = player(this.rig, seed, file.pieces, c, file.point, headFollows(seed, Math.max(0, age - 40) / 40))
    this.begin()
    this.pending = undefined
    this.play = play
  }
  /** Recheck the bearing after braking and every time the feet land. A moving
   * target can leave the reach before a hand has even been chosen. */
  private face(frame: Frame, heading: number) {
    const play = this.play, request = play?.request
    if (!play || request?.action !== 'point') return true
    const angle = wrap(heading - frame.heading)
    if (this.turning && frame.state === 'stand' && Math.abs(wrap(this.turning.heading - frame.heading)) < 5 * deg) this.turning = undefined
    const turn = this.turning
    // The same arm keeps its reach through small oscillations at either edge.
    const margin = play.side ? 3 : turn ? -8 : 0
    const beyond = Math.abs(angle) > play.turnBeyond + margin * deg
    const across = play.side && (play.side === 'l' ? angle : -angle) < -10 * deg
    if (play.started && (beyond || across)) {
      this.release()
      this.start(request)
      this.turning = turn
    }
    // A new target may already be in reach while the feet still have an
    // order to turn away from it. Replace that order before lifting the arm.
    const correction = turn ? Math.abs(wrap(heading - turn.heading)) : 0
    const redirect = correction > 15 * deg
    if (beyond || redirect) {
      // A forward reach can start during braking. Wait for the stop only
      // when the feet need a new heading, then measure it again.
      if (!play.started && !turn && (frame.state !== 'stand' || frame.speed > 0.08)) return false
      if (!turn || redirect) {
        this.people!.command({ action: 'turn', heading })
        // Wait for a reversal, not for every small correction during pursuit.
        // A walking target can move on before the feet ever catch up.
        this.turning = { heading, wait: !beyond && !play.started && correction > play.turnBeyond }
      }
      // Keep animating an existing reach when only the feet change course.
      return this.play === play && play.started && !beyond
    }
    // Stop brakes a stride but leaves the heading of a pivot in force. Cancel
    // that heading once, before the new reach starts following its target.
    if (play.fresh && !turn && frame.state === 'walk' && frame.step.l.speed === 0 && frame.step.r.speed === 0)
      this.people!.command({ action: 'turn', heading: frame.heading })
    return !turn?.wait || play.started
  }
  private async load(c: Request) {
    this.pending = c
    try {
      await this.from.bring(c.action)
      if (this.pending === c) this.start(c)
    } catch (error) {
      if (this.pending !== c) return
      this.pending = undefined
      throw error
    }
  }
  command(c: Command, route?: 'walk' | 'run' | 'wave') {
    if (c.action === 'wave' || c.action === 'talk' || c.action === 'point') {
      this.drops()
      const updating = this.play?.update(c)
      // A stride can still look like a walk after a stop, a crouch or a lift.
      // Keep the requested pace, including when the first step has yet to start.
      let step: Promise<void> | undefined
      if (c.action === 'wave' && c.speed !== undefined) step = this.steer({ action: 'walk', speed: c.speed })
      else if (!updating && (c.action !== 'wave' || !this.walking)) this.steer({ action: 'stop' })
      if (updating) return step
      this.release()
      const ready = this.from.known?.gestures[c.action] ? void this.start(c) : this.load(c)
      return step ? Promise.all([step, ready]).then(() => {}) : ready
    }
    // The last steps of a run are walked, but the order is still a run.
    // Only a walk can hand its route to a wave, which then steers the feet.
    if (route !== 'wave') this.release()
    return this.steer(c, route)
  }
  private steer(c: Command, route?: 'walk' | 'run' | 'wave') {
    this.walking = c.action === 'walk' && route !== 'run'
    if (c.action !== 'turn') this.drops()
    if (this.people) return this.people.command(c)
    if (c.action === 'stop') return void (this.wanted = undefined)
    if (c.action === 'turn') this.turned = c
    else this.wanted = c
    return this.obey(c)
  }
  private async obey(c: Command) {
    const what: Movement = c.action === 'stairs' || c.action === 'crouch' ? c.action : 'walk'
    try {
      await this.from.bring(what)
    } catch (why) {
      if (this.wanted !== c && this.turned !== c) return
      if (c.action === 'turn') this.turned = undefined
      else this.wanted = undefined
      throw why
    }
    this.begin()
  }
  advance(dt: number, ask?: Ask) {
    if (this.people) {
      const f = this.people.advance(dt, ask), { follows } = this
      if (follows) Object.assign(follows.is, follows.now)
      // New orders start on this tick. Blend over the outgoing pose as it settles.
      const spot = this.play?.focus(f), ready = !spot || this.face(f, spot.heading)
      let base = f
      if (this.leaving.length) {
        for (const previous of this.leaving) base = previous.advance(base, dt)
        this.leaving = this.leaving.filter(g => !g.finished)
      }
      this.shown = ready && this.play ? this.play.advance(base, dt, spot) : base === f ? undefined : base
      return this.shown ?? f
    }
    this.facing = ask?.face
    return this.rest.advance(dt, ask && { ...ask, face: undefined, lead: undefined })
  }
  wear(worn?: Worn) {
    this.worn = checked(worn)
    this.people?.wear(worn)
  }
  ground(x: number, z: number) {
    return this.now.ground(x, z)
  }
  soles(frame?: Frame) {
    return this.now.soles(frame)
  }
}
