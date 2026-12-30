/**
 * A box in both hands of somebody who walks, turns, stops and stands.
 *
 * What the load changes in the walk comes from ten people who carried 13.6 kg before them (docs/carrying.md); how it grows with the weight,
 * how far the trunk leans back and where on the belly the box is held is our choice. The gait stays the source of legs and hips: this lays
 * the change over it, keeps the box where hips, belly and thighs leave it room, and says where the palms are.
 */

import type { Vec3 } from '../../person/vec.ts'
import { clamp, mix } from '../../person/person.ts'
import type { FootShape } from '../feet.ts'
import type { Rig } from '../solver.ts'
import { bones, Room, type Thing } from './acting.ts'
import { below, gripOf, handOn, HANGS, heavy, shifted, SHIFTS, sides, type Clasp } from './clasp.ts'
import type { Gait } from './gait.ts'
import { handFrame } from './hand.ts'
import { deg, follow, G, gentle, SIDES, wrap, type Side } from './legs.ts'
import { burden, inFront, slower, type Change } from './load.ts'
import type { Body, Hold } from './piece.ts'
import { done, type Work } from './work.ts'

/** What it changed: the turn of the chest on the hips, share, and the chest bent on the hips, degrees. */
const CHANGES = { twist: 0.44, bend: 2.7 }
/** how far the trunk leans back, degrees for the same share: the heavier the further (Ahn et al. 2022), by how much is our choice */
const BACK = 4
/** how long the walk takes to become that of somebody laden, seconds */
const COMES = 0.9
/** and the box to get there: before the first step lifts a thigh, seconds */
const SETS = 0.55
/** The hips are carried lower, shares of the leg: with the box the knee that bears the weight was bent 3 degrees more. */
const LOWER = 0.01
/** Arms are springs: what jolts the hips for a moment does not reach the box. How quickly it goes along, a second, for a leg of 87 cm: longer arms are
 *  slower. Up and down they give more than along the floor, where a soft arm would run the box into the belly of somebody who sets off. */
const ARMS = [10, 7, 10]
/** and how much quicker along the floor with one that lies against the body */
const CLOSER = 1.15
/** thigh and knee where the first step after standing lifts them the most, higher than any later one: five people of ours came to 33 to 36 degrees */
const FIRST = [36 * deg, 60 * deg]
/** how much slower up and down the arms are with a heavy box, which goes on as it went */
const HEAVY = 0.15
/** Wrists and palms give too, for a moment: what jolts the hips in a single tick reaches the box over several, a second. */
const GIVES = 40
/** air for the box to come nearer when somebody sets off or stops, metres */
const SPARE = 0.012
/** how far the wrist is from the shoulder at most, of the arm: with the elbow bent by some 45 degrees */
const BENT = 0.92
/** how much of the balance the leaning trunk takes from the hips */
const TRUNK = 0.18

/** What the load does to the trunk of somebody with a leg that long, `k` of what was measured; the eyes stay where they were. */
function leans(b: Body, k: number, leg: number): Body {
  b.twist *= 1 - CHANGES.twist * k
  b.flex += CHANGES.bend * deg * k
  b.tilt -= (CHANGES.bend + BACK) * deg * k
  b.y -= LOWER * leg * k
  return b
}

/** How far ahead of the hips the middle of the box stays clear of the belly and of a thigh at the end of its swing. */
function clear(room: Room, thing: Thing, much: number, body: Body, walk: Gait, y: number): number {
  const [w, h, d] = thing.size, { thigh, shin } = bones(room.rig), wide = room.rig.measures.joints.hip[0], at = walk.at((walk.chosen * slower(inFront(much))) / Math.sqrt(G * (thigh + shin)))
  const near = heavy(thing.mass, room.weightOf)
  let most = -Infinity
  const swings = Array.from({ length: 11 }, (_, i) => [at.foot('swingThigh', i / 10), at.foot('swingKnee', i / 10)])
  for (const [a, knee] of [...swings, FIRST]) {
    const b = a - knee, ankles = {} as Record<Side, Vec3>
    for (const s of SIDES) ankles[s] = [(s === 'l' ? 1 : -1) * wide, body.y - thigh * Math.cos(a) - shin * Math.cos(b), thigh * Math.sin(a) + shin * Math.sin(b)]
    most = Math.max(most, room.behind(body, ankles, { l: 0, r: 0 }, 0, w, body.y + y - h / 2, body.y + y + h / 2, near))
  }
  return most + SPARE + d / 2
}
/** what trying one height costs, in bodies posed */
const STEP = 14
/** Where the middle of the box is carried, over the hips and before them: as low as `least`, or higher until the elbows are bent, as they were by 43 degrees in the
 *  middle of those ten people. */
