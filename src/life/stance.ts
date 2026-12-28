/** Which leg carries: the learned wait says, and after a turn the feet are put in order first. */
import type { FreeFoot } from '../motion/ask.ts'
import type { Frame, Side } from '../motion/mover.ts'
import { createChance, deg, ease, Soft, wrap, type Chance } from './chance.ts'
import type { Moment } from './wait.ts'

export type Resting = 'even' | Side
export interface StanceWish { left: number; sway: [number, number]; free?: FreeFoot }

/** seconds the feet need for themselves after a turn, and seconds on a leg before the other foot moves: from and to */
const SETTLED = 5.6, LOADED = [0.35, 1.2] as const
/** metres: nine of ten steps of people who wait are longer than 0.037, half of them than 0.08 */
const WORTH = 0.05
const other = (s: Side): Side => (s === 'l' ? 'r' : 'l')

/** metres a recorded sway goes forward at most: the engine already stands with the mass 5 cm ahead of the ankles */
const AHEAD = 0.03

export class Stance {
  /** a free foot was put somewhere in this tick */
  stepped = false
  private readonly old: boolean
  private readonly pick: Chance
  /** how much of the learned wait is in the legs, none on the way round */
  private readonly learned = new Soft(1)
  private round = false
  private from = 0.5
  private to = 0.5
  private clock = SETTLED
  private over?: Side
  private held = 0
  private loaded = 0.5
  private free?: FreeFoot

  constructor(seed: number, id: string, age: number) {
    this.old = age > 65
    this.pick = createChance(seed, `${id}/stance`)
  }

  get resting(): Resting {
    return this.over ?? 'even'
  }

  /** On the way round nobody rests on a leg. */
  turning() {
    this.round = true
    this.from = this.to = 0.5
    this.free = undefined
  }

  /** Turned round, the foot that went first still points behind: the weight goes to the other one and it is brought round. */
  settle(frame: Frame, face: number): string {
    this.round = false
    const behind = (s: Side) => Math.abs(wrap(frame.step[s].heading - face))
    const side: Side = behind('l') > behind('r') ? 'l' : 'r'
    // having arrived, most people drop onto a leg even with both feet in place
    const left = behind(side) >= 6 * deg
    if (!left && !this.pick.chance(this.old ? 0.4 : 0.8)) return 'they had come round'
    this.from = 0.5
    this.to = other(side) === 'l' ? this.pick.range(0.84, 0.88) : this.pick.range(0.12, 0.16)
    this.clock = 0
    return left ? 'one foot was left behind by the turn' : 'they had come round and let themselves rest'
  }

  /** `stepping`: somebody beside has just moved a foot, so this one waits, even after a turn. `crowded`: they have just begun anything. */
  step(dt: number, frame: Frame, now: Moment, crowded: boolean, stepping: boolean): StanceWish {
    this.clock += dt
    this.stepped = false
    const settling = this.clock < SETTLED, share = this.learned.step(this.round || settling ? 0 : 1, dt)
    const own = this.from + (this.to - this.from) * ease(this.clock / 0.8)
    const left = own + (Math.min(0.87, Math.max(0.13, now.left)) - own) * share
    const over: Side | undefined = this.round ? undefined : left > 0.74 ? 'l' : left < 0.26 ? 'r' : undefined
    this.held = over && over === this.over ? this.held + dt : 0
    if (over !== this.over) {
      this.free = undefined
      this.loaded = this.pick.range(...LOADED)
    }
    this.over = over
    if (over && !this.free && this.held > this.loaded && !stepping && (settling || (now.steady && !crowded))) {
      this.free = this.place(frame, over)
      this.stepped = !!this.free
    }
    return { left, sway: [0, (now.ahead > 0 ? AHEAD * Math.tanh(now.ahead / AHEAD) : now.ahead) * share], free: this.free }
  }

  /** Of a few places for the free foot that are worth a step, the one that brings the person back to where they began. */
  private place(frame: Frame, over: Side): FreeFoot | undefined {
    const { pick } = this
    const foot = frame.step[over], now = frame.step[other(over)], sin = Math.sin(foot.heading), cos = Math.cos(foot.heading)
    const aside = over === 'l' ? -1 : 1
    const width = Math.abs((frame.step.l.x - frame.step.r.x) * cos - (frame.step.l.z - frame.step.r.z) * sin)
    let best: FreeFoot | undefined, far = Infinity
    for (let i = 0; i < 8; i++) {
      const free = { ahead: pick.range(0.02, 0.12) * (pick.chance(0.5) ? 1 : -1), out: pick.range(0, 0.04), turn: pick.range(8, 20) * deg }
      const dx = cos * aside * width + sin * free.ahead, dz = cos * free.ahead - sin * aside * width
      if (Math.hypot(foot.x + dx - now.x, foot.z + dz - now.z) < WORTH) continue
      const away = Math.hypot(foot.x + dx / 2, foot.z + dz / 2)
      if (away < far) (far = away), (best = free)
    }
    return best
  }
}
