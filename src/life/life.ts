/** One person waiting: decides what they want in this tick and says why. How the body does it is the engine's. */
import type { Ask } from '../motion/ask.ts'
import type { Frame } from '../motion/mover.ts'
import type { Measures } from '../person/measure.ts'
import type { Person } from '../person/person.ts'
import { Attend } from './attend.ts'
import { createChance, type Chance } from './chance.ts'
import { mannerOf, type Manner } from './manner.ts'
import { Notice, type Seen } from './notice.ts'
import { Stance, type Resting } from './stance.ts'

export type { Seen } from './notice.ts'

/** seconds between two things that nobody caused, and from a look to a change of weight */
const QUIET = 2, AFTER_LOOK = 1.5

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
  private sinceLook = 0

  constructor(person: Person, measures: Measures, { id, attention = 0.7 }: { id: string; attention?: number }) {
    this.manner = mannerOf(person, measures, id, attention)
    this.stance = new Stance(person.seed, id, person.age, this.manner.hands)
    this.notice = new Notice(person.seed, id, person.age, attention)
    this.attend = new Attend(person.seed, id, person.age, attention, this.manner.neck)
    this.lungs = createChance(person.seed, `${id}/breath`)
    this.breaths = this.lungs.range(12, 16) / 60
    this.breath = { phase: this.lungs.next(), depth: 1, rate: this.breaths }
    this.now = { resting: this.stance.resting, looking: 'far', why: this.stance.why }
  }

  /** `seen` is in the frame the person moves in: the same as the poses of the engine. */
  step(dt: number, frame: Frame, seen: Seen[]): Ask {
    const { stance, attend } = this
    this.sinceEvent += dt
    this.sinceLook += dt
    this.began = undefined
    const turning = attend.turning

    const noticed = this.notice.step(dt, seen, (s) => attend.away(frame, s) > Math.PI / 2)
    const fresh = noticed.find((s) => s.id !== attend.looking || attend.glancing)
    if (fresh) {
      attend.watch(fresh, `the ${fresh.id} moved`)
      this.start(attend.why, true)
    } else if (this.sinceEvent > QUIET && !turning) {
      if (stance.tired && this.sinceLook > AFTER_LOOK) {
        stance.next()
        this.start(stance.why)
      } else if (attend.wander(frame, seen)) this.start(attend.why, true)
      else if (stance.fidgets()) this.start('a hand had hung there long enough')
    }

    const watched = attend.looking
    const gaze = attend.step(dt, frame, seen)
    if (watched !== 'far' && attend.looking === 'far') this.goOn(attend.why, true)
    if (attend.turning) stance.turning()
    else if (turning) {
      stance.settle(frame, attend.face)
      this.goOn(stance.why)
    }
    const { arms } = stance
    const stand = stance.step(dt, frame)

    this.breath.phase += dt * this.breath.rate
    if (this.breath.phase >= 1) this.breath = { phase: this.breath.phase - 1, depth: this.lungs.range(0.85, 1.15), rate: this.breaths * this.lungs.range(0.9, 1.1) }
    this.now = { resting: stance.resting, looking: attend.looking, why: this.now.why }
    return { ...gaze, stand, rest: arms, turn: this.manner.turn, breath: { phase: this.breath.phase, depth: this.breath.depth } }
  }

  private start(why: string, look = false) {
    this.began = why
    this.goOn(why, look)
  }

  /** the next part of what already began */
  private goOn(why: string, look = false) {
    this.now.why = why
    this.sinceEvent = 0
    if (look) this.sinceLook = 0
  }
}