function* carried(rig: Rig, shape: FootShape, thing: Thing, rest: Body, walk: Gait, least: number): Work<{ up: number; ahead: number }> {
  const room = new Room(rig, shape), { thigh, shin } = bones(rig), much = burden(thing.mass, rig.measures.weight), body = leans({ ...rest, x: 0, z: 0, turn: 0, twist: 0, list: 0, side: 0 }, much, thigh + shin), still = { l: [0, 0, 0], r: [0, 0, 0] } as Record<Side, Vec3>, { shoulder } = room.joints(body, still, { l: 0, r: 0 })
  const { wrist } = handOn(thing.size, room.palm, 'l', claspOf(rig, thing, room.palm))
  const most = heavy(thing.mass, rig.measures.weight) ? HANGS : BENT
  const ahead = (up: number) => clear(room, thing, much, body, walk, up), bends = (up: number) => { const at = [0, body.y + up, ahead(up)]; return Math.hypot(...shoulder.l.map((v, k) => v - wrist[k] - at[k])) < most * room.reach }
  let lo = 0, hi = bends(least) ? 0 : 40
  yield STEP
  while (lo < hi) { const i = (lo + hi) >> 1; if (bends(least + i / 100)) hi = i; else lo = i + 1; yield STEP }
  return { up: least + hi / 100, ahead: ahead(least + hi / 100) }
}
const claspOf = (rig: Rig, thing: Thing, palm: number) => { const held = sides(thing.size, palm, gripOf(thing.size[1]), 1); return heavy(thing.mass, rig.measures.weight) ? below(held, thing.size, palm, 1, 1, thing.place?.[1]) : held }
/** how high over the hips somebody holds a box before they go: where they carry it */
export function* stays(rig: Rig, shape: FootShape, thing: Thing, rest: Body, walk: Gait): Work<number> {
  const { thigh, shin } = bones(rig), h = thing.size[1]
  return (yield* carried(rig, shape, thing, rest, walk, heavy(thing.mass, rig.measures.weight) ? h / 2 - 0.03 : 0.1 * (thigh + shin) + h / 2 - gripOf(h))).up
}

/** how far a hand goes below a box in the time of `SHIFTS`, metres: a shorter way takes less */
const WAY = 0.06
interface Moves { from: number; to: number; at: number; back: boolean; /** where they go on to from there */ on?: number; /** a short way takes less time, times as quick */ quick?: number }

export class Laden {
  readonly thing: Thing
  readonly change: Change
  /** on no shoulder */
  readonly lies = undefined
  private readonly much: number
  private readonly weight: number
  private readonly from: Vec3
  private readonly to: Vec3
  private readonly heading: { x: number; v: number }
  private readonly leg: number
  private readonly near: boolean
  /** how each hand has the box, seen by the box */
  private hands: Record<Side, Pick<Hold, 'palm' | 'out' | 'along' | 'elbow'>>
  /** hands that took it further back than they carry it go to the middle one after the other, and back again before it is set down: where each stands, and how far they have got, in the seconds of `shifted` */
  private moves?: Moves
  private readonly clasp: Clasp
  private readonly palm: number
  /** the middle of the hips as the arms pass it on */
  private readonly borne: { x: number; v: number }[]
  /** and what of their way has come as far as the arms */
  private readonly felt: Vec3
  private t = 0

  /** `hips` is the middle of the hip joints as posed now, `rest` the body at ease and `ankle` how high its ankles are. */
  constructor(rig: Rig, shape: FootShape, thing: Thing, hips: Vec3, heading: number, rest: Body, walk: Gait, moved = Infinity) {
    const { thigh, shin } = bones(rig), palm = handFrame(rig, 'l').palm, clasp = claspOf(rig, thing, palm), on = (s: Side) => ({ ...handOn(thing.size, palm, s, clasp), elbow: clasp.elbow })
    this.leg = thigh + shin
    this.near = heavy(thing.mass, rig.measures.weight)
    this.borne = hips.map((x) => ({ x, v: 0 }))
    this.felt = [...hips]
    this.thing = thing
    this.hands = { l: on('l'), r: on('r') }
    const [from, to] = thing.place ?? [0, 0]
    if (this.near && from !== to) this.moves = { from, to, at: Math.min(moved, SHIFTS.all), back: false }
    this.clasp = sides(thing.size, palm, gripOf(thing.size[1]), 1)
    this.palm = palm
    this.weight = rig.measures.weight
    this.much = burden(thing.mass, this.weight)
    this.change = inFront(this.much)
    this.heading = { x: heading, v: 0 }
    const [x, y, z] = thing.at.map((v, k) => v - hips[k]), c = Math.cos(heading), s = Math.sin(heading)
    this.from = [x * c - z * s, y, x * s + z * c]
    const { up, ahead } = done(carried(rig, shape, thing, rest, walk, y))
    this.to = [0, up, ahead]
  }

