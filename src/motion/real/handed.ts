/**
 * Something light in one hand of somebody who stands, walks, runs and takes the stairs.
 *
 * It lies in the hand and goes where the hand goes. What it does to the walk comes from the ten people who also walked with 11.3 kg in one hand
 * (docs/carrying.md): that arm swung a third as far, the chest turned less and the free arm went out a little. That a lighter thing does as much less is our choice, and so
 * are how the hand has it, how far the trunk leans to the other side and the room between thing and thigh.
 */
import type { World } from '../../body/pose.ts'
import { inverse, mul, rotate, ry, type Quat } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import { clamp, mix } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import type { Rig, Solved } from '../solver.ts'
import type { Thing } from './acting.ts'
import { TURNS } from './clear.ts'
import { clasped, handFrame, opposed, turnOf } from './hand.ts'
import { deg, follow, gentle, other, SIDES, smooth, type Side } from './legs.ts'
import { inOne, type Change } from './load.ts'
import type { Body, Hold } from './piece.ts'

/** Where the middle of a thing is in the hand, in palms: along the fingers, off the palm, less half of the thing, and towards the thumb. Found on the skin.
 *  A round one is taken between thumb and fingertips and goes into the palm as it is lifted. */
const PINCH = { along: 1.15, off: 0.44, thumb: 0.02 }, HELD = { along: 0.75, off: 0.2, thumb: -0.04 }
/** how closed the hand is round something round */
export const FIST = 0.05
/** how far from straight down the fingers point as they take something round, radians */
const STEEP = Math.atan2(0.66, 0.751)
/** One with sides is taken from above, the fingers down one side and the thumb down the other, and stays where it was taken: how far the hand is laid back over it and
 *  points ahead, radians, how far the knuckles are out from its side and over its top, and the fingers below them, in palms, and how far off the floor their tips stay, metres. */
const CLAW = { back: 38 * deg, ahead: 12 * deg, out: 0.217, over: 0.12, fingers: 0.86, floor: 0.008 }, CURLED = { out: 0.42, fingers: 0.62 }
/** the widest thing a hand goes round, in palms, and the longest that does not get in the way of the legs, metres */
const SPAN = 0.95, LONG = 0.35, LOW = 0.6

