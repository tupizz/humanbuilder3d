/**
 * One person waiting: decides what they want in this tick and says why. Feet, hips and balance are the engine's;
 * trunk, head and arms come from the learned wait and are laid over its pose.
 */
import type { Arm } from '../body/joints.ts'
import type { Ask, Hand } from '../motion/ask.ts'
import type { Frame, Side } from '../motion/mover.ts'
import type { Rig } from '../motion/solver.ts'
import type { Measures } from '../person/measure.ts'
import { clamp, type Person } from '../person/person.ts'
import { Attend, feetHeading } from './attend.ts'
import { createChance, deg, Soft, wrap, type Chance } from './chance.ts'
import { apart, lay, trunkOf, twistOf, withArms, type Upper } from './lay.ts'
import { mannerOf, type Manner } from './manner.ts'
import { Notice, type Seen } from './notice.ts'
import type { Ball } from './shape.ts'
import { Stance, type Resting } from './stance.ts'
import { Touch, type Fit } from './touch.ts'
import { Wait, type Moment, type Rest } from './wait.ts'

export type { Seen } from './notice.ts'

/** seconds between two things that nobody caused, and in which somebody beside waits with their own */
const QUIET = 2, STIRRED = 0.7
/** seconds between the small steps of two people beside each other */
const STEPS = 1.3
/** a small adjustment while nothing happens: how far a loose hand closes and bends, the trunk straightens, radians, and the hips shift, metres */
const SMALL = { fist: 0.25, wrist: 0.16, turn: 0.12, trunk: 0.022, sway: 0.012 }

/** Radians a second that the chest turns over the hips at most, and how fast it closes in: while a hand lies on a hip, since the shirt goes with the chest and would be drawn away under that hand; of whoever stands, with the hips and what they do together, no faster than the recorded people; and on the way round, where it goes along with what the engine does and only what it is behind is closed in on: else it stops in one tick as it gets there. */
const CHEST = { held: { most: 8.5 * deg, closing: 5 }, stands: { most: 55 * deg, closing: 12 }, goes: { most: 300 * deg, closing: 20 } }
/** seconds in which whoever sets off or stops gets from one of these to the other */
const LOOSENS = 0.25
/** Seconds in which a look goes over to somebody's own or back: at least, and for every radian that the head then has to go, so that it does not outrun the recorded ones. */
const LOOK = { least: 0.5, round: 0.0123 / deg }
/** how much a leg that swings draws at the shirt over the hip, of what a trunk that bends does */
const SWINGS = 0.25

export class Life {
  now: { resting: Resting; looking: string; why: string }
  /** what began in this tick, for tests and films */
  began?: string
  readonly manner: Manner
  private readonly stance: Stance
  private readonly notice: Notice
  private readonly attend: Attend
  private readonly lungs: Chance
  private readonly breaths: number
  private breath = { phase: 0, depth: 1, rate: 0 }
  private sinceEvent = 0
  private sinceStep = 9
  /** the small adjustment under way or the next one: seconds since it began, how long it takes, and which hand */
  private small: { at: number; length: number; side: Side }
  private readonly ease: Chance
  private readonly wait: Wait
  private moment: Moment
  private touch?: Touch
  /** people beside each other have their arms worked out in turns */
  private readonly turn: number
  /** nobody sees this person yet: their arms go as recorded, through whatever is there */
  unseen = false
  /** what is newly known of this body, until both hands hang, and the arms of the tick before */
  private known?: Fit
  private arm?: { l: Arm; r: Arm }
  /** how much of the learned wait shows in trunk, look and arms */
  private readonly trunk = new Soft(1)
  private readonly look = new Soft(1, LOOK.least)
  /** how far the engine has the head from where the learned wait has it, radians */
  private apart = 0
  private readonly arms = new Soft(1)
  /** how far the chest was turned in the tick before, and how trunk and legs were bent */
  private twist?: number
  /** where it was to be then */
  private aim = 0
  private bent: number[] = []
  /** which way the hips were turned then */
  private hips = 0
  /** how far the chest is let go as on the way round, 0 to 1 */
  private loosened = 0
  /** the way the learned back takes for straight ahead */
  private readonly facing = new Soft(0)
  /** how far trunk and arms take the centre of mass from where the engine had it, metres to the left and ahead of the feet */
  private readonly carried = [new Soft(0), new Soft(0)]

  constructor(person: Person, measures: Measures, { id, attention = 0.7, fit, beside = [] }: { id: string; attention?: number; fit?: Fit; beside?: Life[] }) {
    this.manner = mannerOf(person, measures, id, attention, beside.map((b) => b.manner.turn))
    this.stance = new Stance(person.seed, id, person.age)
    this.wait = new Wait(person, id, beside.map((b) => b.rest))
    this.moment = this.wait.step(0, false)
    this.turn = beside.length
    if (fit) this.touch = new Touch(fit, this.turn)
    this.notice = new Notice(person.seed, id, person.age, attention)
    this.attend = new Attend(person.seed, id, person.age, attention, this.manner)
    this.ease = createChance(person.seed, `${id}/ease`)
    this.small = this.nextSmall()
    this.lungs = createChance(person.seed, `${id}/breath`)
    this.breaths = this.lungs.range(12, 16) / 60
    this.breath = { phase: this.lungs.next(), depth: 1, rate: this.breaths }
    this.now = { resting: this.stance.resting, looking: 'far', why: this.wait.why }
  }

