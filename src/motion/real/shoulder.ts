/**
 * A box on one shoulder: the way there from before the belly and what body and hands do for it, `t` seconds after it set off, and how somebody
 * walks with it. Nobody we may use was recorded doing this. The way is our choice, tried on the skin of five people. What it does to steps and trunk is
 * an approximation, taken from the abstract of a study of ten youths of 11 to 13 with a bag on a strap over one shoulder
 * (Pascoe et al. 1997, docs/carrying.md), and not a measure of a box.
 */
import { inverse, rotate, ry } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import { clamp, mix } from '../../person/person.ts'
import type { Measures } from '../../person/measure.ts'
import type { Vec3 } from '../../person/vec.ts'
import type { Rig, Solved } from '../solver.ts'
import type { Thing } from './acting.ts'
import { deg, follow, gentle, other, smooth, wrap, type Side } from './legs.ts'
import { strapped, type Change } from './load.ts'
import type { Body, Hold, Lying } from './piece.ts'

export const during = (t: number, [from, long]: readonly number[]) => gentle((t - from) / long)
const unit = (v: Vec3) => { const n = Math.hypot(...v); return v.map((x) => x / n) as Vec3 }

export const HOIST = {
  // [begins, lasts]: the hand on that side goes under the box, the box goes up along the chest and aside until its lower edge is at the top of the chest, from there over the shoulder, turns, goes back over it, the hand on that side comes to its end ahead, the box comes down; the other hand leaves
  under: [0.5, 0.5], up: [0.25, 0.9], across: [0.21, 0.69], over: [1.15, 0.6], turn: [1.2, 0.75], goes: [1.26, 0.7], back: [1.22, 0.65], land: [1.9, 0.5], leave: [2.45, 0.65],
  // the knees give while it is at the chest, and send it over the shoulder
  dip: [0.75, 0.42],
  // metres: how far below the shoulder joint its lower edge is while it is at the chest
  chest: 0.06,
  // metres: how much of it may lie behind the shoulder, how far a short one is ahead of it at least, how far over its place and how far outside it it passes, the air between it and the body
  rear: 0.173, front: 0.252, high: 0.012, wide: 0.03, air: 0.027,
  // degrees: the head makes room as it passes, the chest leans back, the trunk turns with the arm that holds on
  roll: 14, lean: 6, twist: 12.85,
  // the palm on that side: metres from the middle under the box, and at the end over its lower edge and behind it, so that the edge lies across the roots of the fingers, share of the way to its outer side as it turns, how far outside the shoulder and outside the middle of the box at the end and how much of it is still under that at least, how much it looks up from ahead at the end, degrees
  near: { middle: -0.091, low: -0.007, back: 0.0205, outer: 0.27, beside: 0.02, past: 0.042, half: 0.038, up: 55 },
  // the other palm at the end: metres before the end ahead, and under the lower edge
  far: { ahead: -0.007, low: -0.025 },
  // degrees: how steep the fingers are, those under the box and at the end, those of the other hand on the way and at the end; how far each hand closes round its edge
  steep: { near: [21.346, 55.246], far: [89.196, 50.365] }, round: { near: 0, far: 32.027 },
  // degrees the arm that is done goes ahead and its elbow bends as it sinks
  away: [0, 40],
  // how closed the hands are where they do not meet the box: under it and at the end, on its far side and at the end
  fist: { near: [-0.221, -0.04], far: [-0.358, -0.069] },
  // the elbows, out, down and back: of the hand under the box and at the end, of the other one, and of that one on the side of a box that goes up: with the elbow out, its wrist would have to bend back further than wrists do
  elbow: { rises: [0.2, 1, -0.4], under: [0.015, 0.922, -0.568], end: [0, 0.8, -0.25], far: [1.238, 0.792, -0.8] },
}
/** What a box beside the head lies on and against, as the skin of five people of ours has it, metres and shares of what the neck is round: half a head with its ears and half a neck; how high the slope from the neck is over the
 *  joint of the neck where it leaves that, and how much it falls away; how high the shoulder is over its joint for each metre that is out from the neck, `less` what an arm that is not up as far as `Room` has it lowers that, `stout` how much more somebody of a BMI of 32 has there than one of 26. `gives` is how far a box sinks in, `air` what is between its near side and the head. */