/** How a hand takes a thing: `half` as wide as it is between thumb and fingers, turned by `yaw` for that. */
export interface Grasp { side: Side; /** how much further out than at rest that arm hangs, radians */ away: number; half: number; yaw: number; /** which way the fingers point and the back of the hand looks, for somebody who faces +z */ along: Vec3; out: Vec3; /** how the thing is turned in the hand */ turn: Quat; /** from the wrist to its middle, in the hand, taken and held */ from: Vec3; to: Vec3; /** the fingers that close round something with sides */ shut?: ReturnType<typeof clasped>; /** how far the wrist is laid back for it, radians */ wrist: number }
/** how wide a thing may be for this hand, metres */
export const span = (rig: Rig) => SPAN * handFrame(rig, 'r').palm
export const longest = LONG
/** and how high one with sides has to be for the thumb to get to it: something flat would hang on the fingers alone */
export const lowest = (rig: Rig) => LOW * handFrame(rig, 'r').palm
export function graspOf(rig: Rig, side: Side, thing: Thing, hangs: Body): Grasp {
  const { joints: j, breadth } = rig.measures, long = Math.hypot(...j.shoulder.map((v, k) => v - j.elbow[k])) + Math.hypot(...j.elbow.map((v, k) => v - j.wrist[k])), kind = thing.round ? 'round' : 'sided', wide = Math.min(thing.size[0], thing.size[2]) / 2
  const away = clamp(Math.asin(clamp((breadth.hip / 2 + wide + HANGS.leg[kind] + HANGS.off[kind] - Math.abs(j.shoulder[0])) / (long + HANGS.below * handFrame(rig, side).palm), -1, 1)), 0, HANGS.most) - hangs[`${side}.abd`]
  const [w, h, d] = thing.size, across = d < w - 1e-6, half = (across ? d : w) / 2, yaw = across ? Math.PI / 2 : 0, g = side === 'l' ? 1 : -1, frame = handFrame(rig, side), { palm } = frame
  if (thing.round) {
    const along: Vec3 = [0, -Math.cos(STEEP), Math.sin(STEEP)], out: Vec3 = [g, 0, 0], back = inverse(turnOf(frame, along, out)), thumb: Vec3 = [0, g * along[2], -g * along[1]]
    const on = (q: typeof PINCH) => rotate(back, [0, 1, 2].map((k) => along[k] * q.along * palm - out[k] * (q.off * palm + half) + g * thumb[k] * q.thumb * palm) as Vec3)
    return { side, half, yaw, along, out, turn: back, from: on(PINCH), to: on(HELD), wrist: 0, away }
  }
  const { back: b, ahead: a } = CLAW, along: Vec3 = [g * Math.sin(b) * Math.cos(a), -Math.cos(b) * Math.cos(a), Math.sin(a)], out: Vec3 = [g * Math.cos(b), Math.sin(b), 0], hand = turnOf(frame, along, out), back = inverse(hand)
  const rest = (n: string) => rig.rest[bone(`${n}_${side}`)], knuckle = rotate(hand, rest('middle_01').map((v, k) => v - rest('hand')[k]) as Vec3)
  // the fingers are longer than something low is high: they bend for the thumb to get down to it as well
  const low = smooth((0.95 * palm - h) / (0.6 * palm)), over = Math.max(CLAW.over * palm, mix(CLAW.fingers, CURLED.fingers, low) * palm + CLAW.floor - h), at = [knuckle[0] - g * (half + mix(CLAW.out, CURLED.out, low) * palm), knuckle[1] - over - h / 2, knuckle[2] + 0.02 * palm] as Vec3, box = { size: thing.size, at, yaw, roll: 0 }, from = rotate(back, at)
  const shut = [...clasped(rig, side, [0, 0, 0], hand, box, { small: true }).filter(([n]) => !n.startsWith('thumb')), ...opposed(rig, side, [0, 0, 0], hand, box, [-g, 0, 0], h / 2 - Math.min(0.025, h / 2))]
  return { side, half, yaw, along, out, turn: mul(back, ry(yaw)), from, to: from, shut, wrist: b, away }
}
/** Where that hand has it, `held` from as it was taken to as it is carried. */
export function inHand({ side, turn, from, to }: Grasp, world: World, held = 1): { at: Vec3; turn: Quat } {
  const k = bone(`hand_${side}`), q = world.rotation[k], p = world.position[k], on = rotate(q, from.map((v, i) => mix(v, to[i], held)) as Vec3)
  return { at: p.map((v, i) => v + on[i]) as Vec3, turn: mul(q, turn) }
}
/** part of the way from one turn to another */
export function between(a: Quat, b: Quat, k: number): Quat {
  const near = a.reduce((sum, v, i) => sum + v * b[i], 0) < 0 ? -1 : 1, q = a.map((v, i) => mix(v * near, b[i], k)), n = Math.hypot(...q)
  return q.map((v) => v / n) as Quat
}

/** How far the trunk leans to the other side, degrees, for as much as those ten people had: they did not agree on that, from 2.2 to one side to 2.5 to the other, and this is the most of it. */
const LEAN = 2.5
/** how far that takes the own weight, metres for each radian, by the length of a leg of 87 cm: trunk, arms and head are half of it */
const LEVER = 0.17
/** An arm that hangs with something in its hand hangs down as near to the hip as that lets it: `leg` metres between it and the skin there, less for a round one, which lies in the hollow of the hand. How far below the wrist it is, in palms, and how
 *  much nearer to the body than the line of the arm, metres, were found on the skin of five people. Our choice. */
const HANGS = { leg: { sided: 0.056, round: 0.062 }, below: 0.85, off: { sided: -0.008, round: 0.03 }, most: 13 * deg }
/** A forearm that is up as in a run has its hand before the belly and not beside the hip: from which bend of the elbow to which that begins, and how far the arm goes out then for a thing of 7 cm and at most, degrees; what is under a hand laid back needs less. */
const RUNS = [48 * deg, 75 * deg] as const, ROOM = [5.5, 10], BELOW = 0.6
/** how much of what an upper arm goes out and turns in as it swings stays, for an arm with something in its hand and for the free one */
const FLARES = { full: 0.35, free: 0.4 }
/** what 11.3 kg took from the swing of that arm and from the turn of the chest, shares, how much further that elbow was bent and the free arm out, degrees; and from the time of a stride, share */
const SWING = 0.67, TURN = 0.3, ELBOW = 2.5, OPEN = 3.3, TIME = 0.015
/** how long the arm takes to swing like that, seconds */
const COMES = 0.9
/** and something round to come the rest of its way from the fingertips to the palm */
const ROLLS = 0.4

