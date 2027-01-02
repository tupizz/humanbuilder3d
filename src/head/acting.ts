/**
 * How one expression goes over into another. The eye and the brow begin and the mouth follows, one side a little after the other, and what is held never stands still.
 * How long it takes is measured on people: a spontaneous smile needs 0.60 s from the first move to the last, its two sides differ by 0.17 s, and a brow that goes up needs 0.74 s with 0.07 s between the sides
 * (Schmidt, Bhattacharya and Denlinger 2009, docs/SOURCES.md). Which part begins, and by how much, is set by eye.
 */
import { createRng } from '../person/rng.ts'
import type { Expression } from './base/face.ts'
import type { Look, Turn } from './gaze.ts'
import { expressionOf, MOODS, type Mood, type MoodName } from './moods.ts'
import { yielding, type Sides } from './sides.ts'

export type Lines = Required<NonNullable<Mood['lines']>>
/** What a face does in one picture. The object is used again by the next. */
export interface Felt {
  moves: Expression
  /** how far the upper lids are down for it: 1 is the middle of the pupil */
  lids: number
  lines: Lines
  head: Look['head']
  /** where the eyes would rather go, degrees */
  aside: Turn
  /** true in the one picture in which the eyes turn, or a blink would hide the change */
  blink: boolean
}

/** Seconds: when each part begins, how long it takes, and how much later the slower side is. */
interface Pace { late: number; long: number; apart: number }
const PACE: [RegExp, Pace][] = [
  [/brow/, { late: 0, long: 0.66, apart: 0.07 }],
  [/lid|eyes/, { late: 0.03, long: 0.5, apart: 0.05 }],
  [/cheek/, { late: 0.08, long: 0.6, apart: 0.1 }],
  [/jaw|lower_lip/, { late: 0.2, long: 0.62, apart: 0.08 }],
  [/./, { late: 0.12, long: 0.68, apart: 0.12 }],
]
/** Seconds the head takes, and an expression that somebody lets go of because nobody is near. */
const HEAD = 0.9, FAR = 0.55
/** A smile gives a little of itself back once it is there: by this share, over so many seconds. */
const EASES = 0.08, OVER = 2.2
/** How much of a move goes to and fro while it is held. */
const STIRS = 0.028
const smiles = /lip_corner_puller|cheek_raiser/

/** One number on its way: wherever it is and however fast it goes, it sets off from there and comes to rest at the end, with the least jerk (Flash and Hogan 1985). */
class Way {
  at = 0
  to = 0
  private speed = 0
  private pull = 0
  private left = 0
  private wait = 0
  go(to: number, long: number, wait = 0): void {
    if (to === this.to && !this.left) return
    this.to = to
    this.left = long
    this.wait = wait
  }
  get still(): boolean { return !this.left }
  step(dt: number): void {
    if (!this.left) return
    if (this.wait > 0) {
      // until its turn comes it goes on with what it did, slower and slower
      this.wait -= dt
      const keep = Math.exp(-dt / 0.06)
      this.pull = (this.speed * (keep - 1)) / Math.max(dt, 1e-6)
      this.speed *= keep
      this.at += this.speed * dt
      if (this.wait > 0) return
      this.pull = 0
    }
    if (dt >= this.left) return void ((this.at = this.to), (this.speed = this.pull = this.left = 0))
    const T = this.left, { at: p, speed: v, pull: a } = this, d = this.to - p
    const c3 = (20 * d - 12 * v * T - 3 * a * T * T) / (2 * T ** 3), c4 = (-30 * d + 16 * v * T + 3 * a * T * T) / (2 * T ** 4), c5 = (12 * d - 6 * v * T - a * T * T) / (2 * T ** 5)
    this.at = p + v * dt + (a / 2) * dt ** 2 + c3 * dt ** 3 + c4 * dt ** 4 + c5 * dt ** 5
    this.speed = v + a * dt + 3 * c3 * dt ** 2 + 4 * c4 * dt ** 3 + 5 * c5 * dt ** 4
    this.pull = a + 6 * c3 * dt + 12 * c4 * dt ** 2 + 20 * c5 * dt ** 3
    this.left -= dt
  }
}

/** How much longer the slower side waits in somebody who smiles on one side. */
const WAITS = 0.9