const SEAT = { head: 0.24, neck: 0.16, slope: 0.08, falls: 0.7, shelf: 0.276, less: 0.011, stout: 0.008, gives: 0.014, air: 0.001 }
/** The near side of a box that lies on the shoulder `S` beside the neck `N` and the head `H`, and its lower face: as near to the head as it goes, on the shoulder or on the slope from the neck, whichever is higher. */
export function seat(N: Vec3, H: Vec3, S: Vec3, { girth: { neck: round }, bmi }: Pick<Measures, 'girth' | 'bmi'>, high: number, side: Side): [x: number, y: number] {
  const g = side === 'r' ? 1 : -1, neck = SEAT.neck * round, shelf = S[1] - SEAT.less + SEAT.shelf * Math.abs(S[0] - N[0])
  // one that ends below the ears goes nearer
  const ears = smooth((shelf + high - H[1]) / 0.05), out = Math.max(g * (N[0] - H[0]) + mix(neck, SEAT.head * round, ears), neck) + SEAT.air
  return [N[0] - g * out, Math.max(shelf, N[1] + SEAT.slope + SEAT.stout * clamp((bmi - 26) / 6, 0, 1) - SEAT.falls * (out - neck)) - SEAT.gives]
}
/** The narrowest and the widest box for a shoulder that is `out` from a neck that is `round`: the palm goes outside its middle with enough of it left to lie on, and no further out from its shoulder than `REACHES` of the arm. The last is our choice. */
export const depths = (out: number, round: number, arm: number): [number, number] => [2 * (HOIST.near.past + HOIST.near.half), 2 * (out + REACHES * arm - SEAT.head * round - SEAT.air - HOIST.near.past)]
const REACHES = 0.35
/** On the way back the other hand reaches for it in about 0.7 s, and nobody waits with both hands on it: how quickly the clock runs down to `from`, where that hand is there, and on to `to`, whatever it weighs,
 *  for the box to leave the shoulder a quarter of a second later. */
export const LEAVES = { reach: 1.24, from: 2.65, to: 1.78, rate: 1.65 }
/** when all of it is done, seconds */
export const THERE = HOIST.leave[0] + HOIST.leave[1] + 0.1
/** the furthest the trunk leans to the other side: in the study it was 8.5 degrees */
export const LEANS = 8 * deg
/** how far the hips come down as the knees give, shares of the leg */
export const DEEP = 0.085
/** How much of that they do for a box of `mass` for somebody of `weight`: 2 kg go up with the arms alone, a fifth of the own weight has all of it. Our choice. */
export const works = (mass: number, weight: number) => clamp((mass / weight - 0.04) / 0.16, 0, 1.15)
/** how much of that a box goes down that comes to lie on the shoulder: the chest rises meanwhile */
const SAGS = 0.15
/** how much of that the head follows, and how much it leans away from any box beside it; how much further the free arm is off the body, and how much less the chest turns: the last two as with a weight in one hand */
const HEAD = 0.1, SHY = 4 * deg, OPEN = 3.3 * deg, HANGS = 0.8, TURNS = 0.3
/** how quickly the box follows the shoulder it lies on, a second, and what is between them: it gives more under the box than along it */
const RIDES = 30, GIVES = 22, KEEPS = 34
/** The chest goes along with a load on it as something heavy does, whatever the hips do under it, and how quickly, a second: the first step of the recorded people swung it by 3 degrees in 0.06 s. For
 *  each way the loins bend, that of the hips, and whether the two add up. */
const STEADY = [['side', 'list', -1], ['flex', 'tilt', 1], ['twist', 'turn', 1]] as const, SWINGS = 15
/** How much of what the chest and the head rock from side to side with every step is left with a box between shoulder and head, about where it is over `long` seconds: all of it took the neck an inch up and down beside the box, and the head into it. Our choice. */
const ROCKS = { left: 0.25, head: 0.25, long: 1.6 }
/** The furthest the head turns towards a box beside it. Whoever turns on the spot looks 20 degrees ahead of the chest, which put the face 14 to 28 mm into the box on that side; they turn chest and head together instead. Our choice. */
const LOOKS = 4 * deg

