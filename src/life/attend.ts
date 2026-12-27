/** Where somebody looks, and how much of the body goes with the head. */
import { bone } from '../body/skeleton.ts'
import type { Ask } from '../motion/ask.ts'
import type { Frame } from '../motion/mover.ts'
import { clamp } from '../person/person.ts'
import { createChance, deg, wrap, type Chance } from './chance.ts'
import { isMoving, type Seen } from './notice.ts'
import { EYES_ALONE } from './look.ts'

export type Gaze = Pick<Ask, 'face' | 'lead' | 'look'>

interface Aim { yaw: number; pitch: number }
/** ticks the chest and the hips start after the head */
const TICK = 1 / 60

export class Attend {
  looking = 'far'
  why = 'nothing to look at'
  turning = false
  /** the way the person came to face, and goes back to */
  readonly home = 0
  private readonly draw: Chance
  private readonly attention: number
  private readonly hipsLate: number
  private readonly neck: number
  /** share of a look to the side that the back takes */
  private readonly spine: number
  private aim: Aim
  private held = 0
  private hold = 0
  private until = 0
  private rest = 0
  private tilt = 0
  private idle: number
  private glance: number
  private aside = 0
  /** only a passing look, for which nobody moves their feet */
  glancing = false
  /** the way the feet should end at */
  face = 0
  private back = Infinity
  private readonly leads: { chest: number; hips: number }[] = []

  constructor(seed: number, id: string, age: number, attention: number, neck: number) {
    this.neck = neck
    this.spine = age > 65 ? 0.42 : 0.36
    this.draw = createChance(seed, `${id}/look`)
    this.attention = attention
    this.hipsLate = age > 65 ? 0.09 : 0.06
    this.aim = this.far(0)
    this.idle = this.draw.long(7)
    this.glance = this.draw.long(30)
  }

  get busy() {
    return this.looking !== 'far'
  }

  /** The angle between where the person looks and a thing, radians. */
  away(frame: Frame, s: Seen) {
    return Math.abs(wrap(aimAt(frame, s.at).yaw - this.aim.yaw))
  }

  watch(s: Seen, why: string) {
    this.glancing = false
    this.looking = s.id
    this.why = why
    this.hold = 0
    this.rest = 0
    this.until = this.draw.range(1.2, 3.5)
    this.tilt = this.draw.range(2, 4) * deg * (this.draw.chance(0.5) ? 1 : -1)
    this.back = Infinity
  }

  /** Something small to do with the eyes, when nothing happens. Returns true when it began. */
  wander(frame: Frame, seen: Seen[]): boolean {
    if (this.busy || this.turning) return false
    if (this.back <= 0) {
      this.back = Infinity
      this.turn(frame, this.home + this.draw.range(-6, 6) * deg)
      this.aim = this.far(this.face)
      this.why = 'back to the way they were waiting'
      return true
    }
    const near = seen.filter((s) => !isMoving(s) && Math.abs(wrap(aimAt(frame, s.at).yaw - feetHeading(frame))) < 80 * deg)
    if (this.glance <= 0 && near.length) {
      const s = near[Math.floor(this.draw.next() * near.length)]
      this.watch(s, `a glance at ${s.id}`)
      this.until = this.draw.range(0.8, 1.3)
      this.glancing = true
      this.glance = this.draw.long(30)
      return true
    }
    if (this.idle > 0) return false
    this.idle = this.draw.long(7)
    this.aim = this.far(feetHeading(frame))
    this.why = 'looking somewhere else'
    return true
  }

