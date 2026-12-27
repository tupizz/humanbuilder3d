/** Which leg somebody rests on, for how long, and what feet and hands do when that changes. */
import type { ArmRest, FreeFoot, Hand } from '../motion/ask.ts'
import type { Frame, Side } from '../motion/mover.ts'
import { createChance, deg, ease, wrap, type Chance } from './chance.ts'

export type Resting = 'even' | Side
export interface StanceWish { left: number; sway: [number, number]; free?: FreeFoot }

/** seconds spent even and on one leg, and the least of either */
const EVEN = 24, LEG = 14, LEAST = 4
/** seconds until a hand finds another place by itself */
const HAND = 15
const other = (s: Side): Side => (s === 'l' ? 'r' : 'l')

export class Stance {
  resting: Resting = 'even'
  why = 'arrived here'
  arms: Record<Side, ArmRest>
  private readonly old: boolean
  private readonly pick: Chance
  private readonly hands: Chance
  private readonly drift: Chance
  /** the hands that hang now come first: left, right, and those not in use */
  private readonly grips: Hand[]
  private left = 0.5
  private from = 0.5
  private to = 0.5
  private clock = 0
  private crossing = 0
  private wait: number
  private fidget: number
  private free?: FreeFoot
  private placed = true
  private slow: [number, number] = [0, 0]
  private sway: [number, number] = [0, 0]

  constructor(seed: number, id: string, age: number, grips: Hand[]) {
    this.old = age > 65
    this.grips = [...grips]
    this.pick = createChance(seed, `${id}/stance`)
    this.hands = createChance(seed, `${id}/hands`)
    this.drift = createChance(seed, `${id}/sway`)
    const loose = this.hands.next()
    this.arms = { l: { kind: 'side', loose }, r: { kind: 'side', loose: (loose + this.hands.range(0.3, 0.7)) % 1 } }
    if (this.hands.chance(0.4)) this.arms[this.hands.chance(0.5) ? 'l' : 'r'].kind = 'front'
    this.arms.l.hand = this.grips[0]
    this.arms.r.hand = this.grips[1]
    this.fidget = this.hands.long(HAND)
    // somebody met in the middle of their wait: as likely on a leg as they are over a long time
    if (this.pick.chance(this.old ? 0.1 : 0.42)) this.change(this.pick.chance(0.5) ? 'l' : 'r', 'the leg they rest on')
    this.wait = this.crossing + Math.max(LEAST, this.pick.long(this.resting === 'even' ? EVEN : LEG) * this.pick.next())
  }

  get tired() {
    return this.clock >= this.wait
  }

  /** The weight goes over to the next rest. */
  next() {
    const { pick, resting } = this
    if (resting === 'even') {
      const leg = pick.chance(this.old ? 0.12 : 0.75)
      const side = pick.chance(0.5) ? 'l' : 'r'
      this.change(leg ? side : 'even', leg ? 'standing even had lasted enough' : 'the feet asked for a little change')
    } else this.change(pick.chance(0.6) ? 'even' : other(resting), `the ${resting === 'l' ? 'left' : 'right'} leg had enough`)
    for (const side of ['l', 'r'] as const) if (this.hands.chance(1 / 3)) this.moveHand(side)
  }

  /** A hand that has hung long enough moves. Returns true when it does. */
  fidgets(): boolean {
    if (this.fidget > 0) return false
    this.fidget = this.hands.long(HAND)
    this.moveHand(this.hands.chance(0.5) ? 'l' : 'r')
    return true
  }

  /** Turned round, the foot that went first still points behind: the weight goes to the other one and it is brought round. */
  settle(frame: Frame, face: number) {
    const behind = (s: Side) => Math.abs(wrap(frame.step[s].heading - face))
    const side: Side = behind('l') > behind('r') ? 'l' : 'r'
    // having arrived, most people drop onto a leg even with both feet in place
    const left = behind(side) >= 6 * deg
    if (!left && !this.pick.chance(this.old ? 0.4 : 0.8)) return
    this.change(other(side), left ? 'one foot was left behind by the turn' : 'they had come round and let themselves rest')
    this.crossing = 0.8
    if (this.old) this.wait = this.crossing + LEAST
  }

  /** On the way round nobody rests on a leg. */
  turning() {
    if (this.resting !== 'even') this.change('even', 'turning round')
    this.wait = Math.max(this.wait, this.clock + LEAST)
  }

  step(dt: number, frame: Frame): StanceWish {
    this.clock += dt
    this.fidget -= dt
    this.left = this.from + (this.to - this.from) * ease(this.clock / this.crossing)
    if (!this.placed && this.clock >= this.crossing && this.resting !== 'even') {
      this.free = this.place(frame, this.resting)
      this.placed = true
    }
    for (const k of [0, 1] as const) {
      this.slow[k] += -0.5 * this.slow[k] * dt + Math.sqrt(dt) * this.drift.normal()
      this.sway[k] += (this.slow[k] * 0.0035 - this.sway[k]) * 1.5 * dt
    }
    return { left: this.left, sway: [...this.sway], free: this.free }
  }

  private change(to: Resting, why: string) {
    const { pick } = this
    this.resting = to
    this.why = why
    this.from = this.left
    this.to = to === 'even' ? pick.range(0.45, 0.55) : to === 'l' ? pick.range(0.84, 0.88) : pick.range(0.12, 0.16)
    this.crossing = pick.range(1.2, 2.6)
    this.clock = 0
    this.free = undefined
    this.placed = false
    this.wait = this.crossing + Math.max(LEAST, pick.long(to === 'even' ? EVEN : LEG))
  }

  /** Of a few places for the free foot, the one that brings the person back to where they began. */
  private place(frame: Frame, over: Side): FreeFoot {
    const { pick } = this
    const foot = frame.step[over], sin = Math.sin(foot.heading), cos = Math.cos(foot.heading)
    const aside = over === 'l' ? -1 : 1
    const width = Math.abs((frame.step.l.x - frame.step.r.x) * cos - (frame.step.l.z - frame.step.r.z) * sin)
    let best: FreeFoot | undefined, far = Infinity
    for (let i = 0; i < 4; i++) {
      const free = { ahead: pick.range(0.02, 0.09) * (pick.chance(0.5) ? 1 : -1), out: pick.range(0, 0.04), turn: pick.range(8, 20) * deg }
      const x = foot.x + (cos * aside * width + sin * free.ahead) / 2, z = foot.z + (-sin * aside * width + cos * free.ahead) / 2
      const away = Math.hypot(x, z)
      if (away < far) (far = away), (best = free)
    }
    return best!
  }

  private moveHand(side: Side) {
    const { hands, arms } = this
    const front = arms[side].kind === 'side' && arms[other(side)].kind === 'side' && hands.chance(0.4)
    const at = side === 'l' ? 0 : 1, spare = this.grips.splice(2, 1)[0]
    this.grips.push(this.grips[at])
    this.grips[at] = spare
    arms[side] = { kind: front ? 'front' : 'side', loose: (arms[other(side)].loose + hands.range(0.25, 0.75)) % 1, hand: spare }
  }
}