/** how far the knees have given `t` seconds after the box set off: before it is sent over the shoulder, and a little as its weight comes down there, but not as it is taken off again */
export function dips(t: number, down = false): number {
  return bows(t) + (down ? 0 : 0.3 * sags(t))
}
const bows = (t: number) => during(t, HOIST.dip) * (1 - during(t, HOIST.over)), sags = (t: number) => during(t, HOIST.land) * (1 - gentle((t - HOIST.land[0] - HOIST.land[1]) / 0.5))
/** The way to a shoulder: where the box lies at the end, how high its middle is while its lower edge is at the top of the chest, how far the body comes down as the knees give, and the box itself. */
export interface Way { to: Vec3; chest: number; gives: number; size: Vec3 }
/** Where a box is that goes from `x` and `high`: up along the chest and aside, over the shoulder and down on it. However it is turned, its near side stays as far from the head as at the end. */
export function passes(t: number, x: number, high: number, { to, chest, gives, size: [w, , d] }: Way, side: Side, down = false): [number, number] {
  const turn = Math.abs(turned(t, side)), beside = to[0] - (side === 'r' ? 1 : -1) * (HOIST.wide * (1 - during(t, HOIST.land)) + (w * Math.cos(turn) + d * Math.sin(turn)) / 2 - d / 2), rests = Math.max(chest, high)
  return [mix(x, beside, during(t, HOIST.across)), mix(mix(high, rests, during(t, HOIST.up)), to[1] + HOIST.high, during(t, HOIST.over)) - HOIST.high * during(t, HOIST.land) - gives * (bows(t) + (down ? 0 : SAGS * sags(t)))]
}
/** how far it has turned: lengthways beside the head, what was its side ahead */
export const turned = (t: number, side: Side) => (side === 'r' ? 1 : -1) * (Math.PI / 2) * during(t, HOIST.turn)
/** how much of the lean is there */
export const leaning = (t: number) => during(t, [HOIST.across[0], HOIST.land[0] + HOIST.land[1] - HOIST.across[0]])

/** What the body does for it, over the body that has it before the belly; `lean` is how far the trunk leans at the end, `works` how much of the push comes from the knees. */
export function hoisted(b: Body, t: number, heading: number, side: Side, lean: number, leg: number, works: number, down = false) {
  const g = side === 'r' ? 1 : -1, free = other(side), dip = works * dips(t, down), on = during(t, HOIST.back), rises = during(t, HOIST.up), lands = during(t, HOIST.land)
  b.y -= DEEP * leg * dip
  b.z -= 0.035 * dip * Math.cos(heading)
  b.x -= 0.035 * dip * Math.sin(heading)
  b.tilt += 9 * deg * dip
  // the free shoulder goes along with its hand
  b.twist += g * HOIST.twist * deg * during(t, HOIST.across) * (1 - during(t, HOIST.leave))
  // the arm that is done sinks in front of the body, not through it
  const go = clamp((t - HOIST.leave[0]) / (HOIST.leave[1] + 0.45), 0, 1), round = gentle(go * 3) * (1 - gentle((go - 0.35) / 0.65))
  b[`${free}.flex`] += HOIST.away[0] * deg * round
  b[`${free}.elbow`] += HOIST.away[1] * deg * round
  // the box lies against the chest as it goes up, and the chest leans back under it
  b.flex -= HOIST.lean * deg * rises * (1 - on)
  // the head makes room for it to pass
  b.roll += g * HOIST.roll * deg * during(t, HOIST.across) * (1 - lands)
  bears(b, side, lean, { trunk: leaning(t), head: lands, arm: on, free: gentle(go) })
}
/** What stays of that for as long as it lies there. */
function bears(b: Body, side: Side, lean: number, k: { trunk: number; head: number; arm: number; free: number }) {
  const g = side === 'r' ? 1 : -1
  b.side += g * lean * k.trunk
  b.roll += g * (HEAD * lean + SHY) * k.head
  b[`${side}.shrug`] += 6 * deg * k.arm
  // a free arm hangs, whichever way the trunk leans
  b[`${other(side)}.abd`] += (OPEN - HANGS * lean) * k.free
}

/** Moves the hands from where they have a box before the belly, `hands`, to where they have it on the shoulder. The one on that side goes below the lower edge and bears it, and has turned to what is ahead by the time it lies there: palm at the
 *  edge, fingers up along that face, elbow down. The other one keeps it from the far side until it lies still. `under` is a box that both have from below already, `shoulder` how far that joint is from the middle of the body, `off` how far the middle of the box. */
