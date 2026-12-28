/**
 * A box in both hands of somebody who walks, turns, stops and stands.
 *
 * What the load changes in the walk comes from ten people who carried 13.6 kg before them (docs/carrying.md); how it grows with the weight,
 * how far the trunk leans back and where on the belly the box is held is our choice. The gait stays the source of legs and hips: this lays
 * the change over it, keeps the box where hips, belly and thighs leave it room, and says where the palms are.
 */
import { bone } from '../../body/skeleton.ts'
import type { Vec3 } from '../../person/vec.ts'
import { mix } from '../../person/person.ts'
import type { FootShape } from '../feet.ts'
import type { Rig } from '../solver.ts'
import { HANDS, Room, type Thing } from './acting.ts'
import type { Gait } from './gait.ts'
import { deg, follow, G, gentle, SIDES, wrap, type Side } from './legs.ts'
import { burden, slower } from './load.ts'
import type { Body, Hold } from './piece.ts'

/** What it changed: the turn of the chest on the hips, share, and the chest bent on the hips, degrees. */
const CHANGES = { twist: 0.44, bend: 2.7 }
/** how far the trunk leans back, degrees for the same share: the heavier the further (Ahn et al. 2022), by how much is our choice */
const BACK = 3
/** how long the walk takes to become that of somebody laden, seconds */
const COMES = 0.9
/** and the box to get there: before the first step lifts a thigh, seconds */
const SETS = 0.55
/** The hips are carried lower, shares of the leg: with the box the knee that bears the weight was bent 3 degrees more. */
const LOWER = 0.01
/** Arms are springs: what jolts the hips for a moment does not reach the box. How quickly it goes along, a second, for a leg of 87 cm: longer arms are
 *  slower. Up and down they give more than along the floor, where a soft arm would run the box into the belly of somebody who sets off. */
const ARMS = [10, 7, 10]
/** thigh and knee where the first step after standing lifts them the most, higher than any later one: five people of ours came to 33 to 36 degrees */
const FIRST = [36 * deg, 60 * deg]
/** how much slower up and down the arms are with a heavy box, which goes on as it went */
const HEAVY = 0.15
/** air for the box to come nearer when somebody sets off or stops, metres */
const SPARE = 0.012
/** how far the wrist is from the shoulder at most, of the arm: with the elbow bent by some 45 degrees */
const BENT = 0.92
/** the wrist over the palm on the side of a box, and behind it, metres */
const WRIST = [0.05, -0.03]
/** how much of the balance the leaning trunk takes from the hips */
const TRUNK = 0.18

export class Laden {
  readonly thing: Thing
  readonly much: number
  private readonly weight: number
  private readonly grip: number
  private readonly from: Vec3
  private readonly to: Vec3
  private readonly heading: { x: number; v: number }
  private readonly leg: number
  /** the middle of the hips as the arms pass it on */
  private readonly borne: { x: number; v: number }[]
  private t = 0