  step(dt: number, frame: Frame, seen: Seen[]): Gaze {
    const s = seen.find((s) => s.id === this.looking)
    this.idle -= dt
    this.glance -= dt
    this.back -= dt
    this.held += dt
    if (s) this.follow(dt, frame, s)
    else if (this.busy) this.letGo(frame)

    const feet = feetHeading(frame)
    const around = wrap(this.aim.yaw - feet)
    this.aside = s && Math.abs(around) > 75 * deg ? this.aside + dt : 0
    // nobody moves their feet for a glance
    if (s && !this.turning && !this.glancing && (Math.abs(around) > 110 * deg || (this.aside > 0.5 && this.attention > 0.55))) this.turn(frame, this.aim.yaw - Math.sign(around) * this.draw.range(0, 14) * deg)
    // what is followed has gone on while the feet were moving
    else if (s && this.turning && Math.abs(wrap(this.aim.yaw - this.face)) > 30 * deg) this.turn(frame, this.aim.yaw)
    const left = wrap(this.face - feet)
    if (this.turning && frame.state === 'stand' && (['l', 'r'] as const).some((s) => Math.abs(wrap(this.face - frame.step[s].heading)) < 4 * deg)) this.turning = false

    const g = Math.abs(around), way = Math.sign(this.turning ? left : around)
    this.leads.unshift(
      this.turning
        ? { chest: feet + way * Math.min(Math.abs(left) + 10 * deg, 90 * deg), hips: feet + way * Math.min(Math.abs(left), 90 * deg) }
        : { chest: feet + way * clamp((g - 8 * deg) * this.spine, 0, 36 * deg), hips: feet + way * clamp((g - 35 * deg) * 0.12, 0, 6 * deg) },
    )
    const late = (seconds: number) => this.leads[Math.min(this.leads.length - 1, Math.round(seconds / TICK))]
    const lead = { chest: late(0.07).chest, hips: late(this.hipsLate).hips }
    if (this.leads.length > 8) this.leads.pop()

    // the head goes only so far beyond the chest, less on the way round, and round the same way as the body
    const chest = frame.angles.pelvis!.turn! + (frame.angles.spine?.twist ?? 0)
    let over = wrap(this.aim.yaw - chest)
    if (this.turning && Math.abs(over) > 120 * deg && Math.sign(over) !== way) over += way * 2 * Math.PI
    const most = this.turning ? this.neck : 60 * deg
    return {
      face: this.face,
      lead,
      look: { yaw: chest + clamp(over, -most, most), pitch: this.aim.pitch, tilt: s ? this.tilt : 0 },
    }
  }

  /** The eyes land a little ahead of what moves, stay there, and go on once it has left them. */
  private follow(dt: number, frame: Frame, s: Seen) {
    const to = aimAt(frame, [s.at[0] + s.velocity[0] * 0.27, s.at[1], s.at[2] + s.velocity[2] * 0.27])
    const off = Math.max(Math.abs(wrap(to.yaw - this.aim.yaw)), Math.abs(to.pitch - this.aim.pitch))
    if (off > 6 * deg && (this.held > this.hold || off > EYES_ALONE && this.held > 0.25)) {
      this.aim = to
      this.held = 0
      this.hold = this.draw.range(0.5, 1.1)
    }
    // having turned round for it, they look before they let go
    this.rest = isMoving(s) || this.turning ? 0 : this.rest + dt
    if (this.rest > this.until) this.letGo(frame)
  }

  private letGo(frame: Frame) {
    this.looking = 'far'
    this.why = 'it had been looked at enough'
    this.aim = this.far(this.turning ? this.face : feetHeading(frame))
    this.idle = this.draw.long(7)
    if (Math.abs(wrap(this.face - this.home)) > 40 * deg) this.back = 2 + this.draw.long(6)
  }

  private turn(frame: Frame, to: number) {
    // never so far round that either way would do
    const feet = feetHeading(frame)
    this.face = feet + clamp(wrap(to - feet), -165 * deg, 165 * deg)
    this.turning = true
  }

  private far(heading: number): Aim {
    return { yaw: heading + clamp(this.draw.normal() * 13, -30, 30) * deg, pitch: this.draw.range(-9, 1) * deg }
  }
}

/** The way both feet point together. */
export function feetHeading(frame: Frame): number {
  const { l, r } = frame.step
  return l.heading + wrap(r.heading - l.heading) / 2
}

function aimAt(frame: Frame, at: readonly number[]): Aim {
  const head = frame.world.position[bone('head')]
  const x = at[0] - head[0], z = at[2] - head[2]
  // the head goes most of the way down and the eyes would do the rest; a neck bent all the way looks broken
  const down = Math.atan2(at[1] - head[1] - 0.06, Math.hypot(x, z)) * 0.8
  return { yaw: Math.atan2(x, z), pitch: Math.max(-30 * deg, down) }
}