export function hoistedHands(hands: Record<Side, Hold>, t: number, box: Thing, heading: number, side: Side, { grip: high, under: below, shoulder, off }: { grip: number; under: boolean; shoulder: number; off: number }, away = 0) {
  const g = side === 'r' ? 1 : -1, [w, h, d] = box.size, o = heading, q = during(t, HOIST.turn), e = during(t, HOIST.back), near = hands[side], far = hands[other(side)]
  // from the shoulder to the other one, whatever side it is
  const my: Vec3 = [g * Math.cos(o), 0, -g * Math.sin(o)], front: Vec3 = [Math.sin(o), 0, Math.cos(o)], ahead: Vec3 = [Math.sin(box.yaw), 0, Math.cos(box.yaw)], across: Vec3 = [g * Math.cos(box.yaw), 0, -g * Math.sin(box.yaw)]
  const fingers = (way: Vec3, slope: number) => way.map((v, k) => v * Math.cos(slope * deg) + (k === 1 ? Math.sin(slope * deg) : 0)) as Vec3
  const on = (x: number, y: number, z: number) => [0, 1, 2].map((k) => box.at[k] + across[k] * x + ahead[k] * z + (k === 1 ? y : 0)) as Vec3
  const square = (v: Vec3, n: Vec3) => { const into = v.reduce((sum, c, k) => sum + c * n[k], 0); return unit(v.map((c, k) => c - into * n[k]) as Vec3) }
  const blend = (from: Hold, to: Pick<Hold, 'palm' | 'out' | 'along' | 'elbow'>, k: number) => {
    const mixed = (n: 'palm' | 'out' | 'along' | 'elbow') => from[n].map((v, i) => mix(v, to[n][i], k)) as Vec3, out = unit(mixed('out'))
    Object.assign(from, { palm: mixed('palm'), out, along: square(mixed('along'), out), elbow: mixed('elbow') })
  }
  {
    // what the palm looks away from: the side, then the floor, then what is ahead
    const goes = below ? mix(0.6, 1, during(t, HOIST.under)) : during(t, HOIST.under), closes = smooth((e - 0.35) / 0.65), up = mix(smooth((goes - 0.1) / 0.8) * (Math.PI / 2), HOIST.near.up * deg, closes), grip = high - h / 2
    const turns = across.map((v, k) => -v * Math.cos(up) - (k === 1 ? Math.sin(up) : 0)) as Vec3, round = HOIST.round.near * deg * closes
    const out = turns.map((v, k) => v * Math.cos(round) - ahead[k] * Math.sin(round)) as Vec3
    // in line with the shoulder, for the elbow to hang under it
    // and outside the middle of the box, or that would turn over: the shoulder has it on the other side of that
    const last = Math.max(Math.min(off - shoulder - HOIST.near.beside, -HOIST.near.past), HOIST.near.half - d / 2)
    const palm = on(mix(mix(mix(-w / 2, 0.07 - w / 2, smooth((goes - 0.5) / 0.5)), HOIST.near.middle, q), HOIST.near.back - w / 2, smooth(e / 0.7)), mix(mix(grip, -h / 2, smooth(goes / 0.55)), HOIST.near.low - h / 2, smooth((e - 0.6) / 0.4)), mix(-(d / 2 - 0.06) * HOIST.near.outer * q, last, e))
    const elbow = near.elbow.map((v, k) => mix(mix(v, HOIST.elbow.under[k], goes), HOIST.elbow.end[k], e)) as Vec3
    // a thumb that goes round the edge needs a little more room
    blend(near, { palm: palm.map((v, k) => v + out[k] * (away + 0.04 * goes * (1 - goes))) as Vec3, out, along: square(fingers(front, mix(mix(-34, HOIST.steep.near[0], goes), HOIST.steep.near[1], closes)), out), elbow }, gentle((t - HOIST.under[0] + 0.1) / 0.5))
    near.fist = smooth(t / 0.35) * mix(HOIST.fist.near[0], HOIST.fist.near[1], e)
    // Flatten the fingers before the wrist goes under the edge. Wrap
    // again once the box has turned and the hand can bear it from below.
    const wrap = 1 - smooth((t - HOIST.under[0] + 0.2) / 0.35) + smooth((t - HOIST.goes[0] - 0.25) / 0.45)
    near.shape = { open: 1, close: 1, wide: 0, wrap, press: 0 }
  }
  {
    // the other palm goes down to the lower edge, for a hand higher up would come too near its shoulder at the chest, and stays on the side of the box that looks away from that shoulder: round its edge, then along what was its front to the end ahead
    const go = during(t, HOIST.leave), round = smooth((q - 0.2) / 0.35), wraps = HOIST.round.far * deg * smooth((e - 0.5) / 0.5), grip = mix(high, 0.01, below ? 1 : during(t, [0.1, 0.6])) - h / 2
    const out = unit(across.map((v, k) => mix(v, ahead[k], round) * Math.cos(wraps) - v * Math.sin(wraps)) as Vec3)
    const palm = on(mix(w / 2, mix(0.02, HOIST.far.ahead - w / 2, e), smooth((q - 0.4) / 0.6)), mix(grip, HOIST.far.low - h / 2, q), (d / 2) * smooth(q / 0.4))
    // where it lets go it stays in the air while the arm sinks back to the side
    blend(far, { palm: palm.map((v, k) => v + my[k] * 0.06 * go) as Vec3, out, along: square(fingers(front, mix(mix(-34, HOIST.steep.far[0], during(t, HOIST.up)), HOIST.steep.far[1], e)), out), elbow: far.elbow.map((v, k) => mix(mix(v, HOIST.elbow.rises[k], during(t, [0.1, 0.7])), HOIST.elbow.far[k], smooth(q / 0.45))) as Vec3 }, gentle((t - (below ? 0.5 : 0)) / 0.6))
    far.weight = 1 - gentle((t - HOIST.leave[0] - 0.08) / HOIST.leave[1])
    far.fist = smooth(t / 0.35) * mix(mix(HOIST.fist.far[0], HOIST.fist.far[1], e), 0.05, go)
    // Slide the open hand around the far corner. Hold briefly while
    // the box settles on the shoulder, then open before the arm drops.
    const wrap = 1 - smooth((t - HOIST.up[0] + 0.1) / 0.4) + smooth((t - HOIST.land[0] + 0.1) / 0.57) * (1 - smooth((t - HOIST.leave[0]) / 0.38))
    far.shape = { open: far.weight, close: 0, wide: 1, wrap, press: 0 }
  }
}