  /** `hips` is the middle of the hip joints as posed now, `rest` the body at ease and `ankle` how high its ankles are. */
  constructor(rig: Rig, shape: FootShape, thing: Thing, grip: number, hips: Vec3, heading: number, rest: Body, walk: Gait) {
    const long = (a: string, b: string) => Math.hypot(...rig.rest[bone(a)].map((v, k) => v - rig.rest[bone(b)][k])), thigh = long('thigh_l', 'calf_l'), shin = long('calf_l', 'foot_l')
    this.leg = thigh + shin
    this.borne = hips.map((x) => ({ x, v: 0 }))
    this.thing = thing
    this.grip = grip
    this.weight = rig.measures.weight
    this.much = burden(thing.mass, this.weight)
    this.heading = { x: heading, v: 0 }
    const [x, y, z] = thing.at.map((v, k) => v - hips[k]), c = Math.cos(heading), s = Math.sin(heading)
    this.from = [x * c - z * s, y, x * s + z * c]
    // as low as it was held standing, or higher until the elbows are bent: they were, by 43 degrees in the middle of those ten people
    const room = new Room(rig, shape), body = this.leans({ ...rest, x: 0, y: rest.y, z: 0, turn: 0, twist: 0, list: 0, side: 0 }, 1), still = { l: [0, 0, 0], r: [0, 0, 0] } as Record<Side, Vec3>, { shoulder } = room.joints(body, still, { l: 0, r: 0 })
    let up = y, ahead = 0
    for (; up < y + 0.25; up += 0.01) {
      ahead = this.clear(room, body, walk, up, thigh, shin)
      const wrist = [thing.size[0] / 2 + 0.02, body.y + up + grip - thing.size[1] / 2 + WRIST[0], ahead + WRIST[1]]
      if (Math.hypot(...shoulder.l.map((v, k) => v - wrist[k])) < BENT * room.reach) break
    }
    this.to = [0, up, ahead]
  }
  /** How far ahead of the hips the middle of the box stays clear of the belly and of a thigh at the end of its swing. */
  private clear(room: Room, body: Body, walk: Gait, y: number, thigh: number, shin: number): number {
    const [w, h, d] = this.thing.size
    const wide = room.rig.measures.joints.hip[0]
    const at = walk.at((walk.chosen * slower(this.much)) / Math.sqrt(G * (thigh + shin)))
    let most = -Infinity
    const swings = Array.from({ length: 11 }, (_, i) => [at.foot('swingThigh', i / 10), at.foot('swingKnee', i / 10)])
    for (const [a, knee] of [...swings, FIRST]) {
      const b = a - knee, ankles = {} as Record<Side, Vec3>
      for (const s of SIDES) ankles[s] = [(s === 'l' ? 1 : -1) * wide, body.y - thigh * Math.cos(a) - shin * Math.cos(b), thigh * Math.sin(a) + shin * Math.sin(b)]
      most = Math.max(most, room.behind(body, ankles, { l: 0, r: 0 }, 0, w, body.y + y - h / 2, body.y + y + h / 2))
    }
    return most + SPARE + d / 2
  }

  /** What the load does to the trunk, `share` of the way; the eyes stay where they were. */
  private leans(b: Body, share: number): Body {
    const k = this.much * share
    b.twist *= 1 - CHANGES.twist * k
    b.flex += CHANGES.bend * deg * k
    b.tilt -= (CHANGES.bend + BACK) * deg * k
    b.y -= LOWER * this.leg * k
    return b
  }
  /** The body of the gait with the load on it. */
  bend(b: Body, dt: number): Body {
    this.t += dt
    return this.leans({ ...b }, gentle(this.t / COMES))
  }
  /** How far the hips go back for both weights together to be where the own one was. */
  shift(com: Vec3): [number, number] {
    const part = (this.thing.mass / (this.thing.mass + this.weight)) * (1 - TRUNK * gentle(this.t / COMES))
    return [part * (this.thing.at[0] - com[0]), part * (this.thing.at[2] - com[2])]
  }
  /** Moves the box to where these hips have it, and says where the palms go. */
  hold(hips: Vec3, heading: number, dt: number): Record<Side, Hold> {
    const { thing, heading: h } = this, k = gentle(this.t / SETS), [w, tall] = thing.size
    follow(h, h.x + wrap(heading - h.x), 10, dt)
    const [x, y, z] = this.from.map((v, i) => mix(v, this.to[i], k)), c = Math.cos(h.x), s = Math.sin(h.x)
    // going on evenly it is not behind
    const [X, Y, Z] = this.borne.map((b, i) => { const quick = (ARMS[i] * Math.sqrt(0.87 / this.leg)) / (i === 1 ? 1 + HEAVY * this.much : 1); return follow(b, hips[i], quick, dt) + (2 / quick) * b.v })
    thing.at = [X + x * c + z * s, Y + y, Z - x * s + z * c]
    thing.yaw = h.x
    const slope = 34 * deg, along: Vec3 = [s * Math.cos(slope), -Math.sin(slope), c * Math.cos(slope)], hands = {} as Record<Side, Hold>
    for (const side of SIDES) {
      const g = side === 'l' ? 1 : -1, out: Vec3 = [c * g, 0, -s * g]
      hands[side] = { palm: thing.at.map((v, i) => v + (out[i] * w) / 2 + (i === 1 ? this.grip - tall / 2 : 0)) as Vec3, out, along, weight: 1, fist: -HANDS, elbow: [0.45, 0.6, 0.7] }
    }
    return hands
  }
}