  /** From the start both hands hang, until somebody knows how they lie on this body. */
  loose(): void {
    this.wait.loose()
    this.moment = this.wait.step(0, false)
  }

  /** How the hands lie on this body is known: from the next change on they rest anywhere. Hands that lie somewhere by what was known before come down first, in their own time. */
  hands(fit: Fit): void {
    this.known = fit
    this.wait.lower()
  }

  private learn(): void {
    if (!this.known || this.wait.holding) return
    this.touch = new Touch(this.known, this.turn)
    if (this.arm) this.touch.take(this.arm.l, this.arm.r)
    this.known = undefined
    this.wait.anywhere()
  }

  /** This person has just begun something, or their arms are on the way. */
  get stirred() {
    return Math.min(this.sinceEvent, this.sinceStep) < STIRRED || this.wait.moving
  }

  /** This person has just put a foot somewhere else. */
  get stepping() {
    return this.sinceStep < STEPS
  }

  /** This person is about to move an arm. */
  get soon() {
    return this.wait.soon
  }

  /** How their arms rest. */
  get rest(): Rest {
    return this.wait.rest
  }

  /** `seen` is in the frame the person moves in: the same as the poses. `crowded`: somebody beside has just begun something. `beside`: how they rest. `stepping`: one of them has just moved a foot. */
  step(dt: number, frame: Frame, seen: Seen[], crowded = false, beside: Rest[] = [], stepping = false): Ask {
    const { stance, attend, wait } = this
    this.sinceEvent += dt
    this.sinceStep += dt
    this.began = undefined
    const turning = attend.turning, quiet = this.sinceEvent > QUIET && !turning && !crowded

    const noticed = this.notice.step(dt, seen, (s) => attend.away(frame, s) > Math.PI / 2)
    const fresh = noticed.find((s) => s.id !== attend.looking || attend.glancing)
    if (fresh) {
      attend.watch(fresh, `the ${fresh.id} moved`)
      this.start(attend.why)
    } else if (quiet && attend.wander(frame, seen)) this.start(attend.why)

    const watched = attend.looking
    const gaze = attend.step(dt, frame, seen)
    if (watched !== 'far' && attend.looking === 'far') this.goOn(attend.why)
    if (attend.turning && !turning) {
      stance.turning()
      wait.hang()
    } else if (turning && !attend.turning) this.goOn(stance.settle(frame, attend.face))

    if (this.touch?.lost) wait.hang()
    this.moment = wait.step(dt, quiet && !this.began && !attend.busy && !attend.turning, beside, crowded)
    if (wait.began) this.start(wait.why)
    const stand = stance.step(dt, frame, this.moment, crowded, stepping)
    if (stance.stepped) this.sinceStep = 0
    // the hips make up for what the learned trunk and arms weigh
    const sway: [number, number] = [stand.sway[0] - this.carried[0].value, stand.sway[1] - this.carried[1].value]
    const still = attend.turning ? 0 : 1
    this.trunk.step(still, dt)
    // arms that lie on each other come apart before the engine has them
    this.arms.step(wait.holding ? 1 : still, dt)
    this.look.step(attend.busy ? 0 : still, dt, Math.max(LOOK.least, LOOK.round * this.apart))

    this.breath.phase += dt * this.breath.rate
    if (this.breath.phase >= 1) this.breath = { phase: this.breath.phase - 1, depth: this.lungs.range(0.85, 1.15), rate: this.breaths * this.lungs.range(0.9, 1.1) }
    this.small.at += dt
    if (this.small.at > this.small.length) this.small = this.nextSmall()
    sway[0] += this.adjusting * SMALL.sway * (this.small.side === 'l' ? 1 : -1)
    this.now = { resting: stance.resting, looking: attend.looking, why: this.now.why }
    const [l, r] = this.manner.hands
    return {
      ...gaze,
      lead: { chest: gaze.lead!.chest, hips: gaze.lead!.hips + this.moment.hips * this.look.value },
      stand: { ...stand, sway },
      rest: { l: { kind: 'side', loose: 0.4, hand: l }, r: { kind: 'side', loose: 0.6, hand: r } },
      turn: this.manner.turn,
      breath: { phase: this.breath.phase, depth: this.breath.depth },
    }
  }

  private nextSmall() {
    return { at: -this.ease.range(3, 8), length: this.ease.range(1.3, 2.2), side: this.ease.chance(0.5) ? 'l' : 'r' } as const
  }
  /** How far the small adjustment is, 0 to 1 and back. */
  private get adjusting() {
    const { at, length } = this.small
    return at > 0 ? Math.sin((Math.PI * at) / length) ** 2 : 0
  }