/** A box on the shoulder of somebody who walks, turns, stops and stands: it goes with the chest, and one hand is on it. */
export class Shouldered {
  readonly thing: Thing
  readonly change: Change
  readonly still = true
  readonly lies: Lying
  private readonly part: number
  private readonly much: number
  private readonly heading: { x: number; v: number }
  /** from the chest to the shoulder as the chest has it, from there to the middle of the box, which stays level, and how much further that is turned */
  private readonly from: Vec3
  private readonly over: Vec3
  private readonly turn: number
  private readonly borne: { x: number; v: number }[]
  private readonly felt: Vec3
  private t = 0
  goes: Vec3 = [0, 0, 0]

  constructor(rig: Rig, thing: Thing, lies: Lying, pose: Pick<Solved, 'world'>) {
    const p = pose.world.position[bone('spine_03')], turn = pose.world.rotation[bone('spine_03')]
    this.thing = thing
    this.lies = lies
    this.part = thing.mass / (thing.mass + rig.measures.weight)
    this.change = strapped(thing.mass, rig.measures.weight)
    this.much = Math.min(1, lies.lean / LEANS)
    const s = pose.world.position[bone(`upperarm_${lies.side}`)]
    this.from = rotate(inverse(turn), s.map((v, k) => v - p[k]) as Vec3) as Vec3
    this.heading = { x: this.faces(pose), v: 0 }
    this.turn = wrap(thing.yaw - this.heading.x)
    this.over = rotate(ry(-this.heading.x), thing.at.map((v, k) => v - s[k]) as Vec3) as Vec3
    this.borne = s.map((x) => ({ x, v: 0 }))
    this.felt = [...s]
  }
  private faces({ world }: Pick<Solved, 'world'>) {
    const f = rotate(world.rotation[bone('spine_03')], [0, 0, 1])
    return Math.atan2(f[0], f[2])
  }
  private readonly trunk: Partial<Record<string, { x: number; v: number }>> = {}
  private rocks?: { chest: number; head: number }
  bend(b: Body, dt: number, _?: Record<Side, number>): Body {
    this.t += dt
    const out = { ...b }, side = b.side - b.list
    const { chest: was, head } = (this.rocks ??= { chest: side, head: b.roll }), k = 1 - Math.exp(-dt / ROCKS.long)
    this.rocks = { chest: mix(was, side, k), head: mix(head, b.roll, k) }
    out.roll = mix(this.rocks.head, b.roll, ROCKS.head)
    for (const [n, hips, g] of STEADY) {
      const chest = n === 'side' ? mix(this.rocks.chest, side, ROCKS.left) : b[n] + g * b[hips], at = (this.trunk[n] ??= { x: chest, v: 0 })
      // they turn round and round
      out[n] = b[n] + wrap(follow(at, at.x + wrap(chest - at.x), SWINGS, dt) + (2 / SWINGS) * at.v - b[n] - g * b[hips])
    }
    return this.now(out)
  }
  now(b: Body, _?: Record<Side, number>): Body {
    const out = { ...b }
    out.twist *= 1 - TURNS * this.much * gentle(this.t / 0.9)
    bears(out, this.lies.side, this.lies.lean, { trunk: 1, head: 1, arm: 1, free: 1 })
    const g = this.lies.side === 'r' ? -1 : 1, chest = out.turn + out.twist, to = g * wrap(out.face - chest)
    if (to > 0) out.face = chest + g * LOOKS * Math.tanh(to / LOOKS)
    return out
  }
  /** a body that already does what is for the box, without that */
  bare(b: Body): Body {
    const out = { ...b }
    bears(out, this.lies.side, this.lies.lean, { trunk: -1, head: -1, arm: -1, free: -1 })
    return out
  }
  /** How far the hips go to the side and back for both weights together to be where the own one was: what the trunk does not do. */
  shift(com: Vec3): [number, number] {
    return aside(this.lies, this.part, this.thing.at, com, this.heading.x)
  }
  ready() {}
  reach() {}
  hold(pose: Solved, _: Vec3, heading: number, dt: number): Partial<Record<Side, Hold>> {
    const { thing, lies, borne, felt } = this, q = pose.world.rotation[bone('spine_03')], p = pose.world.position[bone('spine_03')], on = rotate(q, this.from), h = this.heading
    // half of the delay is taken out, for with none it shook with the chest: in a turn on the spot it came 7 degrees after the chest, into the face
    const yaw = follow(h, h.x + wrap(this.faces(pose) - h.x), RIDES / 2, dt) + (2 / RIDES) * h.v
    const over = rotate(ry(yaw), this.over), at = p.map((v, i) => { const b = borne[i]; const gives = i === 1 ? GIVES : KEEPS; felt[i] += (v + on[i] - felt[i]) * (1 - Math.exp(-gives * dt)); return follow(b, felt[i], RIDES, dt) + (2 / RIDES + 1 / gives) * b.v + over[i] }) as Vec3
    this.goes = at.map((v, i) => (v - thing.at[i]) / dt) as Vec3
    thing.at = at
    thing.yaw = yaw + this.turn
    return { [lies.side]: held(thing, heading, lies) }
  }
}
/** the hand on a box that lies there */
function held(box: Thing, heading: number, lies: Lying): Hold {
  const none = (): Hold => ({ palm: [0, 0, 0], out: [1, 0, 0], along: [0, 1, 0], weight: 1, fist: 0, elbow: [0, 1, 0], box }), hands = { l: none(), r: none() }
  hoistedHands(hands, THERE, box, heading, lies.side, lies)
  return hands[lies.side]
}
/** how far the hips give way to a load at `at`, for a trunk that leans `k` of its way */
export function aside(lies: Pick<Lying, 'side' | 'leant'>, part: number, at: Vec3, com: Vec3, heading: number, k = 1): [number, number] {
  const by = (lies.side === 'r' ? 1 : -1) * lies.leant * k
  return [part * (at[0] - com[0]) + by * Math.cos(heading), part * (at[2] - com[2]) - by * Math.sin(heading)]
}