/** `sides`: how the two halves of this face differ. */
export function createActing(seed: number, sides?: Sides) {
  const own = createRng(seed, 'acting.own'), chance = createRng(seed, 'acting.blink')
  /** everybody has a side that leads, in the brows and in the mouth */
  const leads = { brow: own.next() < 0.5 ? '_l' : '_r', mouth: own.next() < 0.5 ? '_l' : '_r' }, brisk = own.range(0.92, 1.1)
  const ways = new Map<string, Way & { phase?: number }>(), waves = Array.from({ length: 4 }, () => [own.range(0.11, 0.33) * 2 * Math.PI, own.range(0, 2 * Math.PI)])
  const near = new Way()
  near.at = near.to = 1
  let now = 0, since = 0, eased = 1, mood: MoodName | null = null, force = 0, blink = false
  const felt: Felt = { moves: {}, lids: 0, lines: { forehead: 0, frown: 0, eyes: 0, cheeks: 0 }, head: { yaw: 0, pitch: 0, roll: 0 }, aside: { yaw: 0, pitch: 0 }, blink: false }

  const go = (name: string, to: number, long: number, wait = 0) => {
    let way = ways.get(name)
    if (!way) {
      if (!to) return
      ways.set(name, (way = new Way()))
      way.phase = own.range(0, 2 * Math.PI)
    }
    way.go(to, long, wait)
  }
  const value = (name: string) => ways.get(name)?.at ?? 0

  return {
    /** The same person with two halves that differ in another way. */
    lean(next: Sides | undefined): void {
      if (next?.smile !== sides?.smile) force = NaN
      sides = next
    },
    /** `null` lets the face come to rest. */
    feel(next: MoodName | null, amount = 1): void {
      if (next === mood && amount === force) return
      const turns = next !== mood, told: Mood = next ? MOODS[next] : {}, moves = next ? expressionOf(next, amount, sides) : {}, lead = sides?.smile ? (sides.smile > 0 ? '_l' : '_r') : leads.mouth, muscles = new Set([...[...ways.keys()].filter((k) => !k.startsWith('.')), ...Object.keys(moves)])
      for (const name of muscles) {
        const { late, long, apart } = PACE.find(([kind]) => kind.test(name))![1], side = /_[lr]$/.exec(name)?.[0], slow = side && side !== (name.includes('brow') || name.includes('lid') ? leads.brow : lead) ? apart * (smiles.test(name) ? 1 + WAITS * Math.abs(sides?.smile ?? 0) : 1) : 0
        // the later side is also the slower one
        go(name, moves[name] ?? 0, (long + slow / 2) * brisk, turns ? late + slow : 0)
      }
      go('.lids', (told.lids ?? 0) * amount, 0.7)
      for (const line of ['forehead', 'frown', 'eyes', 'cheeks'] as const) go(`.${line}`, (told.lines?.[line] ?? 0) * amount, 0.7, line === 'cheeks' ? 0.12 : 0.05)
      for (const turn of ['yaw', 'pitch', 'roll'] as const) go(`.head ${turn}`, (told.head?.[turn] ?? 0) * amount, HEAD, 0.06)
      const aside = { yaw: (told.gaze?.yaw ?? 0) * amount, pitch: (told.gaze?.pitch ?? 0) * amount }, far = Math.hypot(aside.yaw - felt.aside.yaw, aside.pitch - felt.aside.pitch)
      // a blink falls where the eyes turn; without a turn it hides every other change
      if (turns && (far > 4 || chance.next() < 0.5)) blink = true
      felt.aside = aside
      mood = next
      force = amount
      since = now
    },
    get mood(): MoodName | null { return mood },
    /** whether the face shows nothing, and is on its way to nothing */
    get rests(): boolean { return !mood && !ways.size },
    /** `close`: somebody small in the picture lets go of the expression. */
    advance(delta: number, close = true): Felt {
      now += delta
      if (near.to !== +close) near.go(+close, FAR)
      near.step(delta)
      felt.blink = blink
      blink = false
      for (const [name, way] of ways) {
        way.step(delta)
        if (way.still && !way.to) ways.delete(name)
      }
      const held = now - since, t = Math.min(1, held / OVER), moves: Expression = {}
      // a change sets it free again, little by little
      eased += (1 - EASES * t * t * (3 - 2 * t) - eased) * (1 - Math.exp(-delta / 0.35))
      if (near.at > 1e-4 || !near.still) for (const [name, way] of ways) if (!name.startsWith('.')) {
        // slow waves that belong to no other muscle, and one that all of them share
        const wave = 0.6 * Math.sin(waves[0][0] * now + waves[0][1]) + 0.4 * Math.sin(waves[1][0] * now + waves[1][1]) + 0.7 * Math.sin(waves[2][0] * now + way.phase!), v = way.at * near.at * (eased + STIRS * wave)
        if (v) moves[name] = v
      }
      felt.moves = yielding(moves, sides)
      felt.lids = value('.lids') * near.at
      for (const line of ['forehead', 'frown', 'eyes', 'cheeks'] as const) felt.lines[line] = value(`.${line}`) * near.at
      for (const turn of ['yaw', 'pitch', 'roll'] as const) felt.head[turn] = value(`.head ${turn}`)
      return felt
    },
  }
}
export type Acting = ReturnType<typeof createActing>