  /** The pose the engine made of the wish, with the learned trunk, head and arms on it. `near`: what is close of other people. */
  finish(dt: number, rig: Rig, frame: Frame, near: Ball[] = []): Frame {
    const { hold } = this.moment, [l, r] = this.manner.hands
    // the feet change their heading at once when one lifts; the back follows softly
    const facing = this.facing.step(this.facing.value + wrap(feetHeading(frame) - this.facing.value), dt)
    const taken = { trunk: this.trunk.value, head: this.look.value, arms: this.arms.value }
    if (Math.max(taken.trunk, taken.head, taken.arms) < 0.001) {
      this.touch?.forget()
      this.arm = undefined
      this.twist = undefined
      // nothing learned is left to see, and it is laid all the same: `lay` also tilts a head that looks down
      return this.clear(rig, lay(rig, frame, this.moment.upper, facing, { trunk: 0, head: 0, arms: 0 }), dt)
    }
    // bent arms close the fingers a little
    const small = this.adjusting, { trunk } = this.moment.upper, upper = { ...this.moment.upper, trunk: { ...trunk, flex: trunk.flex - SMALL.trunk * small } }
    const hang = (arm: Arm, own: Hand, by: number): Arm => ({ ...arm, wrist: own.wrist! + SMALL.wrist * by, deviation: own.deviation, pronation: own.turn! + SMALL.turn * by, fist: SMALL.fist * by + 0.06 + 0.4 * own.curl + 0.1 * Math.min(1, (arm.elbow ?? 0) / 1.4) })
    const own = { ...upper, l: hang(upper.l, l, this.small.side === 'l' ? small : 0), r: hang(upper.r, r, this.small.side === 'r' ? small : 0) }, twist = this.turned(twistOf(frame, own, facing, taken), frame, own, dt)
    this.apart = apart(frame, own, facing)
    this.learn()
    const arms = (this.arm = (this.unseen ? undefined : this.touch?.free(trunkOf(rig, frame, own, facing, taken, twist), own.l, own.r, hold, dt, near)) ?? own)
    const done = lay(rig, frame, { ...upper, l: arms.l, r: arms.r }, facing, taken, twist)
    const x = done.com[0] - frame.com[0], z = done.com[2] - frame.com[2], sin = Math.sin(facing), cos = Math.cos(facing)
    // on the way round the engine has its own balance
    const settled = taken.trunk ** 2
    this.carried[0].step((x * cos - z * sin) * settled, dt)
    this.carried[1].step((x * sin + z * cos) * settled, dt)
    return this.clear(rig, done, dt, taken.arms > 0.999)
  }

  /** The chest goes round slowly while a hand lies on a hip, and slower still while trunk or legs draw at the shirt too; head and neck make up for it. */
  private turned(to: number, { angles, state }: Frame, { trunk }: Upper, dt: number): number {
    const { l, r } = this.moment.hold, held = Math.max(l.hip, r.hip), was = this.bent
    this.loosened = clamp(this.loosened + (state === 'stand' ? -dt : dt) / LOOSENS, 0, 1)
    const turn = angles.pelvis?.turn ?? 0, hips = wrap(turn - this.hips) * (1 - held) * (1 - this.loosened), of = (k: 'most' | 'closing') => CHEST.stands[k] + (CHEST.goes[k] - CHEST.stands[k]) * this.loosened
    this.hips = turn
    this.bent = [(angles.spine?.flex ?? 0) + trunk.flex * this.trunk.value, trunk.side, ...[angles.l, angles.r].flatMap((side) => [side?.leg?.flex ?? 0, side?.leg?.abd ?? 0].map((v) => v * SWINGS))]
    const along = wrap(to - this.aim) * this.loosened
    this.aim = to
    if (this.twist === undefined) return (this.twist = to)
    const bends = Math.hypot(...this.bent.map((v, i) => v - was[i])) / dt, slow = Math.sqrt(Math.max(CHEST.held.most ** 2 - bends ** 2, deg ** 2))
    const most = slow ** held * of('most') ** (1 - held) * dt, share = Math.min(1, CHEST.held.closing ** held * of('closing') ** (1 - held) * dt)
    return (this.twist += clamp(along + (to - this.twist - along) * share, -most - hips, most - hips))
  }

  /** A leg that swings out in a turn meets the arm the engine lets hang. `own`: the arms are those of the learned wait, which are in nothing. */
  private clear(rig: Rig, frame: Frame, dt: number, own = false): Frame {
    const l = frame.angles.l?.arm ?? {}, r = frame.angles.r?.arm ?? {}, arms = this.unseen ? undefined : own ? this.touch?.back(l, r, dt) : this.touch?.outside(frame.world, l, r, this.moment.hold, dt)
    return arms ? withArms(rig, frame, arms) : frame
  }

  private start(why: string) {
    this.began = why
    this.goOn(why)
  }

  /** the next part of what already began */
  private goOn(why: string) {
    this.now.why = why
    this.sinceEvent = 0
  }
}