  /** The body of the gait with the load on it. */
  bend(b: Body, dt: number, _?: Record<Side, number>): Body {
    this.t += dt
    return leans({ ...b }, this.much * gentle(this.t / COMES), this.leg)
  }
  /** a body of the gait as it is with the load on it now */
  now(b: Body, _?: Record<Side, number>): Body {
    return leans({ ...b }, this.much * gentle(this.t / COMES), this.leg)
  }
  /** How far the hips go back for both weights together to be where the own one was. */
  shift(com: Vec3): [number, number] {
    const part = (this.thing.mass / (this.thing.mass + this.weight)) * (1 - TRUNK * gentle(this.t / COMES))
    return [part * (this.thing.at[0] - com[0]), part * (this.thing.at[2] - com[2])]
  }
  /** Whoever is about to set it down takes the hands back to where they took it, and forth again when they walk on after all. */
  ready(back: boolean) {
    const m = this.moves
    if (!m) return
    m.back = back
    m.on = undefined
  }
  /** Where they have to be for that, once it is known. */
  reach(place: number) {
    const m = this.moves, at = m ? m.from : this.thing.place?.[1]
    if (!this.near || at === undefined || place === at) return
    if (m) m.on = place
    else this.moves = this.goesBack(place, at)
  }
  /** the shorter the way, the sooner they are there */
  private goesBack(from: number, to: number) {
    return { from, to, at: SHIFTS.all, back: true, quick: clamp(WAY / (Math.abs(from - to) * this.thing.size[2]), 1, 2.5) }
  }
  /** no hand is on its way */
  get still() {
    const m = this.moves
    return !m || (m.on === undefined && (m.back ? m.at <= SHIFTS.l[0] : m.at >= SHIFTS.all))
  }
  private move(dt: number) {
    const { thing } = this
    if (!this.moves || this.still) return
    if (this.moves.on !== undefined && this.moves.at <= SHIFTS.l[0]) this.moves = this.goesBack(this.moves.on, this.moves.from)
    const m = this.moves
    const on = dt * (m.quick ?? 1)
    m.at = m.back ? Math.max(SHIFTS.l[0], m.at - on) : Math.min(SHIFTS.all, m.at + on)
    thing.place = [m.from, m.back && this.still ? m.from : m.to]
    for (const s of SIDES) {
      const { place, off } = shifted(m.from, s, m.at, m.to), clasp = below(this.clasp, thing.size, this.palm, 1, 1, place)
      this.hands[s] = { ...handOn(thing.size, this.palm, s, clasp, off), elbow: clasp.elbow }
    }
  }
  /** how fast the box goes, m/s */
  goes: Vec3 = [0, 0, 0]
  /** Moves the box to where these hips have it, and says where the palms go. */
  hold(_: unknown, hips: Vec3, heading: number, dt: number): Record<Side, Hold> {
    this.move(dt)
    const { thing, heading: h } = this, k = gentle(this.t / (this.near ? COMES : SETS))
    follow(h, h.x + wrap(heading - h.x), 10, dt)
    const [x, y, z] = this.from.map((v, i) => mix(v, this.to[i], k)), c = Math.cos(h.x), s = Math.sin(h.x)
    // going on evenly it is not behind
    const [X, Y, Z] = this.borne.map((b, i) => { const quick = (ARMS[i] * (i !== 1 && this.near ? CLOSER : 1) * Math.sqrt(0.87 / this.leg)) / (i === 1 ? 1 + HEAVY * this.much : 1); this.felt[i] += (hips[i] - this.felt[i]) * (1 - Math.exp(-GIVES * dt)); return follow(b, this.felt[i], quick, dt) + (2 / quick + 1 / GIVES) * b.v })
    const at: Vec3 = [X + x * c + z * s, Y + y, Z - x * s + z * c]
    this.goes = at.map((v, i) => (v - thing.at[i]) / dt) as Vec3
    thing.at = at
    thing.yaw = h.x
    const turned = ([a, b, e]: Vec3): Vec3 => [a * c + e * s, b, e * c - a * s], hands = {} as Record<Side, Hold>
    for (const side of SIDES) {
      const { palm, out, along, elbow } = this.hands[side]
      hands[side] = { palm: turned(palm).map((v, i) => v + thing.at[i]) as Vec3, out: turned(out), along: turned(along), weight: 1, fist: 0, elbow, box: thing }
    }
    return hands
  }
}
