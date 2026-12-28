/** Where somebody looks, and how much of the body goes with the head. */
import { bone } from '../body/skeleton.ts'
import type { Ask } from '../motion/ask.ts'
import type { Frame } from '../motion/mover.ts'
import { clamp } from '../person/person.ts'
import { createChance, deg, wrap, type Chance } from './chance.ts'
import { isMoving, type Seen } from './notice.ts'
import { EYES_ALONE } from './look.ts'
import { OPENS, type Manner, type Opening } from './manner.ts'

export type Gaze = Pick<Ask, 'face' | 'lead' | 'look'>

interface Aim { yaw: number; pitch: number }
/** radians the eyes look down alone, and the furthest the head goes down with them */
const EYES_DOWN = 20 * deg, HEAD_DOWN = 24 * deg
/** seconds something has to stay at the side before the feet go after it */
const ASIDE = 0.1
const TICK = 1 / 60
/** the furthest the head goes from the chest; what is within it needs no more steps */
const REACH = 49 * deg
/** seconds after which the head follows whatever the hips do */
const PATIENCE = 1

export class Attend {
  looking = 'far'
  why = 'nothing to look at'
  turning = false
  /** the way the person came to face, and goes back to */
  readonly home = 0
  private readonly draw: Chance
  private readonly attention: number
  private readonly neck: number
  private readonly opens: (typeof OPENS)[Opening]
  /** how far up the head was sent in the last tick */
  private looked = 0
  /** where the head stays while the hips set off, and where those were */
  private waits?: { head: Aim; hips: number; since: number }
  private readonly short: number
  /** share of a look to the side that the back takes */
  private readonly spine: number
  private aim: Aim
  private held = 0
  private hold = 0
  private until = 0
  private rest = 0
  private tilt = 0
  private glance: number
  private aside = 0
  /** only a passing look, for which nobody moves their feet */
  glancing = false
  /** the way the feet should end at */
  face = 0
  private back = Infinity
  /** what was wanted in the last ticks, the newest first: each part follows as late as this person has it */
  private readonly wanted: { chest: number; hips: number; face: number }[] = []

  constructor(seed: number, id: string, age: number, attention: number, { neck, turn }: Manner) {
    this.neck = neck
    this.opens = OPENS[turn.opens]
    this.short = turn.short
    this.spine = age > 65 ? 0.42 : 0.36
    this.draw = createChance(seed, `${id}/look`)
    this.attention = attention
    this.aim = this.far(0)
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
    return false
  }

  step(dt: number, frame: Frame, seen: Seen[]): Gaze {
    const s = seen.find((s) => s.id === this.looking)
    this.glance -= dt
    this.back -= dt
    this.held += dt
    if (s) this.follow(dt, frame, s)
    else if (this.busy) this.letGo(frame)

    const feet = feetHeading(frame)
    const around = wrap(this.aim.yaw - feet)
    this.aside = s && Math.abs(around) > 75 * deg ? this.aside + dt : 0
    // nobody moves their feet for a glance
    if (s && !this.turning && !this.glancing && (Math.abs(around) > 110 * deg || (this.aside > ASIDE && this.attention > 0.55))) this.turn(frame, this.aim.yaw - Math.sign(around) * this.short)
    // what is followed has gone on while the feet were moving
    else if (s && this.turning && Math.abs(wrap(this.aim.yaw - this.face)) > REACH) this.turn(frame, this.aim.yaw - Math.sign(around) * this.short)
    const left = wrap(this.face - feet)
    if (this.turning && frame.state === 'stand' && (['l', 'r'] as const).some((s) => Math.abs(wrap(this.face - frame.step[s].heading)) < 4 * deg)) this.turning = false

    const g = Math.abs(around), way = Math.sign(this.turning ? left : around)
    this.wanted.unshift({
      face: this.face,
      ...(this.turning
        ? { chest: feet + way * Math.min(Math.abs(left) + 10 * deg, 90 * deg), hips: feet + way * Math.min(Math.abs(left), 90 * deg) }
        : { chest: feet + way * clamp((g - 8 * deg) * this.spine, 0, 36 * deg), hips: feet + way * clamp((g - 35 * deg) * 0.12, 0, 6 * deg) }),
    })
    const after = (seconds: number) => this.wanted[Math.min(this.wanted.length - 1, Math.round(seconds / TICK))]
    const lead = { chest: after(this.opens.chest).chest, hips: after(this.opens.hips).hips }, face = after(this.opens.hips).face
    if (this.wanted.length > 20) this.wanted.pop()

    if (this.waits) {
      this.waits.since += dt
      if (!this.turning || this.waits.since > PATIENCE || Math.abs(wrap(frame.angles.pelvis!.turn! - this.waits.hips)) > this.opens.after) this.waits = undefined
    }
    const aim = this.waits?.head ?? this.aim
    this.looked = aim.pitch

    // the head goes only so far beyond the chest, less on the way round, and round the same way as the body
    const chest = frame.angles.pelvis!.turn! + (frame.angles.spine?.twist ?? 0)
    let over = wrap(aim.yaw - chest)
    if (this.turning && Math.abs(over) > 120 * deg && Math.sign(over) !== way) over += way * 2 * Math.PI
    const most = this.turning ? this.neck : REACH
    return {
      face,
      lead,
      look: { yaw: chest + clamp(over, -most, most), pitch: aim.pitch, tilt: s ? this.tilt : 0 },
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
    if (Math.abs(wrap(this.face - this.home)) > 40 * deg) this.back = 2 + this.draw.long(6)
  }

  private turn(frame: Frame, to: number) {
    // never so far round that either way would do
    const feet = feetHeading(frame)
    this.face = feet + clamp(wrap(to - feet), -165 * deg, 165 * deg)
    if (!this.turning && this.opens.after) {
      const { pelvis, spine, neck, head } = frame.angles, hips = pelvis!.turn!
      this.waits = { head: { yaw: hips + (spine?.twist ?? 0) + (neck?.twist ?? 0) + (head?.twist ?? 0), pitch: this.looked }, hips, since: 0 }
    }
    this.turning = true
  }

  /** straight ahead: where a head goes that looks at nothing is the learned wait's */
  private far(heading: number): Aim {
    return { yaw: heading, pitch: 0 }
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
  // the eyes go down first and take the most of it, then the head; the back hardly bends before 30 degrees in the recordings
  const down = Math.atan2(at[1] - head[1] - 0.06, Math.hypot(x, z))
  return { yaw: Math.atan2(x, z), pitch: clamp(down + Math.min(EYES_DOWN, -down / 2), -HEAD_DOWN, 25 * deg) }
}