const running = (elbow: number) => smooth((elbow - RUNS[0]) / (RUNS[1] - RUNS[0]))
/** What a thing in that hand does to the body of somebody upright, `k` of it. */
export function bears(b: Body, { side, half, wrist, away }: Grasp, much: number, k: number) {
  b.side += (side === 'r' ? 1 : -1) * LEAN * deg * much * k
  b[`${side}.wrist`] -= wrist * k
  b[`${side}.abd`] += mix(away, Math.min(ROOM[1], ((ROOM[0] * half) / 0.035) * (wrist ? BELOW : 1)) * deg, running(b[`${side}.elbow`])) * k
}
/** How far the hips go to the other side for both weights to be where the own one was: what the leaning trunk does not do. `off` is how far that hand has it aside of the own weight. */
export function aside(side: Side, part: number, much: number, off: number, heading: number, k = 1): [number, number] {
  const by = (part * off + (side === 'r' ? 1 : -1) * LEVER * LEAN * deg * much) * k
  return [by * Math.cos(heading), -by * Math.sin(heading)]
}
/** how far aside of `com` something is for somebody who faces `heading`, metres, to the left */
export const beside = (at: Vec3, com: Vec3, heading: number) => (at[0] - com[0]) * Math.cos(heading) - (at[2] - com[2]) * Math.sin(heading)

export class Handed {
  readonly thing: Thing
  readonly change: Change
  readonly still = true
  /** on no shoulder */
  readonly lies = undefined
  readonly grasp: Grasp
  goes: Vec3 = [0, 0, 0]
  private readonly much: number
  private readonly part: number
  /** the upper arm at rest, about which it swings */
  private readonly rest: number
  private readonly hangs: Body
  private readonly off: { x: number; v: number }
  private heading: number
  private t = 0
  /** how far it had come into the palm when this began, 0 to 1 */
  private readonly held: number

  constructor(rig: Rig, thing: Thing, grasp: Grasp, rest: Body, off: number, heading: number, held = 1) {
    this.held = held
    this.thing = thing
    this.grasp = grasp
    this.much = inOne(thing.mass, rig.measures.weight)
    this.part = thing.mass / (thing.mass + rig.measures.weight)
    this.change = { time: TIME * this.much, speed: 0 }
    this.rest = rest[`${grasp.side}.flex`]
    this.hangs = rest
    this.off = { x: off, v: 0 }
    this.heading = heading
  }
  /** `room` is how far each arm is kept off the body on top of what `b` says, radians */
  bend(b: Body, dt: number, room?: Record<Side, number>): Body {
    this.t += dt
    return this.now(b, room)
  }
  now(b: Body, room: Record<Side, number> = { l: 0, r: 0 }): Body {
    const out = { ...b }, { side } = this.grasp, k = Math.min(1, this.much) * gentle(this.t / COMES)
    out[`${side}.flex`] = mix(out[`${side}.flex`], this.rest, SWING * k)
    out[`${side}.elbow`] += ELBOW * deg * k
    out.twist *= 1 - TURN * k
    // and neither arm goes out with every step as it does with nothing in the hands
    for (const s of SIDES) for (const [n, k] of [['abd', 1], ['rot', -TURNS]] as const) out[`${s}.${n}`] += (this.hangs[`${s}.${n}`] - b[`${s}.${n}`] - k * room[s]) * ((1 - FLARES[s === side ? 'full' : 'free']) * gentle(this.t / COMES) * (1 - running(b[`${s}.elbow`])))
    out[`${other(side)}.abd`] += OPEN * deg * k
    bears(out, this.grasp, this.much, 1)
    return out
  }
  /** a body that already does what is for the thing, without that */
  bare(b: Body): Body {
    const out = { ...b }
    bears(out, this.grasp, this.much, -1)
    return out
  }
  shift(): [number, number] {
    return aside(this.grasp.side, this.part, this.much, this.off.x, this.heading)
  }
  ready() {}
  reach() {}
  hold(_: Solved, __: Vec3, heading: number): Partial<Record<Side, Hold>> {
    this.heading = heading
    return { [this.grasp.side]: closed(this.grasp) }
  }
  /** It goes where the hand went. */
  follow(world: World, com: Vec3, dt: number) {
    const { at, turn } = inHand(this.grasp, world, mix(this.held, 1, gentle(this.t / ROLLS))), { thing } = this
    this.goes = at.map((v, k) => (v - thing.at[k]) / dt) as Vec3
    thing.at = at
    thing.turn = turn
    follow(this.off, clamp(beside(at, com, this.heading), -0.6, 0.6), 4, dt)
  }
}
/** a hand that has it, on an arm that goes its own way */
export const closed = ({ shut }: Grasp): Hold => ({ palm: [0, 0, 0], out: [1, 0, 0], along: [0, -1, 0], elbow: [0, 1, 0], weight: 0, fist: shut ? 0 : FIST, shut: shut && { fingers: shut, share: 1 } })
