/**
 * What is done standing, on recorded pieces: crouch and rise, lift a box from the floor, pick up something light.
 *
 * The recording says how the body goes down and up, when, and where its weight is. Feet and hands are ours: feet stay on
 * their prints, hands stay on the thing. People and boxes differ from the recorded ones, so the body goes as deep as its
 * own hands need, by more or less of the recorded way down; and the box goes up where shins, knees and belly leave it room.
 */
import { localRotations } from '../../body/joints.ts'
import { forward, type World } from '../../body/pose.ts'
import { inverse, mul, rotate, ry, type Quat } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import type { Ask } from '../ask.ts'
import { planted, type FootShape } from '../feet.ts'
import { centreOfMass, type Rig } from '../solver.ts'
import type { Worn } from '../worn.ts'
import { breathing } from '../stand.ts'
import { clamp, mix } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { first, type Work } from './work.ts'
import { below, gripOf, HANGS, handOn, placesOf, shifted, SHIFTS, sides, ROCKS, tipped } from './clasp.ts'
import { handFrame, PALM, turnOf } from './hand.ts'
import { aside as besides, bears, beside, between, FIST, graspOf, inHand, type Grasp } from './handed.ts'
import { TooHeavy, inOne } from './load.ts'
import { deg, gentle, other, SIDES, smooth, type Side } from './legs.ts'
import { aside, during, HOIST, hoisted, hoistedHands, leaning, DEEP, LEANS, LEAVES, passes, seat, THERE, turned, works, type Way } from './shoulder.ts'
import { Playing, put, type Body, type Hold, type Look, type Lying, type Piece, type Place, type Recorded } from './piece.ts'

/** A thing in the world: breadth, height and depth in metres, mass, its middle, and its turns about the vertical and forward. */
export interface Thing { size: Vec3; mass: number; at: Vec3; yaw: number; roll: number; /** how it is turned in the world, written for as long as somebody has it: for a box the same as those two say */ turn?: Quat; round?: boolean; /** where along it the hands below it are as it leaves the floor and as it is carried, of its depth from its middle */ place?: readonly [number, number] }

const TAU = Math.PI * 2
/** air between the body and what it carries, metres */
const ROOM = 0.03
/** and what lies against it */
const CLOSE = 0.008
/** how much further ahead belly, waist, bust and chest are than the balls that stand for them, metres: on the skin of seven people of ours, half as much on the heavy one */
const FRONT = [0.02, 0.045, 0.058, 0.028]
/** how much less far the chest comes in somebody who leans back to have a box on it, metres */
const LOWER = 0.03
/** how much deeper a head is than wide, with some air beside it */
const NARROW = 1.9
/** how open the hands are that lie on the sides of a box, of a fist */
export const HANDS = 0.41
/** as far as the shin leans with the heel down, and how far the weight stays ahead of the ankles, metres */
const SHIN = 40 * deg
const AHEAD = 0.045
/** how long the hands take to the thighs at least, seconds: in half of it they shot there at 2 metres a second */
const WAY = 0.85
/** and how much further the elbow bends, and the arm goes out and ahead, halfway there and back: straight from hanging to lying the hand went through the thigh */
const ROUND: Vec3 = [45 * deg, 16 * deg, 0]
/** the same for the free hand of somebody who takes something from the floor: their trunk is ahead of the leg already, so the arm hangs before the thigh, comes down on it and stays below the elbow */
const LEANS_ON: Vec3 = [-10 * deg, 6 * deg, 0]
/** how far down the thigh the palm lies: shorts reach that far too */
const THIGH = 0.87
/** Under a trunk that comes down to it that hand slides onto the knee, from when the shoulder is `from` of an arm from where it lay to when it is `to`: its palm lies on the slope of the kneecap then, tipped by
 *  `tips` degrees, its middle `ahead` metres past the joint. The elbow looks back along the ribs (out, down and back).
 *  Over cloth the hand lies higher, and the shoulder of somebody heavy comes so near to it that an elbow folds no further. Whoever `needs` it, by how near that will be at the lowest, in arms, all of it below the
 *  first and none above the second, takes the hand round to the `outside` of the knee, degrees, from when the shoulder is `close` to when it is `closer`; and the elbow looks out as well, and only out once the
 *  wrist is `passed` of the arm behind the shoulder. Where the hand stayed, the elbow had no way left but up over the back, like a wing. Our choice. */
const SLIDES = { from: 0.94, to: 0.58, tips: 30, ahead: 0.005, elbow: [0.6, -0.3, 1], passed: 0.35, close: 0.6, closer: 0.4, outside: 64, needs: [0.46, 0.47] } as const
/** How thick the palm is from the bones to the skin, of the girth of the wrist: from the skin of 100 people of ours, within 1.2 mm in most. By the length of the palm, as other holds have it, it was up to 19 mm too much. */
const FLESHY = 0.202
/** how far trousers lie from the bones beside a knee, on top of the girth there, metres: on two dressed people of ours */
const BESIDE = 0.032
/** How a bent knee goes on from the top of the thigh to the front of the shin: flat sides about the joint, each turned by so much of the bend of the knee from the top of the thigh, and how much nearer to
 *  the joint it is than the top right over that, metres. From the skin of 88 people of ours who stooped, within 3 to 5 mm in most of them. */
const KNEE_SIDES = [[0.16, 0.008], [0.32, 0.013], [0.5, 0.0185], [0.8, 0.029], [1, 0.02]] as const
/** For whoever is not told how high the cloth lies (src/motion/worn.ts): how far it is over the line from hip to knee, in radii of the thigh, of its middle and
 *  of its lower end, twice: `Worn` says at how much of the way. Trousers measured on four dressed bodies of the page (tools/base-movimento/lap.ts), less up to
 *  1 cm, so that no hand hovers high over shorts; a tube of the girth of a straight leg was 5 cm lower. */
const LAP = [1.4, 1.55, 1.7, 1.4] as const, WAYS = [0.8, 0.9, 1, 1.1]
/** The same of bare skin, metres: on five people of ours in a crouch it was 9.2 to 10, 8.6 to 9.3, 7.7 to 8.4 and 5.4 to 6.2 cm whatever their girth, and it gives a little. A stouter thigh than theirs is taken for as high as it is thick. */
const BARE = [0.091, 0.084, 0.076, 0.054] as const
/** how far aside of the top of the thigh the palm lies, degrees: the forearm comes from there */
const ASIDE = 14
/** the hand tips on its heel until the knuckles are down too, degrees, and how much higher its middle lies then, metres */
const TIPS = 14, SINKS = 0.001
/** how far off the thigh a hand on its way there or back is, metres, four times what it is halfway: it comes off before it goes */
const OFF = 0.28
/** the feet are set by two small steps before the piece begins: when each leaves, how long it is in the air, and when it all starts, seconds */
export const SET = { begin: -0.72, first: -0.66, second: -0.32, long: 0.31 }
/** as far as a knee bends in a crouch, the bones alone: our choice */
const KNEE = 112 * deg
/** as far as the knees bend of somebody who takes something light from the floor with both feet down: our choice */
const STOOPS = 93 * deg
/** How far out from the foot of that side it lies, metres, nearer for arms that do not get there: the arm goes down past the outside of the knee. Straight ahead of the foot, where it lay
 *  at first, the way from the shoulder led through the thigh. */
const ASIDES = [0.2, 0.16] as const
/** And how far the trunk leans to that side for it, further only for arms that do not get there otherwise: the other shoulder leaves the knee that its hand leans on. The elbow looks out, down and
 *  back like this. All of it is our choice, by the skin and trousers of twenty people of ours. */
const REACHES = [0, 3 * deg, 6 * deg, 9 * deg, 13 * deg], OUTWARD: Vec3 = [1, 0, 0.1]
/** the shoulder gives an arm that reaches so much more than is counted here, metres: with less missing the hand was on the thing in twenty people of ours */
const YIELDS = 0.016
/** the weight goes to the inner half of the foot that carries it, not to its middle */
const OVER_FOOT = 0.75
/** forearms come down to the box from above it: they need room between knees and box that much higher than its top, metres */
const OVER = 0.15
const mean = (a: Vec3, b: Vec3) => a.map((v, k) => (v + b[k]) / 2) as Vec3
/** Where the elbows go down there, out, down and back: over the knees of somebody who squats, nearly hanging for somebody who stoops. Higher up they hang. */
const SQUAT = [0.95, -0.2, 0.05], STOOP = [0.62, 0.28, 0.38]
/** how far the trunk leans at most: the recorded stoops reached 88 to 96 degrees, and short arms round a wide box need a few more */
const MOST = 102 * deg
/** how low the hips come above the ankles for a lift, in legs: the recorded ones came to 0.46 to 0.53 with bent knees */
const LOWEST = 0.42
/** the furthest a back bends, and hips on the way to a box: ours have 130 degrees, and this leaves a little for legs that also go out to the side */
const BACK = 64 * deg
const FOLD = 126 * deg

/** No way of bending brings both hands to the sides of this box. */
export class TooWide extends Error {}


export const bones = (rig: Rig) => { const long = (a: string, b: string) => Math.hypot(...rig.rest[bone(a)].map((v, k) => v - rig.rest[bone(b)][k])); return { thigh: long('thigh_l', 'calf_l'), shin: long('calf_l', 'foot_l') } }
/** The body without arms and with knees from two bones: enough to know how much room there is, a hundred times cheaper than a pose. */
export class Room {
  readonly rig: Rig
  private readonly shape: FootShape
  /** bodies posed since somebody asked */
  private posed = 0
  readonly spent = () => { const n = this.posed; this.posed = 0; return n }
  readonly reach: number
  readonly palm: number
  readonly weightOf: number
  /** upper arm and forearm, metres, and how far the middle of an arm stays off a box */
  private readonly arm: { upper: number; fore: number; thick: number; thicker: number }
  constructor(rig: Rig, shape: FootShape) {
    this.rig = rig
    this.shape = shape
    this.weightOf = rig.measures.weight
    this.palm = handFrame(rig, 'r').palm
    const j = rig.measures.joints, gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    this.arm = { upper: gap(j.shoulder, j.elbow), fore: gap(j.elbow, j.wrist), thick: rig.measures.girth.forearm / TAU + PASSES, thicker: rig.measures.girth.biceps / TAU + PASSES }
    this.reach = this.arm.upper + this.arm.fore
  }
  /** How much an arm lacks to pass beside a box, metres: shoulder and wrist from the middle of the box, the elbow out to the side. */
  cuts(shoulder: Vec3, wrist: Vec3, box: Vec3): number {
    const { upper, fore, thick, thicker } = this.arm, g = Math.sign(wrist[0]) || 1, from = [shoulder[0] * g, shoulder[1], shoulder[2]], to = [wrist[0] * g, wrist[1], wrist[2]], v = to.map((c, k) => c - from[k]), far = Math.hypot(...v), long = Math.min(far, 0.9995 * this.reach), u = v.map((c) => c / far)
    const along = (upper ** 2 - fore ** 2 + long ** 2) / (2 * long), high = Math.sqrt(Math.max(0, upper ** 2 - along ** 2)), flat = Math.hypot(1 - u[0] * u[0], u[0] * u[1], u[0] * u[2])
    const elbow = from.map((c, k) => c + u[k] * along + (((k ? 0 : 1) - u[0] * u[k]) / flat) * high)
    let lacks = -Infinity
    // the hand at the end of the forearm is the business of the clasp
    for (const [a, b, last, wide] of [[from, elbow, 6, thicker], [elbow, to, 5, thick]] as const) for (let i = 0; i <= last; i++) {
      const o = a.map((c, k) => Math.abs(c + ((b[k] - c) * i) / 6) - box[k] / 2), most = Math.max(...o)
      lacks = Math.max(lacks, wide - (most > 0 ? Math.hypot(...o.map((c) => Math.max(0, c))) : most))
    }
    return lacks
  }
  /** joints in a frame where the person faces +z */
  joints(b: Body, ankles: Record<Side, Vec3>, yaw: Record<Side, number>, hang = false) {
    this.posed++
    const { rig } = this, r = rig.rest, m = rig.measures, pelvis = { tilt: b.tilt, list: b.list, turn: b.turn }
    // shoulders come forward with arms that reach, and up to the neck and nearer to each other with arms that hang from a trunk that lies
    const arm = { flex: hang ? Math.max(60 * deg, b.tilt + b.flex) : 60 * deg, abd: 18 * deg }, rot = localRotations(m, { pelvis, spine: { flex: b.flex, side: b.side, twist: b.twist }, l: { arm }, r: { arm } })
    const w = forward(r, { rotations: rot, translation: [0, 0, 0] }), at = (n: string) => w.position[bone(n)], hips = [0, 1, 2].map((k) => (at('thigh_l')[k] + at('thigh_r')[k]) / 2)
    const by = [b.x - hips[0], b.y - hips[1], b.z - hips[2]], move = (n: string) => at(n).map((v, k) => v + by[k]) as Vec3
    const knee = {} as Record<Side, Vec3>, thigh = Math.hypot(...[0, 1, 2].map((k) => r[bone('thigh_l')][k] - r[bone('calf_l')][k])), shin = Math.hypot(...[0, 1, 2].map((k) => r[bone('calf_l')][k] - r[bone('foot_l')][k]))
    for (const s of SIDES) {
      const h = move(`thigh_${s}`), a = ankles[s], d = [0, 1, 2].map((k) => a[k] - h[k]), far = Math.min(Math.hypot(...d), 0.999 * (thigh + shin)), u = d.map((v) => v / Math.hypot(...d))
      const along = (thigh ** 2 - shin ** 2 + far ** 2) / (2 * far), out = Math.sqrt(Math.max(0, thigh ** 2 - along ** 2)), way = [Math.sin(yaw[s]), 0, Math.cos(yaw[s])], on = way[0] * u[0] + way[2] * u[2], f = way.map((v, k) => v - on * u[k]), n = Math.hypot(...f)
      knee[s] = [0, 1, 2].map((k) => h[k] + u[k] * along + (f[k] / n) * out) as Vec3
    }
    const chest = w.rotation[bone('spine_03')], waist = w.rotation[bone('spine_01')], front = (n: string, q: typeof chest, deep: number): Vec3 => { const p = move(n), f = rotate(q, [0, 0, deep]); return [p[0] + f[0], p[1] + f[1], p[2] + f[2]] }
    return { world: w, all: w.position.map((v) => v.map((c, k) => c + by[k]) as Vec3), shoulder: { l: move('upperarm_l'), r: move('upperarm_r') }, hip: { l: move('thigh_l'), r: move('thigh_r') }, knee, belly: front('spine_01', waist, m.depth.waist * 0.2), navel: front('spine_02', waist, m.depth.waist * 0.2), breast: front('spine_03', chest, m.depth.chest * 0.2) }
  }
  /** how far ahead the middle of all weight is, with both hands on a thing of this mass at `at` */
  weight(b: Body, ankles: Record<Side, Vec3>, yaw: Record<Side, number>, at: Vec3, mass: number): number {
    return this.middle(b, ankles, yaw, at, mass)[2]
  }
  /** and where it is, with those hands on it */
  middle(b: Body, ankles: Record<Side, Vec3>, yaw: Record<Side, number>, at: Vec3, mass: number, on: readonly Side[] = SIDES): Vec3 {
    const j = this.joints(b, ankles, yaw), p = [...j.all]
    for (const s of SIDES) {
      p[bone(`calf_${s}`)] = j.knee[s]
      p[bone(`foot_${s}`)] = ankles[s]
      // an arm that has nothing hangs
      const hand = on.includes(s) ? at : j.shoulder[s].map((v, k) => (k === 1 ? v - this.reach : v)) as Vec3
      p[bone(`hand_${s}`)] = hand
      p[bone(`lowerarm_${s}`)] = j.shoulder[s].map((v, k) => (v + hand[k]) / 2) as Vec3
    }
    const own = this.rig.measures.weight
    return centreOfMass(this.rig, { ...j.world, position: p }).map((v, k) => (v * own + at[k] * mass) / (own + mass)) as Vec3
  }
  /** How far ahead the middle of a box has to be to touch this trunk, head and right shoulder, for a box turned by `turn`: it comes from ahead until something is in its way. */
  touch(b: Body, x: number, y: number, turn: number, [w, h, d]: Vec3): number {
    const still = { l: [0, 0, 0], r: [0, 0, 0] } as Record<Side, Vec3>, { all, belly, navel, breast, shoulder } = this.joints(b, still, { l: 0, r: 0 }), m = this.rig.measures, head = all[bone('head')], neck = all[bone('neck_01')], c = Math.cos(turn), s = Math.sin(turn)
    // a head that leans aside takes its middle along
    const lean = 0.16 * Math.sin(b.roll), top: Vec3 = [head[0] + lean, head[1] + 0.09, head[2] + 0.02]
    const share = 1 - 0.5 * clamp((m.bmi - 28) / 10, 0, 1), soft = FRONT.map((v) => Math.max(0, v * share - 0.015))
    const throat = m.girth.neck / TAU + 0.015 - HOIST.air
    const balls: [Vec3, number][] = [[belly, m.depth.waist * 0.42 + soft[0]], [navel, m.depth.waist * 0.42 + soft[1]], [mean(navel, breast), m.depth.chest * 0.4 + soft[2] - LOWER], [breast, m.depth.chest * 0.4 + soft[3] - LOWER], [mean(breast, neck), m.depth.chest * 0.36 - LOWER], [neck, throat], [mean(neck, head), throat], [head, 0.09], [top, 0.105], ...SIDES.flatMap((q): [Vec3, number][] => {
      // the skin of five people ahead of the joint: the shoulder itself, and the chest below it
      const [X, Y, Z] = shoulder[q], big = m.depth.chest / 0.225, near = 0.012 - HOIST.air
      return [[[X, Y, Z + 0.02], 0.045 + near], [[X, Y - 0.08, Z + 0.03], 0.06 * big + near]]
    })]
    let z = Math.max(...balls.map(([p]) => p[2])) + 1
    for (let i = 0; i < 60; i++) {
      const gap = Math.min(...balls.map(([p, r]) => {
        const X = p[0] - x, Z = p[2] - z, past = (v: number, half: number) => v - clamp(v, -half, half), u = past(X * c - Z * s, w / 2), v = past(X * s + Z * c, d / 2)
        // a head is not as wide as it is deep
        return Math.hypot((u * c + v * s) * (p === head || p === top ? NARROW : 1), past(p[1] - y, h / 2), v * c - u * s) - r - HOIST.air
      }))
      if (gap < 1e-3) break
      z -= gap
      // nothing in the way at all
      if (z < head[2] - 1) break
    }
    return z
  }
  /** how far ahead the back of a box has to be for this body to have room behind it: the box spans `wide` and from `low` to `high` */
  behind(b: Body, ankles: Record<Side, Vec3>, yaw: Record<Side, number>, x: number, wide: number, low: number, high: number, against = false): number {
    const { belly, navel, breast, knee, hip } = this.joints(b, ankles, yaw), m = this.rig.measures, g = m.girth
    const air = against ? CLOSE : ROOM
    let most = -Infinity
    const ball = (p: Vec3, r: number) => {
      const dx = Math.max(0, Math.abs(p[0] - x) - wide / 2), dy = Math.max(0, low - p[1], p[1] - high), left = r * r - dx * dx - dy * dy
      if (left > 0) most = Math.max(most, p[2] + Math.sqrt(left))
    }
    for (const s of SIDES)
      for (let i = 0; i <= 6; i++) {
        const u = i / 6, mixed = (a: Vec3, c: Vec3) => a.map((v, k) => mix(v, c[k], u)) as Vec3
        ball(mixed(ankles[s], knee[s]), mix(g.ankle, g.calf, Math.min(1, u * 2)) / TAU + air)
        ball(mixed(knee[s], hip[s]), mix(g.lowerThigh, g.thigh, u) / TAU + air)
        // the shoe
        if (low < 0.1) ball([ankles[s][0], Math.min(low + 0.04, ankles[s][1]), ankles[s][2] + this.shape.toe * u - 0.03], 0.055)
      }
    for (const [p, r] of [[belly, m.depth.waist * 0.42 + air], [navel, m.depth.waist * 0.42 + air], [breast, m.depth.chest * 0.4 + air]] as [Vec3, number][]) ball(p, r)
    if (against) {
      // what lies against somebody needs their front as it is
      const share = 1 - 0.5 * clamp((m.bmi - 28) / 10, 0, 1)
      ;[[belly, m.depth.waist * 0.42], [navel, m.depth.waist * 0.42], [mean(navel, breast), m.depth.chest * 0.4], [breast, m.depth.chest * 0.4]].forEach(([p, r], k) => ball(p as Vec3, (r as number) + FRONT[k] * share + air))
    }
    return most
  }
}

/** How much longer than recorded a crouch takes, our choice: from one person to the next, and at 75, on the way down and on the way up. That the old
 *  take longer, most of all down, is measured (Fukagawa et al. 2012, 22 people of 21 to 75), by how much is not in what we could read. */
const TAKES = { each: 0.08, old: { down: 0.35, up: 0.18 } }
/** One of the two recordings of a crouch begins with the hips already low, `bent` of the leg under their height at the end, and there somebody upright gets
 *  `bows` seconds more to come to it. The other begins upright, bows first and then went down in two thirds of the time of the first: it takes `slower` times as long. */
const DROP = { bent: 0.16, bows: 0.5, slower: 1.35 }
export interface Act { /** years */ age: number; /** drawn once for each person, seconds */ odd?: number; /** the same: how slow this person is, -1.6 to 1.6 */ calm?: number; /** the same: which hand goes first, and how long before the other */ lead?: number; piece: Piece; /** the recording that is of */ by?: Recorded; at: Place; leg: number; shape: FootShape; hands: Body; rest: Body; rig: Rig; thing?: Thing; /** the foot that may step out first */ free?: Side; /** the one hand that takes something light */ hand?: Side; /** the box goes on up to that shoulder */ up?: Side; /** set down instead of taken up */ down?: boolean; /** they have it before the belly, and it goes up to the shoulder from there */ raised?: boolean; /** whoever walks with it takes the hands to where they set it down */ carried?: boolean; /** how deep a crouch, 1 for all of it */ depth?: number; /** how high over the hips the box is carried */ stays?: number; /** the hands go below it */ under?: boolean; /** the best place along it that they get to */ place?: number; worn?: Worn }

/** Somebody who stays down, or upright with a box, our choice: seconds until they sway, degrees the back goes up with a breath, metres they sway aside and back: not ahead, where the ankles have no way left */
const DOWN = { after: 0.7, breath: 1.3, aside: 0.004, back: 0.005 }
/** The weight goes from one leg to the other as in 50 people who waited: `stays`, seconds it lies on one, the middle of the restless and of the calm third
 *  of them; `takes`, seconds on its way over, and how much more past 65; how much less often those move (Prado et al. 2011). How far the hips go for
 *  it, of the way to the ankle, and the degrees they lean are our choice: nobody was recorded waiting like this. */
const SWAPS = { stays: [1.8, 3.7], takes: 0.75, slower: 0.2, old: 4, far: 0.24, lean: 1.5 } as const
/** how long after the one hand the other follows to its thigh and back, seconds: our choice, the two who were recorded kept both at their sides */
const LAG = [0.09, 0.24] as const

/** How far the hands are from the shoulders below a heavy box on the floor, of the arm: with elbows out that keep off its upper edges, or longer for whoever would have to
 *  lean so much further than the recorded trunks, radians. */
const DOWN_THERE = [0.92, 0.98], FOLDS = 0.6
/** the furthest anybody bends for a box, of the recorded depth, and radians more than the recorded trunk */
const DEEPEST = 1.2, FURTHEST = 1
/** a box stays that far under the joint of the head of somebody who comes up with it, metres: chin, and air */
const CHIN = 0.12
/** so little of the way to both feet the hips do by themselves for a box on the shoulder, metres: what is more, the trunk leans for. Our choice. */
const SWAY = 0.005
/** A heavy box hangs on long arms while the trunk comes up, and elbows bend for the rest of its way once that leans less than this, radians: how far the hands are from the
 *  shoulders until then, of the arm. Our choice between the recorded people, docs/carrying.md. */
const UPRIGHT = 25 * deg, LONG = 0.955
/** and where those elbows go: out to the side, round the box */
const OUT: Vec3 = [1, 0, 0]
/** how far a hand is from its shoulder at least while its arm goes round a box on the way up, of the arm: elbows that bend by 38 degrees, and the air between its skin and the box, metres */
const SHORTEST = 0.945, PASSES = 0.008
/** what a place of the hands may lack of that on the way up, as it is worked out, metres: on the skin of five people so much was at most 6 mm in the box */
const CUTS = 0.03
/** the fastest a box goes up, light and heavy, metres a second: our choice, the light one near what the hands of those who were recorded did */
const RISES = [1.4, 0.69] as const
/** What it takes to come to rest, seconds, for a box that is set down from where it was carried */
const TAKEN = 0.7
/** and how much lower a box is than where it is carried once it is on its way, metres */
const NEAR = 0.05
/** how long before the body has come to rest with it somebody may set off, seconds */
const EARLY = 0.42
/** and how long before that somebody begins who sets it down, seconds */
const SOON = 0.2
/** What somebody lays down leaves the way of the hand for its place in the last of the way, so far over it, metres, sooner by a share of what it is higher than `tall`, and by the time the hand opens, in shares of the way up. */
const LANDS = { over: 0.012, stands: 0.8, tall: 0.15, opens: -0.07, late: 0.08 }
/** how high the middle of something turned like this is over its lowest corner */
const tall = (size: Vec3, turn: Quat) => size.reduce((sum, v, k) => sum + Math.abs(rotate(turn, [k ? 0 : 1, k === 1 ? 1 : 0, k === 2 ? 1 : 0])[1]) * v, 0) / 2
/** a hand that takes something from above comes straight down from so high over it, metres, already that far closed */
const ABOVE = 0.13, AJAR = 0.8, DOWNWARD: Vec3 = [0, -1, 0]
/** and how far up the hand has it before the arm hangs again, metres: with a back that stays down it was drawn along the floor */
const UPWARD = 0.3
/** the fastest their shoulders come down for that, and up again, metres a second: those who were recorded with a leg behind came to 1.3 */
const FALLS = 1.5
/** and something light, in one hand */
const LAYS = 1.1
/** How long somebody who stoops is on the way down to something light at least, and up again, seconds, and how much more of it at 75: one of the two who were recorded with their backs
 *  most bent went for a box in 0.83 s, down and up. People past 60 took 3.07 s to squat, reach and come back, young ones 2.49 (Kuo et al. 2011), and some 460 old people 2.62 s to
 *  pick something up from the floor. How that is shared between down and up is our choice. `NEARLY` is how far under their height the shoulders are when it begins, metres. */
const BOWS = { down: 1.2, up: 1.05, old: { down: 0.3, up: 0.2 } } as const, NEARLY = 0.03
/** and how many times as long as up it takes down, our choice: nobody was recorded who set one down */
const EASY = 1.25

/** A recorded piece done with our own feet and hands. */
export class Acting extends Playing {
  override readonly thing?: Thing
  /** for somebody who stays down until told to rise */
  override hold = false
  /** how much of breath and sway is there, how long somebody has been down, and how high the chest is */
  private readonly alive = { much: 0, time: 0, chest: 0, breath: 0 }
  /** which leg has more of the weight, 1 the left one, and how much of it; when it goes over next, and how many times it did */
  private readonly weighs = { side: 1, on: 0, from: 0, next: 0, since: 0, count: 0 }
  private readonly age: number
  /** tells one person from another, -1 to 1 */
  private readonly own: number
  private readonly worn?: Worn
  private readonly calm: number
  /** seconds each hand leaves early for its thigh, and late */
  private readonly lags: Record<Side, number> = { l: 0, r: 0 }
  private readonly room: Room
  private deep: number = 1
  private extra: number = 0
  /** how far the hips stay back for both weights to be over the feet, metres */
  private back: number = 0
  /** how far the trunk of somebody who stoops leans to the hand that takes it, radians */
  private aside: number = REACHES[0]
  private readonly before: number
  /** from when the hips of a crouch go down, seconds, and how much longer than recorded that takes */
  private readonly falls = { from: 0, slower: 1 }
  private readonly steps: boolean
  private readonly kind: Piece['kind']
  private slow: number = 1
  /** the same for the way from the belly to a shoulder and back */
  private heaves = 1
  /** the one hand that takes it, and how */
  private readonly hand: Side
  private readonly takesBy?: Grasp
  override get grasp() {
    return this.takesBy
  }
  private readonly free?: Side
  /** the way of the box in the frame of the piece: height and depth of its middle every so often */
  private way?: { from: number; to: number; x: number; y: number[]; z: number[]; grip: number; /** the hands go below it */ under: boolean; /** and where along it, as it leaves the floor and as it is carried */ place: number; stays: number; /** how far the elbows have bent on the way */ bent: number[] }
  private high = 0
  /** seconds a heavy box has been tipped on the floor for the hands to go below it */
  private tips = 0
  /** where on the floor the hand has put it */
  private lain?: [number, number]
  /** where in the hand it was as that closed, off from where it is carried, and turned: a few millimetres and degrees */
  private miss?: { off: Vec3; turn: Quat }
  /** how many times slower than it was recorded somebody comes down with something light in one hand to lay it down, and up again */
  private readonly pace = { falls: 0, rises: 0 }
  /** when the shoulders of somebody who stoops leave their height and when they are back, in seconds of the recording, and how many times slower than recorded they go down and up */
  private bows?: { from: number; to: number; down: number; up: number }
  /** when the hands begin to go for the box, and when they are beside it */
  private come: { begin: number; side: number } = { begin: 0, side: 0 }
  private spot?: Vec3
  /** the shoulder it goes to, and where its middle is when it lies there, in the frame of the piece, when it sets off for there, and how far ahead it is on the way, 60 a second */
  private top?: { at: Vec3; way: Way; from: number; z: number[]; lies: Lying }

  /** when the box is nearly as high as it is carried, in seconds of the recording */
  private near = Infinity
  /** a box that goes to the shoulder from the belly of somebody who had it there: how far off its way it still is */
  private comes?: { off: Vec3; goes: Vec3; since: number }
  /** whether it begins with the box before the belly */
  private raised = false
  /** a box that is set down: the lift backwards, from the moment it was held to the hands that come for it; and how far off its way it still is */
  private down?: { off: Vec3; /** and how fast it was going, m/s */ goes: Vec3; since: number; /** since both hands came out from under it */ free: number }

  /** how many times as long as recorded the way down and the way up take */
  private readonly takes: { down: number; up: number } = { down: 1, up: 1 }

  private readonly bones: { thigh: number; shin: number }
  /** the recording it is of */
  readonly by?: Recorded

  constructor(a: Act) {
    super(a.piece, a.at, a.leg, a.shape, a.hands, a.rest, a.piece.kind === 'pick' ? { from: a.piece.seconds - 0.7, long: 1 } : { from: a.piece.seconds - 0.4, long: 0.9 })
    this.kind = a.piece.kind
    this.by = a.by
    this.bones = bones(a.rig)
    // no two people sway in step
    this.alive.time = this.alive.breath = a.odd ?? 0
    this.age = a.age
    this.own = clamp((a.odd ?? 0) / 30, -1, 1)
    this.worn = a.worn
    this.calm = clamp((a.calm ?? 0) / 3.2 + 0.5, 0, 1)
    const lead = a.lead ?? 0, apart = mix(LAG[0], LAG[1], Math.min(1, Math.abs(lead) / 1.6)) / 2
    this.lags = lead < 0 ? { l: -apart, r: apart } : { l: apart, r: -apart }
    this.weighs.side = (a.odd ?? 0) < 0 ? -1 : 1
    const old = clamp((a.age - 50) / 25, 0, 1), own = 1 + TAKES.each * (a.calm ?? 0)
    if (a.piece.kind === 'crouch' || a.hand) this.takes = { down: own * (1 + TAKES.old.down * old), up: own * (1 + TAKES.old.up * old) }
    this.thing = a.thing
    this.raised = !!a.raised
    this.free = a.free
    this.hand = a.hand ?? 'r'
    if (a.hand && a.thing) this.takesBy = graspOf(a.rig, a.hand, a.thing, a.rest)
    this.room = new Room(a.rig, a.shape)
    const { piece } = this
    this.steps = !!a.free && piece.stands[a.free].length > 1
    const bent = clamp((piece.at('height', piece.seconds) - piece.at('height', 0)) / DROP.bent, 0, 1)
    this.before = this.steps ? -SET.begin : this.kind === 'crouch' ? 0.05 + DROP.bows * bent : 0.05
    if (this.kind === 'crouch') {
      while (this.falls.from < piece.low && piece.at('height', 0) - piece.at('height', this.falls.from) < 0.03) this.falls.from += 0.01
      this.falls.slower = mix(DROP.slower, 1, bent)
    }
    this.t = -this.before
    // nobody recorded was old: that people crouch less deep from 50 on is our choice
    // calf and thigh meet before the hips are as low as those of the slim people who were recorded
    if (this.kind === 'crouch') this.deep = (0.8 - 0.3 * clamp((a.rig.measures.bmi - 24) / 12, 0, 1) - 0.25 * clamp((a.age - 50) / 25, 0, 1)) * (a.depth ?? 1)
    // the people who were recorded kept their heels down with ankles that bend further than ours: here the hips go back until the shin
    // leans no more than the ankle gives, the trunk goes ahead for the weight to stay over the feet, and no knee bends so far that the thighs fall inwards
    if (this.kind === 'crouch') {
      const most = KNEE - 16 * deg * clamp((a.age - 50) / 25, 0, 1), feet = this.ankles(), yaw = { l: piece.stands.l.at(-1)!.yaw, r: piece.stands.r.at(-1)!.yaw }, middle = (feet.l[2] + feet.r[2]) / 2
      for (let turn = 0; turn < 4; turn++) {
        while (this.deep > 0.3 && this.bend().knee > most) this.deep -= 0.01
        while (this.back < 0.3 * this.leg && this.bend().shin > SHIN) this.back += 0.004
        while (this.extra < 0.7 && this.room.weight(this.bodyAt(piece.low, this.deep, this.extra), feet, yaw, [0, feet.l[1] + 0.4 * this.leg, middle + 0.35 * this.leg], 0) < middle + AHEAD) this.extra += 0.01
      }
    }
    // the arm goes for a light thing no sooner than this, and is back by then: the hand flew the last 9 cm to its side in one tick
    if (this.kind === 'lift' && this.grasp) this.come = { begin: Math.max(-0.3, this.piece.low - 1.2), side: 0 }
  }
  /** What takes a while to work out: everything about what is taken. Nothing can be done with this before it is through. */
  *ready(a: Act): Work<this> {
    const { piece } = this
    if (this.kind === 'lift' && a.thing && this.grasp) {
      const { room } = this, own = 1 + TAKES.each * (a.calm ?? 0), old = clamp((a.age - 50) / 25, 0, 1), { deep, extra, back, aside, spot } = yield* this.stoop(a.thing)
      Object.assign(this, { deep, extra, back, aside })
      this.spot = spot
      // somebody heavy came down at 2.9 metres a second to lay it down, because those who were recorded rose that fast from less far down
      const high = (t: number) => this.room.joints(this.bodyAt(t, deep, extra), this.ankles(), { l: 0, r: 0 }).shoulder[this.hand][1], { low } = this.piece
      const fastest = function* (from: number, to: number): Work<number> {
        let most = 0
        for (let t = from, was = high(from); t < to; t += 0.05) { const now = high(t + 0.05); most = Math.max(most, Math.abs(now - was) / 0.05); was = now; yield room.spent() }
        return most
      }
      Object.assign(this.pace, { falls: (yield* fastest(low, low + 1.2)) / FALLS, rises: (yield* fastest(0, low - 0.05)) / FALLS })
      const [stood, stands] = [high(0) - NEARLY, high(this.piece.seconds) - NEARLY]
      let from = 0, to = this.piece.seconds
      for (; from < low - 0.1 && high(from) > stood; from += 0.02) yield room.spent()
      for (; to > low + 0.1 && high(to) > stands; to -= 0.02) yield room.spent()
      const { down, up, old: more } = BOWS, [first, then] = (a.down ? [to - low, low - from] : [low - from, to - low]).map((v) => v / (a.down ? LAYS : 1))
      this.bows = { from, to, down: (own * down * (1 + more.down * old)) / first, up: (own * up * (1 + more.up * old)) / then }
    }
    if (this.kind === 'lift' && a.thing && !this.grasp) {
      this.slow = this.heaves = 1 + 0.6 * smooth((a.thing.mass / a.rig.measures.weight - 0.04) / 0.2)
      let plan: { deep: number; extra: number; back: number; way: NonNullable<Acting['way']> } | undefined
      // what is in the hands is set down with them where they took it, or further back where feet that stand otherwise by now do not let them get so far
      const places = this.places(a.thing, a.under!).filter((v) => v <= (a.place ?? 0) + 1e-9)
      for (const place of places) if ((plan = yield* this.plan(a.thing, a.under!, a.stays ?? -Infinity, place, a.down || place === places.at(-1), a.down && place === places.at(-1)))) break
      if (!plan) throw new TooWide()
      this.deep = plan.deep
      this.extra = plan.extra
      this.back = plan.back
      this.way = plan.way
      const { place } = plan.way
      this.way.stays = a.carried || a.up ? place : a.down && a.thing.place ? a.thing.place[1] : place < SHIFTS.far ? SHIFTS.to : place
      // no faster than its weight allows
      const { from, to, y } = plan.way, step = (to - from) / (y.length - 1), fastest = Math.max(...y.map((v, i) => (i ? (v - y[i - 1]) / step : 0)))
      this.slow = Math.max(this.slow, fastest / mix(RISES[0], RISES[1], smooth((a.thing.mass / a.rig.measures.weight - 0.04) / 0.15)))
      this.near = from + step * y.findIndex((v) => v > y.at(-1)! - NEAR)
    }
    if (this.kind === 'pick' && a.thing && this.grasp) {
      const S = this.hand.toUpperCase(), tip = 0.075
      // it lies where the recorded hand went down to, a little ahead of the wrist
      this.spot = [this.leg * piece.at('wristX' + S, piece.low), a.thing.size[1] / 2, this.leg * piece.at('wristZ' + S, piece.low) + tip]
      // the standing knee gives until the arm has the last of the way
      const off = this.pinched(0), wrist = this.spot.map((v, k) => v - off[k]) as Vec3, g = this.hand
      const lacks = (extra: number) => { const s = this.room.joints(this.bodyAt(piece.low, 1, extra), this.ankles(), { l: 0, r: 0 }).shoulder[g]; return Math.hypot(...s.map((v, k) => v - wrist[k])) - 0.94 * this.room.reach }
      let extra = 0
      while (extra < 0.5 && lacks(extra) > 0) extra += 0.01
      this.extra = extra
    }
    if (this.kind === 'lift' && a.thing && !this.grasp) {
      // the hands are beside the box before they are as low as its top
      const high = (t: number) => (Math.min(piece.at('wristYL', t), piece.at('wristYR', t)) - Math.min(piece.at('wristYL', piece.low), piece.at('wristYR', piece.low))) * this.leg
      let side = piece.low - 0.12
      while (side > 0 && high(side) < a.thing.size[1] - this.way!.grip + 0.14) side -= 0.01
      this.come = { begin: Math.max(-0.4, side - 0.75), side: Math.max(side, 0.1) }
    }
    if (a.up && this.way && a.thing) yield* this.shoulders(a.up, a.thing)
    if (!a.down && a.thing) this.carry()
    return this
  }
  /** where along the box the hands have to be */
  get place() {
    return this.way?.place ?? 0
  }
  /** It begins to go down, from where it is now. */
  begins() {
    const thing = this.thing!, from = [...thing.at], { yaw } = thing
    if (this.grasp) {
      this.t = this.rest!.from + this.rest!.long
      this.down = { off: [0, 0, 0], goes: [0, 0, 0], since: 0, free: 0 }
      return
    }
    if (this.raised) {
      this.t = this.top!.from
      this.tips = this.way!.under ? ROCKS.all + 0.3 : 0
      this.carry()
      this.comes = { off: from.map((v, k) => v - thing.at[k]) as Vec3, goes: [0, 0, 0], since: 0 }
      this.carry()
      return
    }
    // from just before it leaves the belly, unless the hands have to go somewhere else first
    this.t = this.held
    if (this.top) this.t = this.top.from + THERE
    else if (this.moved === Infinity) this.t = Math.min(this.t, this.near + SOON)
    if (this.way!.under) this.tips = ROCKS.all
    this.carry()
    this.down = { off: from.map((v, k) => v - thing.at[k]) as Vec3, goes: [0, 0, 0], since: 0, free: 0 }
    this.carry()
    thing.yaw = yaw
  }
  /** Where a box lies on that shoulder, how far the trunk leans to the other side for both weights to be over the feet, and the way there. */
  private *shoulders(side: Side, box: Thing): Work<void> {
    const { room, way } = this, q = way!, [w, h, d] = box.size, g = side === 'r' ? 1 : -1, feet = this.ankles(), straight = { l: 0, r: 0 }, stood = this.stood(), own = room.weightOf, neck = bone('neck_01')
    const middle = (b: Body, at: Vec3) => room.middle(b, feet, straight, at, 0, [side])[0], none = room.middle(stood, feet, straight, [0, 0, 0], 0, [])[0]
    // lengthways beside the head, its middle over the shoulder or a little behind so that the hand reaches its front
    const lying = (lean: number) => {
      const b = { ...stood, side: stood.side + g * lean }, { all, shoulder } = room.joints(b, feet, straight), S = shoulder[side], [near, low] = seat(all[neck], all[bone('head')], S, room.rig.measures, h, side)
      const at: Vec3 = [near - g * (d / 2), low + h / 2, S[2] + Math.max(HOIST.front - w / 2, HOIST.rear - w / 2 > 0 ? 0 : HOIST.rear - w / 2)]
      return { b, at, S, off: g * ((middle(b, at) * own + at[0] * box.mass) / (own + box.mass) - none) }
    }
    const steps = 16, lean = (LEANS * (yield* first(steps, (i) => lying((LEANS * i) / steps).off >= -SWAY, room.spent))) / steps, { b, at, S, off } = lying(lean), wide = room.rig.measures.joints.hip[0]
    yield room.spent()
    // the hips give way for the rest, but not for what would pull somebody over whose feet are under the hips, as they are in a walk
    if (off < -wide) {
      const [x, own8] = [g * (at[0] - none), g * (middle(b, at) - none)]
      throw new TooHeavy(`a box of ${Math.round(box.mass)} kg is too heavy for one shoulder: up to ${Math.floor((own * (own8 + wide)) / (-wide - x))} kg`)
    }
    // and what it lies on goes with them, and down as far as legs reach that stand further apart by now and have a longer way to the foot they lean away from
    const { hip } = room.joints(b, feet, straight), long = 0.9995 * (this.bones.thigh + this.bones.shin)
    at[0] -= g * off
    at[1] -= Math.max(0, ...SIDES.map((s) => hip[s][1] - feet[s][1] - Math.sqrt(Math.max(0, long ** 2 - (hip[s][0] - g * off - feet[s][0]) ** 2 - (hip[s][2] - feet[s][2]) ** 2))))
    this.top = { at, way: { to: at, chest: S[1] - HOIST.chest + h / 2, gives: works(box.mass, own) * DEEP * this.leg, size: box.size }, from: q.to - 0.35, z: [], lies: { side, lean, leant: g * (middle(b, at) - middle(stood, at)), grip: q.grip, under: q.under, shoulder: g * (q.x - S[0]) + off, off: g * (q.x - at[0]) } }
    this.top.z = yield* this.overGround(this.top.way, box)
  }
  /** The way of the box over the ground: it stays at the body, which leaves it room, and goes back over the shoulder once it is higher than that and beside the head. */
  private *overGround(way: Way, box: Thing): Work<number[]> {
    const q = this.way!, { to } = way, { side, lean: leans } = this.top!.lies, high = q.y.at(-1)!, first = q.z.at(-1)!, part = box.mass / (box.mass + this.room.weightOf), feet = this.ankles(), stood = this.stood(), n = Math.round((HOIST.land[0] + HOIST.land[1]) * 60)
    // the body stands a little further back with a box before it
    const lean = part * clamp(first - this.room.weight(stood, feet, { l: 0, r: 0 }, [q.x, high, first], 0), 0, 0.45), need: number[] = []
    for (let i = 0; i <= n; i++) {
      const t = i / 60, b = { ...stood, z: stood.z - lean * (1 - during(t, HOIST.back)) }
      hoisted(b, t, 0, side, leans, this.leg, works(box.mass, this.room.weightOf))
      const [x, y] = passes(t, q.x, high, way, side)
      need.push(Math.max(to[2], this.room.touch(b, x, y, turned(t, side), box.size)))
      if (i % 12 === 11) yield this.room.spent()
    }
    // no corner in its way: never nearer than it has to be
    const wide = need.map((_, i) => Math.max(...need.slice(Math.max(0, i - 7), i + 8)))
    let z = wide
    for (let k = 0; k < 3; k++) z = z.map((_, i) => { let sum = 0; for (let j = -4; j <= 4; j++) sum += z[clamp(i + j, 0, n)]; return sum / 9 })
    // it lies against the belly at first, and knees that give push that ahead
    return z.map((v, i) => mix(mix(first, v, gentle(i / 12)), to[2], during(i / 60, HOIST.goes)))
  }
  /** how far the more bent knee is bent at the lowest, and the shin leans, radians */
  private bend(deep = this.deep, extra = this.extra, back = this.back): { knee: number; shin: number } {
    const { l, r } = this.piece.stands, feet = this.ankles(), { hip, knee } = this.room.joints(this.bodyAt(this.piece.low, deep, extra, back), feet, { l: l.at(-1)!.yaw, r: r.at(-1)!.yaw })
    const each = SIDES.map((s) => {
      const a = knee[s].map((v, k) => v - hip[s][k]), b = feet[s].map((v, k) => v - knee[s][k]), long = Math.hypot(...b)
      return { knee: Math.acos(clamp(a.reduce((sum, v, k) => sum + v * b[k], 0) / Math.hypot(...a) / long, -1, 1)), shin: Math.atan2(-b[2], -b[1]) }
    })
    return { knee: Math.max(...each.map((v) => v.knee)), shin: Math.max(...each.map((v) => v.shin)) }
  }
  /** a box that comes to be set down goes on for a moment as it was going */
  going(v: Vec3) {
    const to = this.down ?? this.comes
    if (to) to.goes = v
  }
  /** seconds since the box set off for the shoulder */
  get on() {
    return this.top ? this.t - this.top.from : -1
  }
  /** the body at rest, in the frame of the piece */
  private stood(): Body {
    const c = Math.cos(this.at.heading), s = Math.sin(this.at.heading), e = this.rest!.body, x = e.x - this.at.x, z = e.z - this.at.z
    return { ...e, x: x * c - z * s, z: x * s + z * c, y: e.y - this.at.y, turn: e.turn - this.at.heading }
  }
  get done() {
    return this.over
  }
  override get landed() {
    return this.quiet
  }
  override get over() {
    return this.down ? this.t <= Math.min(0, this.come.begin) : super.over
  }
  override get holding() {
    return !!this.way && !(this.down && this.over)
  }
  /** when both hands are where they stay, seconds */
  private get held() {
    const { to, under, place, stays } = this.way!
    return to + (under && place !== stays ? SHIFTS.all : 0)
  }
  /** With a box in both hands before the belly, come to rest. */
  override get laden() {
    if (this.grasp) return !this.down && this.quiet
    return !!this.way && !this.down && this.t >= (this.top ? this.top.from + THERE : this.way.to - EARLY)
  }
  /** the box lies on a shoulder, and how */
  override get lies() {
    return this.top?.lies
  }
  override get moved() {
    const { under, place, stays, to } = this.way!
    return under && place !== stays ? this.t - to : Infinity
  }
  /** how far the hips stay back for both weights to be over the feet, as People does it for `look().load` */
  borne(com: Vec3): [number, number] {
    if (this.grasp) {
      // whoever lays it down starts with where it hangs, or the body went over to that side in one tick and back again
      this.off = clamp(beside(this.thing!.at, com, this.at.heading), -0.6, 0.6)
      return this.gives()
    }
    const { at, mass } = this.thing!, part = mass / (mass + this.room.weightOf)
    if (this.top) return aside(this.top.lies, part, at, com, this.at.heading, leaning(this.on))
    const by = [part * (at[0] - com[0]), part * (at[2] - com[2])], far = Math.hypot(...by), left = far > 0 ? Math.max(0, far - this.gone) / far : 0
    return [by[0] * left, by[1] * left]
  }
  override get boxed() {
    return this.holding
  }
  override get sinks() {
    return !!this.down
  }
  override get sees() {
    return (this.down ? this.t > this.piece.low && this.on <= 0 : this.t < this.piece.low) ? this.thing : undefined
  }
  /** how far aside of the own weight the one hand has it, metres */
  private off = 0
  override get single() {
    return this.grasp && !this.down ? { grasp: this.grasp, off: this.off, held: this.settled } : undefined
  }
  /** how much of the thing the one hand has: from when it closes to when it hangs */
  private get bearing() {
    return smooth((this.t - this.piece.low) / 0.6)
  }
  /** how far the hips go to the other side for it */
  private gives(): [number, number] {
    const { mass } = this.thing!, own = this.room.weightOf
    return besides(this.hand, mass / (mass + own), inOne(mass, own), this.off, this.at.heading, this.bearing)
  }
  override get quiet() {
    return this.down ? this.over : !this.way && super.quiet && !this.hold
  }

  /** How far the body leans over the foot that stays while the other one is set: a mass on a stick that is held up from under that foot, and from between the feet before and after. */
  private shifted(): [number, number] {
    const { stands } = this.piece, rate = Math.sqrt(9.81 / (1.05 * this.leg)), reached = (t: number) => (t < 0 ? Math.exp(rate * t) / 2 : 1 - Math.exp(-rate * t) / 2)
    const x = this.leg * this.piece.at('x', 0), z = (stands.l.at(-1)!.z + stands.r.at(-1)!.z) / 2, by: [number, number] = [0, 0]
    for (const s of SIDES) {
      const [from, to] = stands[s]
      if (!to || to.from > 0) continue
      const on = stands[other(s)].find((q) => from.to >= q.from && from.to <= q.to), much = on ? OVER_FOOT * (reached(this.t - from.to) - reached(this.t - to.from)) : 0
      if (on) (by[0] += (on.x - x) * much), (by[1] += (on.z - z) * much)
    }
    return by
  }

  /** The lift backwards: down with the box, which is tipped off one hand and then off the other when it is heavy, and up again with free hands. */
  private sets(dt: number) {
    const { down, piece, way } = this, { from, under } = way!, last = Math.min(0, this.come.begin)
    down!.since += dt
    // as slow with a heavy box as on the way up, once it goes down: nobody waits with it at the belly, and back up with free hands at the pace of the one who was recorded
    let rate = smooth(down!.since / 0.5) / mix(1, EASY * this.slow, smooth((this.t - piece.low) / 0.25) * (1 - smooth((this.t - this.near + 0.04) / 0.12))) / mix(1, this.heaves, this.on > 0 ? gentle(this.on / 0.3) : 0)
    if (this.on > 0) rate = mix(rate, mix(LEAVES.reach, LEAVES.rate, smooth((LEAVES.from - this.on) / 0.12)), smooth((this.on - LEAVES.to) / 0.15))
    if (under && this.tips > 0) {
      if (this.t - from < 0.03) this.tips -= dt
      rate *= clamp((this.t - from) / 0.05, 0, 1)
    } else if (under) rate *= smooth((down!.free += dt) / 0.3)
    this.t = Math.max(last, this.t - dt * rate)
    this.carry()
  }

  /** How many times slower than recorded somebody goes who takes something light, or lays it down, with both feet on the floor: only while the trunk is on its way. */
  private bowing(down: number, up: number): number {
    const { low } = this.piece, { t } = this, b = this.bows!
    const early = this.down ? up : down, late = this.down ? down : up, [first, then] = this.down ? [b.up, b.down] : [b.down, b.up]
    return mix(mix(early, Math.max(early, first), smooth((t - b.from + 0.05) / 0.1)), mix(Math.max(late, then), late, smooth((t - b.to) / 0.2)), smooth((t - low + 0.1) / 0.2))
  }

  /** Something light goes down in the one hand, by the way it came up. */
  private lays(dt: number) {
    const d = this.down!, { low } = this.piece
    d.since += dt
    const falls = Math.max(LAYS * this.takes.down, this.pace.falls), rises = Math.max(this.takes.up, this.pace.rises)
    this.t = Math.max(Math.min(0, this.come.begin), this.t - (dt * smooth(d.since / 0.4)) / (this.bows ? this.bowing(falls, rises) : mix(rises, falls, smooth((this.t - low) / 0.3))))
    this.carry()
  }

  override advance(dt: number, ask?: Ask) {
    if (this.comes) this.comes.since += dt
    if (this.down) return this.grasp ? this.lays(dt) : this.sets(dt)
    if (this.kind === 'crouch' || this.way) {
      // down there, or upright with a box that has come to where it stays
      const { alive } = this, still = this.way ? this.t > (this.top ? this.top.from + HOIST.leave[0] : this.way.to) : this.hold && this.piece.low - this.t < 0.12
      alive.much = clamp(alive.much + dt * (still ? 1 / DOWN.after : -1 / 0.6), 0, 1)
      alive.time += dt
      // 12 to 16 a minute, as somebody who waits
      alive.breath += (dt * mix(16, 12, this.calm)) / 60
      alive.chest = breathing(ask?.breath ?? { phase: alive.breath, depth: 1 })
      if (this.kind === 'crouch') this.leans(dt, still)
    }
    const low = this.piece.low, u = smooth((this.t - low + 0.15) / 0.21)
    let rate = mix(1, 1 / this.slow, u * (1 - smooth((this.t - this.near) / 0.25)))
    rate /= this.bows ? this.bowing(this.takes.down, this.takes.up) : mix(this.takes.down * mix(1, this.falls.slower, smooth((this.t - this.falls.from) / 0.1)), this.takes.up, smooth((this.t - low) / 0.2))
    // up to the shoulder a heavy box is slow too
    if (this.on > 0) rate = mix(rate, 1 / this.heaves, gentle(this.on / 0.3) * (1 - smooth((this.on - HOIST.leave[0] + 0.1) / 0.4)))
    // down there the clock stops softly, where the body hardly moves anyway
    if (this.hold) rate *= clamp((low - this.t) / 0.12, 0, 1)
    if (this.way?.under && this.t > low) {
      // down there while the hands go below it, one after the other
      if (this.tips < ROCKS.all) (this.tips += dt), (rate *= clamp((this.way.from - this.t) / 0.05, 0, 1))
      else rate *= smooth((this.tips += dt) / 0.3 - ROCKS.all / 0.3)
    }
    this.t += dt * rate
    if (this.thing) this.carry()
  }

  /** the body of the recording at `t`, as deep as this person has to go, in the frame of the piece */
  /** how far the hips are back already for a weight, metres */
  private get gone() {
    return this.back * this.sunk(this.t) * (1 - gentle((this.t - this.rest!.from) / this.rest!.long))
  }
  /** how far down a body is that goes for a thing, 0 to 1 */
  private sunk(t: number): number {
    const p = this.piece, first = Math.max(0, t), more = (at: number) => p.at('height', at) - p.at('height', 0)
    return this.kind === 'pick' ? gentle((first - p.low + 0.75) / 0.65) * (1 - gentle((first - p.low - 0.04) / 0.65)) : clamp(more(first) / Math.min(-0.05, more(p.low)), 0, 1)
  }
  /** `deep` is how deep of what was recorded; for something light, how high the hips are at the lowest, in legs */
  private bodyAt(t: number, deep: number, extra: number, back = this.back, aside = this.aside): Body {
    const p = this.piece, L = this.leg, first = Math.max(0, t), v = (n: string) => p.at(n, first), more = (n: string, at: number) => p.at(n, at) - p.at(n, 0)
    const down = this.sunk(t)
    // the hips go no lower than knees that hold a load let them, the trunk no further than those who bent it most
    const lowest = p.at('height', p.low), asked = lowest + more('height', p.low) * (deep - 1) - (this.kind === 'crouch' ? 0 : 0.6 * extra), sink = (this.kind === 'lift' ? Math.max(asked, Math.min(lowest, LOWEST)) : asked) - lowest, stoops = this.kind === 'lift' && !!this.grasp
    const start = p.at('tilt', 0) + p.at('flex', 0), lean = more('tilt', p.low) + more('flex', p.low), add = clamp(MOST - start - lean, 0, (this.kind === 'crouch' || stoops ? 0 : lean * (deep - 1)) + extra), less = (n: string) => p.at(n, 0) + more(n, first) * (stoops ? 1 : deep)
    // the back bends first, the hips turn for the rest
    const flex = Math.min(add, Math.max(0, BACK - p.at('flex', p.low)))
    const own = { y: this.shape.ankle + v('height') * L + (stoops ? deep - lowest : sink) * L * down, tilt: v('tilt') + (add - flex) * down, flex: v('flex') + flex * down }, z = less('z') * L - back * down
    return { x: less('x') * L, z, ...(this.kind === 'lift' ? this.folds(first, own.y, z, own.tilt, own.flex) : own), list: v('list'), turn: v('turn'), side: v('side') - (stoops ? (this.hand === 'r' ? 1 : -1) * aside * down : 0), twist: v('twist') }
  }
  /** Hips that would have to bend further than they can leave the rest to the back, and what the back does not have either lifts them: a foot would leave its place. */
  private folds(t: number, y: number, z: number, tilt: number, flex: number): { y: number; tilt: number; flex: number } {
    const { thigh, shin } = this.bones, p = this.piece, feet = SIDES.map((s) => { const f = p.stands[s].at(-1)!; return planted(this.shape, f.x, 0, f.z, f.yaw, this.grasp ? 0 : p.at(`pitch${s.toUpperCase()}`, t)).ankle })
    // how far the thigh points ahead of straight down
    const ahead = (up: number) => Math.max(...feet.map((a) => { const dz = a[2] - z, dy = up - a[1], far = clamp(Math.hypot(dz, dy), Math.abs(thigh - shin) + 1e-3, 0.999 * (thigh + shin)); return Math.atan2(dz, dy) + Math.acos(clamp((thigh ** 2 + far ** 2 - shin ** 2) / (2 * thigh * far), -1, 1)) }))
    const soft = 4 * deg, over = tilt + ahead(y) - FOLD
    if (over < -soft) return { y, tilt, flex }
    const by = over > soft ? over : (over + soft) ** 2 / (4 * soft), back = Math.min(by, Math.max(0, BACK - flex)), left = by - back
    if (left <= 0) return { y, tilt: tilt - back, flex: flex + back }
    const most = ahead(y) - left
    let lo = y, hi = y + 0.3
    for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (ahead(mid) > most) lo = mid; else hi = mid }
    return { y: hi, tilt: tilt - back, flex: flex + back }
  }
  private ankles(): Record<Side, Vec3> {
    const s = (q: Side): Vec3 => { const f = this.piece.stands[q].at(-1)!; return [f.x, this.shape.ankle, f.z] }
    return { l: s('l'), r: s('r') }
  }

  /** On both feet to something light on the floor, for whoever does not trust one leg: hips down and trunk ahead until the right arm has the last of the way. */
  private *stoop(thing: Thing): Work<{ deep: number; extra: number; back: number; aside: number; spot: Vec3 }> {
    const { piece, room, leg: L } = this, g = this.hand, feet = this.ankles(), { l, r } = piece.stands, yaw = { l: l.at(-1)!.yaw, r: r.at(-1)!.yaw }, low = piece.low, middle = (feet.l[2] + feet.r[2]) / 2, half = thing.size[1] / 2, ahead = thing.size[this.grasp!.yaw ? 0 : 2] / 2
    const toes = Math.max(...SIDES.flatMap((s) => piece.stands[s].map((f) => f.z + this.shape.toe * Math.cos(f.yaw))))
    const one = this
    function* bent(out: number, most: number, leans = 1): Work<{ deep: number; extra: number; back: number; aside: number; spot: Vec3; lacks: number }> {
      // before the toes, between the feet and nearer to the hand that takes it
      const spot: Vec3 = [feet[g][0] + (g === 'l' ? 1 : -1) * out, half, toes + ahead + 0.05], off = one.pinched(0), wrist = spot.map((v, k) => v - off[k]) as Vec3
      const lacks = (deep: number, extra: number, back: number, aside = REACHES[0]) => { const s = room.joints(one.bodyAt(low, deep, extra, back, aside), feet, yaw).shoulder[g]; return Math.hypot(...s.map((v, k) => v - wrist[k])) - 0.95 * room.reach }
      let deep = LOWEST, extra = 0, back = 0
      // as low as those knees let the hips come with the trunk that far ahead
      const bends = (extra: number) => {
        if (one.bend(LOWEST, extra, back).knee <= most) return LOWEST
        let high = LOWEST, deep = 0.9
        for (let i = 0; i < 9; i++) { const mid = (high + deep) / 2; if (one.bend(mid, extra, back).knee > most) high = mid; else deep = mid }
        return deep
      }
      for (let turn = 0; turn < 4; turn++) {
        extra = 0.02 * (yield* first(80, (i) => lacks(bends(0.02 * i), 0.02 * i, back) <= 0, room.spent))
        deep = bends(extra)
        back = clamp(back + 1.15 * (room.weight(one.bodyAt(low, deep, extra, back), feet, yaw, wrist, 0) - middle - one.shape.ball * 0.6), 0, 0.3 * L)
      }
      const aside = REACHES[yield* first(leans, (i) => lacks(deep, extra, back, REACHES[i]) <= YIELDS, room.spent)]
      return { deep, extra, back, aside, spot, lacks: lacks(deep, extra, back, aside) }
    }
    // whoever is heavy or old bends the knees little more than halfway, the trunk goes down for the rest, and the heels stay on the floor: our choice.
    // Arms too short for that have it nearer to the foot, and then the knees bend a little further: with more the other shoulder came down on its knee, and that hand had no room on the thigh
    let best = yield* bent(ASIDES[0], STOOPS)
    for (const [out, more, leans] of [[ASIDES[1], 0, 1], [ASIDES[1], 4, 1], [ASIDES[1], 6, 2], [ASIDES[1], 7, 4]]) {
      if (best.lacks < YIELDS) break
      best = yield* bent(out, STOOPS + more * deg, leans)
    }
    const { deep, extra, back, aside, spot } = best
    return { deep, extra, back, aside, spot }
  }
  /** postures at a box that were already tried, for the next place of the hands */
  private readonly tried = new Map<string, { spot: number; shoulder: Record<Side, Vec3> }>()
  /** What is known of a box on the floor before anybody bends for it: where it stands, how far the hands are from it, and how far back the hips go for both weights. */
  private reaches(box: Thing, under: boolean, place: number) {
    const { piece, room, leg: L } = this, [w, h, d] = box.size, feet = this.ankles(), yaw = { l: piece.stands.l.at(-1)!.yaw, r: piece.stands.r.at(-1)!.yaw }, x = (feet.l.at(0)! + feet.r.at(0)!) / 2, low = piece.low
    const times = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)
    // it stands ahead of the toes, also of those that still step; and hands and forearms need room between it and the knees
    const toes = Math.max(...SIDES.flatMap((s) => piece.stands[s].map((f) => f.z + this.shape.toe * Math.cos(f.yaw)))) + 0.02, arms = w + 0.2
    const at = (deep: number, extra: number, back: number) => {
      const key = [w, h, d, under, deep, extra, back].join(), had = this.tried.get(key)
      if (had) return had
      const spot = Math.max(toes, ...times(0, low, 8).map((t) => room.behind(this.bodyAt(t, deep, extra, back), feet, yaw, x, arms, 0, h + OVER))) + d / 2 + 0.012, { shoulder } = room.joints(this.bodyAt(low, deep, extra, back), feet, yaw, under), it = { spot, shoulder }
      this.tried.set(key, it)
      return it
    }
    const spot = (deep: number, extra: number, back: number) => at(deep, extra, back).spot
    const grip = gripOf(h)
    const wrists = (up: number, lower = under) => { const c = sides(box.size, room.palm, grip, up); return SIDES.map((s) => handOn(box.size, room.palm, s, lower ? below(c, box.size, room.palm, 1, up, place) : c).wrist) }
    const lacks = (deep: number, extra: number, back: number, arm: number) => {
      const { spot: z, shoulder } = at(deep, extra, back), w = wrists(0, false), hooked = under ? wrists(0) : w
      const cuts = under ? Math.max(...SIDES.map((s, i) => room.cuts([shoulder[s][0] - x, shoulder[s][1] - h / 2, shoulder[s][2] - z], hooked[i], box.size))) : -Infinity
      return Math.max(cuts, ...[w, hooked].flatMap((w, k) => SIDES.map((s, i) => Math.hypot(shoulder[s][0] - x - w[i][0], shoulder[s][1] - h / 2 - w[i][1] - k * ROCKS.edge, shoulder[s][2] - z - w[i][2]) - arm)))
    }
    const ball = Math.min(feet.l[2], feet.r[2]) + this.shape.ball
    const sits = (deep: number, extra: number, back: number) => clamp(back + 1.15 * (room.weight(this.bodyAt(low, deep, extra, back), feet, yaw, [x, h / 2, spot(deep, extra, back)], box.mass) - (ball - 0.015)), 0, 0.22 * L)
    return { feet, yaw, x, times, spot, grip, wrists, lacks, sits }
  }
  private places(box: Thing, under: boolean) {
    return under ? placesOf(box.size[2], this.room.palm) : [0]
  }
  /** Where along it both hands would have this box if somebody bends as far as people do: the best of `places` this recording gives, or nothing if they do not get there. Enough to
   *  know what will not do, long before all of it is worked out. */
  *grasps(box: Thing, under: boolean, places = this.places(box, under)): Work<number | undefined> {
    const { spent } = this.room
    let back = 0, done = 0
    for (const place of places) {
      const { lacks, sits } = this.reaches(box, under, place)
      // where the hips are does not depend on the hands
      for (; done < 3; done++) (back = sits(DEEPEST, FURTHEST, back)), yield spent()
      yield spent()
      if (lacks(DEEPEST, FURTHEST, back, (under ? DOWN_THERE[1] : 0.95) * this.room.reach) <= 0.01) return place
    }
    return undefined
  }
  /** how wide a box of this height and weight may be, whole centimetres, if that is more than `known` */
  *widest(box: Thing, under: boolean, known: number): Work<number> {
    const last = this.places(box, under).slice(-1)
    return yield* this.largest(Math.ceil(100 * box.size[0]), known, (cm) => this.grasps({ ...box, size: [cm / 100, box.size[1], box.size[2]] }, under, last))
  }
  /** and how deep one as wide as this */
  *deepestBox(box: Thing, under: boolean, known: number): Work<number> {
    return yield* this.largest(Math.ceil(100 * box.size[2]), known, (cm) => { const one: Thing = { ...box, size: [box.size[0], box.size[1], cm / 100] }; return this.grasps(one, under, this.places(one, under).slice(-1)) })
  }
  private *largest(hi: number, known: number, holds: (cm: number) => Work<number | undefined>): Work<number> {
    if ((yield* holds(known + 1)) === undefined) return known
    let lo = known + 1
    while (hi - lo > 1) { const w = (lo + hi) >> 1; if ((yield* holds(w)) === undefined) hi = w; else lo = w }
    return lo
  }
  /** How deep, where the box stands and which way it goes up. */
  private *plan(box: Thing, under: boolean, stays: number, place: number, last: boolean, must = false) {
    const { piece, room, leg: L } = this, [w, h, d] = box.size, { low } = piece, { feet, yaw, x, times, spot, grip, wrists, lacks: far, sits } = this.reaches(box, under, place), { spent } = room
    let arm = (under ? DOWN_THERE[0] : 0.95) * room.reach, near = (under ? 0.86 : 0.56) * room.reach
    const lacks = (deep: number, extra: number) => far(deep, extra, back, arm)
    let deep = 0.6, extra = 0, back = 0
    // the hips go back as the hands go ahead: found in turns
    const bodyAt = (deep: number, extra: number) => this.bodyAt(low, deep, extra, back)
    function* bends(): Work<void> {
      for (let turn = 0; turn < 4; turn++) {
        deep = 0.6 + 0.02 * (yield* first(Math.round((DEEPEST - 0.6) / 0.02), (i) => lacks(0.6 + 0.02 * i, 0) <= 0, spent))
        extra = 0.02 * (yield* first(FURTHEST / 0.02, (i) => lacks(deep, 0.02 * i) <= 0, spent))
        const was = back
        back = sits(deep, extra, back)
        yield spent()
        if (Math.abs(back - was) < 5e-4) break
      }
    }
    // the hands get there, the trunk leans no further than it has to, and the chin is over the edge that is tipped up
    const fits = () => lacks(deep, extra) <= 0.01 && extra <= FOLDS && room.joints(bodyAt(deep, extra), feet, yaw).all[bone('head')][1] > CHIN + h + ROCKS.edge / 2
    yield* bends()
    if (under && !fits()) {
      // with longer arms, but no longer than it takes
      const [from, to] = DOWN_THERE.map((v) => v * room.reach), n = 6
      let lo = 1, hi = n
      while (lo < hi) {
        const i = (lo + hi) >> 1
        arm = mix(from, to, i / n)
        yield* bends()
        if (fits()) hi = i
        else lo = i + 1
        yield spent()
      }
      arm = mix(from, to, hi / n)
      yield* bends()
    }
    // whoever has a box can always put it down
    if (!must && lacks(deep, extra) > (last ? 0.02 : 0.01)) return undefined
    yield spent()
    arm = 0.95 * room.reach
    // up to where the hands of somebody upright hold it before the belly, as fast as the recorded hands went up
    const rise = (t: number) => (piece.at('wristYL', t) + piece.at('wristYR', t)) / 2, top = Math.min(1.02, rise(piece.seconds) - 0.02)
    let to = low
    while (to < piece.seconds && rise(to) < rise(low) + 0.96 * (top - rise(low))) to += 0.01
    const from = low + 0.06, y0 = h / 2, y1 = Math.max(this.rest!.body.y - this.at.y + Math.max(stays, 0.1 * L + h / 2 - (under ? 0.1 * L : grip)), h), z0 = spot(deep, extra, back), span = Math.max(to + 0.25, this.rest!.from + this.rest!.long) - from, m = 24, n = Math.ceil((m * span) / (to + 0.25 - from))
    const soft = (v: number[]) => v.map((_, i) => (v[Math.max(0, i - 1)] + 2 * v[i] + v[Math.min(n, i + 1)]) / 4), wide = (v: number[]) => v.map((_, i) => Math.max(...v.slice(Math.max(0, i - 1), i + 2)))
    // the body comes to rest while it holds the box, and leans back for it
    const stood = this.stood()
    const part = box.mass / (box.mass + room.weightOf)
    const bodies = times(from, from + span, n).map((t) => { const b = this.bodyAt(t, deep, extra, back), k = gentle((t - this.rest!.from) / this.rest!.long); for (const q of ['x', 'y', 'z', 'tilt', 'flex']) b[q] = mix(b[q], stood[q], k); return b }), y = times(from, from + span, n).map((t) => mix(y0, y1, gentle((t - from) / (to - from))))
    // with hands far behind its middle it leans on the thighs as it comes up
    const off = place < SHIFTS.far ? 0.005 : 0.012
    let z = y.map(() => z0), end = y1
    // the hands stay on the side with the fingers below until the elbows bend, and the lower edge lies across the palms then
    const bent = bodies.map((b, i) => (under ? 1 - smooth((b.tilt + b.flex - stood.tilt - stood.flex) / UPRIGHT) : 0) * (i > m / 4 ? 1 : 0))
    // the hips that went back for the weight on the way down need not go again
    const leant: number[] = [], gone = times(from, from + span, n).map((t) => back * this.sunk(t) * (1 - gentle((t - this.rest!.from) / this.rest!.long)))
    // the body leaves room for the box and stretched arms take it along: each asks something of the other
    for (let pass = 0; pass < 3; pass++) {
      const need: number[] = []
      for (const [i, b] of bodies.entries()) {
        if (pass) {
          const lean = Math.max(0, part * clamp(z[i] - room.weight(b, feet, yaw, [x, y[i], z[i]], 0), 0, 0.45) - gone[i])
          b.z -= lean - (leant[i] ?? 0)
          leant[i] = lean
        }
        need.push(Math.max(0, room.behind(b, feet, yaw, x, w, y[i] - h / 2, y[i] + h / 2, under)) + d / 2 + off)
        yield spent()
      }
      z = soft(soft(wide(need))).map((v, i) => mix(z0, Math.max(v, need[i]), gentle((i / m) * 3)))
      const heights = (b: Body, i: number) => {
        const { shoulder, all } = room.joints(b, feet, yaw, under), w = wrists(under ? bent[i] : clamp((y[i] - y0) / (end - y0), 0, 1))
        const at = (long: number) => SIDES.map((s, k) => shoulder[s][1] - w[k][1] - Math.sqrt(Math.max(0, long * long - (shoulder[s][0] - x - w[k][0]) ** 2 - (shoulder[s][2] - z[i] - w[k][2]) ** 2)))
        // as long as an arm can be that passes beside the box
        const passes = (long: number) => { const up = Math.min(...at(long)); return SIDES.every((s, k) => room.cuts([shoulder[s][0] - x, shoulder[s][1] - up, shoulder[s][2] - z[i]], w[k], box.size) <= -0.006) }
        return { at, head: all[bone('head')][1], longest: () => { let long = LONG; while (long > SHORTEST && !passes(long * room.reach)) long -= 0.015; return long } }
      }
      const at: { least: number; most: number; chin: number }[] = []
      for (const [i, b] of bodies.entries()) {
        const { at: of, longest, head } = heights(b, i), hangs = under ? Math.min(longest() * room.reach, mix(LONG * room.reach, near, bent[i])) : near
        at.push({ least: Math.max(...of(under ? room.reach : arm)), most: Math.min(...of(hangs)), chin: under ? head - CHIN - h / 2 : Infinity })
        yield spent()
      }
      // a belly or a deep box takes it further ahead: then it is held higher, with elbows that still bend
      end = Math.max(end, ...heights(bodies[n], n).at((under ? HANGS : 0.86) * room.reach))
      // not so near the shoulders that the elbows fold up
      const lifted = soft(wide(at.map((v) => v.least))), high = soft(at.map((v) => Math.min(v.most, v.chin)))
      // and to where it stays not in the last moment
      const there = (i: number) => mix(high[i] + (under ? 0 : 0.4 * Math.max(0, end - high[i]) * gentle((i / m - 0.6) / 0.4)), end, gentle((i / n - 0.65) / 0.35))
      for (let i = 1; i <= n; i++) y[i] = Math.max(y0, Math.min(end, there(i), Math.max(y[i], mix(y0, lifted[i], smooth(i / 3)))))
    }
    if (under && !last) {
      // a chin over the box can keep it so low that arms are too long to pass beside it: then the hands have to be further back
      let worst = 0
      for (const [i, b] of bodies.entries()) if (bent[i] < 0.5 && i) {
        const { shoulder } = room.joints(b, feet, yaw, true), w = wrists(bent[i])
        yield spent()
        worst = Math.max(worst, ...SIDES.map((s, k) => room.cuts([shoulder[s][0] - x, shoulder[s][1] - y[i], shoulder[s][2] - z[i]], w[k], box.size)))
      }
      if (worst > CUTS) return undefined
    }
    // it comes to where it stays, and leaves it, without a corner
    const once = [y0, ...soft(y).slice(1)], round = soft(soft(soft(once)))
    return { deep, extra, back, way: { from, to: from + span, x, y: once.map((v, i) => mix(v, round[i], smooth((v - end) / 0.08 + 1.5))), z, grip, under, bent, place, stays: place } }
  }
  /** how much of the way up is done */
  private get up() {
    const { y } = this.way!
    return clamp((this.high - y[0]) / (y.at(-1)! - y[0]), 0, 1)
  }
  /** how far the elbows have bent on the way up, and the hands gone to where they bear the box */
  private get bends() {
    const { bent, from, to, under } = this.way!, u = clamp((this.t - from) / (to - from), 0, 1) * (bent.length - 1), i = Math.min(bent.length - 2, Math.floor(u))
    return under ? mix(bent[i], bent[i + 1], u - i) : this.up
  }
  /** moves the thing to where it is now */
  private carry() {
    const o = this.at, thing = this.thing!
    if (this.way) {
      const q = this.way, n = q.z.length - 1, u = clamp((this.t - q.from) / (q.to - q.from), 0, 1) * n, i = Math.min(n - 1, Math.floor(u)), k = u - i
      const at = (v: number[]) => { const [a, b, c, e] = [i - 1, i, i + 1, i + 2].map((j) => v[clamp(j, 0, n)]); return b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - e + k * (3 * (b - c) + e - a))) }
      this.high = at(q.y)
      if (q.under) thing.place = [q.place, q.stays]
      let x = q.x, y = this.high, z = at(q.z), turn = 0
      if (this.top) {
        const t = this.on, way = this.top.z, last = way.length - 1, u = clamp(t * 60, 0, last), i = Math.min(last - 1, Math.floor(u))
        if (t > 0) {
          ;[x, y] = passes(t, x, y, this.top.way, this.top.lies.side, !!this.down)
          z = mix(z, mix(way[i], way[i + 1], u - i), gentle(t / 0.15))
        }
        turn = turned(t, this.top.lies.side)
      }
      // it goes along with the chest, which turns a little about the loins
      const { aside, ahead, back } = this.sways(), loins = this.stood(), [X, Z] = put(o, x + aside, z + ahead - back * (y - loins.y - 0.1))
      thing.at = [X, o.y + y + back * (z - loins.z), Z]
      thing.yaw = o.heading + turn
      if (this.tips > 0) {
        // it turns about the edge that is down, and comes level as it goes up
        const { edge } = tipped(this.tips, thing.size[0]), left = 1 - smooth(this.up / 0.2), [w, h] = thing.size, l = edge.l * left, r = edge.r * left, roll = Math.asin((l - r) / w), c = Math.cos(roll), s = Math.sin(roll), side = ((l > r ? -1 : 1) * w * (1 - c)) / 2 - (h / 2) * s
        thing.roll = roll
        thing.at[0] += side * Math.cos(thing.yaw)
        thing.at[1] += (l + r) / 2 + (h / 2) * (c - 1)
        thing.at[2] -= side * Math.sin(thing.yaw)
      }
      const comes = this.down ?? this.comes
      if (comes) {
        // where it was goes over into where this has it, and so does the way it was still going
        const { off, goes, since } = comes, u = clamp(since / TAKEN, 0, 1), left = 1 - gentle(u), on = since * (1 - u) ** 2
        thing.at = thing.at.map((v, k) => v + off[k] * left + goes[k] * on) as Vec3
      }
    } else if (this.spot && this.t <= this.piece.low) {
      // what has been laid down lies where the hand has put it, which is not quite where it was meant to
      const [X, Z] = (this.down && this.lain) || put(o, this.spot[0], this.spot[2])
      thing.at = [X, o.y + this.spot[1], Z]
      thing.yaw = o.heading + (this.grasp?.yaw ?? 0)
      thing.turn = ry(thing.yaw)
    }
  }

  /** from the wrist to the middle of what is taken, for somebody who faces `heading` */
  private pinched(heading: number): Vec3 {
    const g = this.grasp!, h = handFrame(this.room.rig, this.hand)
    return rotate(ry(heading), rotate(turnOf(h, g.along, g.out), g.from))
  }
  /** How far somebody has risen with something light, 0 while the hand is still down there: a back that stoops comes up late. */
  private get rises() {
    const u = (this.t - this.piece.low) / 0.6
    if (this.kind === 'pick') return u
    // the later of the two, without a kick where they change places
    const v = (1 - this.sunk(this.t)) / 0.35, near = Math.max(0, 0.3 - Math.abs(u - v))
    return Math.min(u, v) - near ** 2 / 1.2
  }
  /** how far something round has come from the fingertips that took it to the palm that carries it, 0 to 1 */
  private get settled() {
    return gentle(this.rises - 0.2)
  }
  /** Something light goes where the hand goes, from the moment it is taken. */
  follow(f: { world: World; com: Vec3 }) {
    const { thing, grasp, spot, piece: { low }, t } = this
    if (!spot || !thing || !grasp || t <= low) return
    const { at, turn } = inHand(grasp, f.world, this.settled), [X, Z] = put(this.at, spot[0], spot[2]), stands = ry(this.at.heading + grasp.yaw), own = f.world.rotation[bone(`hand_${this.hand}`)], back = inverse(own)
    if (this.down) {
      // It goes down as the hand has it and lies where that has put it, a few millimetres from where it was meant to: an arm that comes short would push it the rest of the way.
      // What is left of its height and its turn goes away in the last of the way, and before the hand opens
      if (this.rises > LANDS.opens || !this.lain) this.lain = [at[0], at[2]]
      // a hand that is down already, because the arm hangs that low, has nothing left of the way; and something tall that hangs askew stands on a corner first
      const high = at[1] - this.at.y - (thing.round ? spot[1] : tall(thing.size, turn)), lay = [this.lain[0], this.at.y + spot[1] + clamp(high, 0, UPWARD * gentle(this.rises)), this.lain[1]], on = gentle(high / (LANDS.over + (thing.round ? 0 : LANDS.stands * Math.max(0, thing.size[1] - LANDS.tall)))) * gentle((this.rises - LANDS.opens) / LANDS.late)
      thing.at = at.map((v, c) => mix(lay[c], v, on)) as Vec3
      thing.turn = between(stands, turn, on)
    } else {
      // it comes up as the hand took it, and what that was off goes away on the way
      const { off, turn: by } = (this.miss ??= { off: rotate(back, [X - at[0], this.at.y + spot[1] - at[1], Z - at[2]]), turn: mul(mul(back, stands), inverse(mul(back, turn))) }), left = 1 - gentle(this.rises * 1.5), more = rotate(own, off)
      thing.at = at.map((v, c) => v + more[c] * left) as Vec3
      thing.turn = mul(own, mul(between([0, 0, 0, 1], by, left), mul(back, turn)))
    }
    // not into the floor with its lowest corner, and onto it softly
    const below = tall(thing.size, thing.turn), floor = this.at.y + (thing.round ? thing.size[1] / 2 : below), over = thing.at[1] - floor, soft = 0.004 * gentle(this.rises * 1.5) + 1e-6
    thing.at[1] = floor + (over > soft ? over : over < -soft ? 0 : (over + soft) ** 2 / (4 * soft))
    this.off = clamp(beside(thing.at, f.com, this.at.heading), -0.6, 0.6)
  }

  override look(): Look {
    const now = super.look(), { t, at: o, rest } = this
    if (this.deep !== 1 || this.extra || this.kind !== 'pick') {
      // as deep as it has to be; the rest at the end is not touched
      const b = this.bodyAt(t, this.deep, this.extra), [x, z] = put(o, b.x, b.z), mine: Body = { ...b, x, z, y: o.y + b.y, turn: o.heading + b.turn }
      for (const n of ['x', 'y', 'z', 'tilt', 'flex', ...(this.kind === 'lift' && this.grasp ? ['side'] : [])]) now.body[n] = mix(mine[n], rest!.body[n], now.still)
    }
    if (this.steps && now.still < 1) {
      const [x, z] = this.shifted(), c = Math.cos(o.heading), n = Math.sin(o.heading)
      now.body.x += (x * c + z * n) * (1 - now.still)
      now.body.z += (z * c - x * n) * (1 - now.still)
    }
    now.state = this.over ? 'stand' : 'crouch'
    // backwards it comes up over a foot that swings in, and there is nothing to come down for
    if (this.down) for (const s of SIDES) now.feet[s].lands = undefined
    // a step to the side is lifted, not pushed
    if (t < 0) for (const s of SIDES) if (!now.feet[s].stand) {
      const { goal } = now.feet[s], u = clamp((t - (s === this.free ? SET.first : SET.second)) / SET.long, 0, 1), heel = 16 * deg * smooth(u / 0.35) * (1 - smooth((u - 0.4) / 0.5))
      // the heel goes first, about the ball of the foot
      goal.pitch -= heel
      goal.ankle[1] += this.shape.ball * Math.sin(heel) + 0.022 * Math.sin(Math.PI * u)
    }
    if (this.kind === 'crouch') {
      // the recorded heels came up on the way down and on the way up; ours stay, as those of somebody whose weight is over the feet
      this.flat(now)
      // one of the two was recorded with knees already bent
      const still = 1 - smooth((t + 0.55) / 0.6)
      if (still > 0) for (const n of ['y', 'tilt', 'flex', 'look']) now.body[n] = mix(now.body[n], rest!.body[n], still)
      this.balance(now)
      this.live(now.body)
      // the two who were recorded kept their arms at their sides, on ankles that let them sit upright; with the trunk further ahead the hands go to the thighs: our choice
      const [goes, lies, leaves, hangs] = (this.arms ??= this.along())
      const along = (late: number) => gentle((t - goes - late) / (Math.min(lies + late, this.piece.low - 0.02) - goes - late)) * (1 - gentle((t - leaves - late) / (hangs - leaves)))
      this.holdThighs(now, { l: along(this.lags.l), r: along(this.lags.r) })
    }
    if (this.kind === 'lift' && this.spot) {
      this.flat(now)
      // the recorded hands went for a box: these hang, and one goes to what lies there while the other bends to stay off the floor
      const b = now.body, e = rest!.body, share = 1 - now.still, lean = b.tilt + b.flex - e.tilt - e.flex
      for (const s of SIDES) for (const n of ['flex', 'abd', 'rot', 'elbow']) b[`${s}.${n}`] = e[`${s}.${n}`] + share * lean * (n === 'flex' ? 0.85 : n === 'elbow' && s !== this.hand ? 0.3 : 0)
    }
    if (this.top) hoisted(now.body, this.on, o.heading, this.top.lies.side, this.top.lies.lean, this.leg, works(this.thing!.mass, this.room.weightOf), !!this.down)
    if (this.way) {
      this.live(now.body)
      this.holdBox(now)
    }
    else if (this.spot) {
      // the hand that has nothing to do leans on the thigh
      if (this.kind === 'lift') this.holdThighs(now, this.leansOn())
      const { [other(this.hand)]: free } = now.hands ?? {}
      this.holdLight(now)
      if (free && free.weight > 0) now.hands![other(this.hand)] = free
    }
    return now
  }

  private flat({ feet }: Look) {
    for (const q of SIDES) if (feet[q].stand) { const { x, z, yaw } = feet[q].stand!; feet[q].goal = planted(this.shape, x, this.at.y, z, yaw, 0) }
  }
  /** Moves the hips so that the weight goes straight from where it is upright to where it is at the lowest: the hips went back late, the weight ran ahead of the feet and the heels came up under it. */
  private balance(now: Look) {
    const o = this.at, c = Math.cos(o.heading), n = Math.sin(o.heading), feet = this.ankles(), { l, r } = this.piece.stands, yaw = { l: l.at(-1)!.yaw, r: r.at(-1)!.yaw }, up = this.stood()
    const ahead = (feet.l[2] + feet.r[2]) / 2 + 0.35 * this.leg, weight = (b: Body, down: number) => this.room.weight(b, feet, yaw, [0, mix(0.8, 0.4, down) * this.leg, mix(up.z, ahead, down)], 0)
    const deep = (this.deepest ??= this.bodyAt(this.piece.low, this.deep, this.extra)), [from, to] = (this.weights ??= [weight(up, 0), weight(deep, 1)])
    const dx = now.body.x - o.x, dz = now.body.z - o.z, mine: Body = { ...now.body, x: dx * c - dz * n, z: dx * n + dz * c, y: now.body.y - o.y, turn: now.body.turn - o.heading }, down = clamp((up.y - mine.y) / (up.y - deep.y), 0, 1)
    const off = mix(from, to, down) - weight(mine, down)
    now.body.x += off * n
    now.body.z += off * c
  }

  /** how much of the free hand is on its thigh while the other one takes something from the floor */
  private leansOn(): Record<Side, number> {
    const down = this.sunk(this.t), weight = gentle((down - 0.04) / 0.6)
    return { l: 0, r: 0, [other(this.hand)]: weight }
  }
  /** When the hands leave for the thighs, lie there, come off again and hang: they are on their way for as long as the body is. */
  private along(): [number, number, number, number] {
    const { piece } = this, at = (t: number) => piece.at('height', t), deep = (from: number) => (t: number) => (from - at(t)) / (from - at(piece.low))
    const when = (from: number, to: number, there: (t: number) => boolean) => { let t = from; while (t < to && !there(t)) t += 1 / 60; return t }
    const down = deep(at(0)), up = deep(at(piece.seconds)), lies = when(0, piece.low, (t) => down(t) > 0.95), leaves = when(piece.low, piece.seconds, (t) => up(t) < 0.95)
    return [Math.min(when(0, piece.low, (t) => down(t) > 0.03), lies - WAY), lies, leaves, Math.max(when(leaves, piece.seconds, (t) => up(t) < 0.1), leaves + WAY)]
  }

  /** how high whatever lies over a thigh is, at each of `WAYS`, metres */
  private lap(): readonly number[] {
    const g = this.room.rig.measures.girth
    return this.worn ? (this.worn.lap ?? BARE.map((v, i) => Math.max(v, (0.95 * (i < 2 ? g.thigh : 0)) / TAU))) : [LAP[0] * g.thigh, (LAP[1] * (g.thigh + g.lowerThigh)) / 2, LAP[2] * g.lowerThigh, LAP[3] * g.lowerThigh].map((v) => v / TAU)
  }
  /** How much somebody who stoops needs the outside of the knee, 0 to 1: by how near the shoulder of the free hand is to the top of its knee at the lowest. Known before they go, so that whoever has room keeps to the top all the way. */
  private get crowded(): number {
    return (this.crowds ??= (() => {
      const { l, r } = this.piece.stands, s = other(this.hand), feet = this.ankles(), { hip, knee, shoulder } = this.room.joints(this.bodyAt(this.piece.low, this.deep, this.extra), feet, { l: l.at(-1)!.yaw, r: r.at(-1)!.yaw }), to = knee[s].map((v, k) => v - hip[s][k]), long = Math.hypot(...to), up = to[1] / long
      const top = to.map((v, k) => (k === 1 ? 1 : 0) - (up * v) / long), steep = Math.hypot(...top), far = Math.hypot(...shoulder[s].map((v, k) => v - knee[s][k] - (top[k] / steep) * this.lap()[2])) / this.room.reach, [from, till] = SLIDES.needs
      return 1 - smooth((far - from) / (till - from))
    })())
  }
  private crowds?: number

  /** hands on the thighs, a little above the knees; on the way there they come from above, round the thigh and not through it */
  private holdThighs(now: Look, weights: Record<Side, number>) {
    const ankles = { l: now.feet.l.goal.ankle, r: now.feet.r.goal.ankle }, { hip, knee, shoulder } = this.room.joints(now.body, ankles, { l: now.feet.l.goal.yaw, r: now.feet.r.goal.yaw }), g = this.room.rig.measures.girth
    now.hands = {}
    for (const s of SIDES) {
      const weight = weights[s], sign = s === 'l' ? 1 : -1, to = knee[s].map((v, k) => v - hip[s][k]), long = Math.hypot(...to), line = to.map((v) => v / long) as Vec3
      // its upper side is the one that looks up, and on a thigh that stands the one that looks ahead: up alone means nothing there, and past plumb it means the back
      const stands = smooth((-line[1] - 0.5) / 0.4), faces = [stands * Math.sin(now.body.turn), 1, stands * Math.cos(now.body.turn)], lost = faces.reduce((sum, v, k) => sum + v * line[k], 0)
      const up = faces.map((v, k) => v - lost * line[k]), n = Math.hypot(...up), top = up.map((v) => v / n) as Vec3, side = [top[1] * line[2] - top[2] * line[1], top[2] * line[0] - top[0] * line[2], top[0] * line[1] - top[1] * line[0]]
      // the thigh is thicker towards the hip, so the hand slopes down to the knee, by the part it lies on: the hem of a pair of shorts is a step
      const high = this.lap()
      // how far the hand has slid to the knee under a trunk that stoops over it
      const folds = this.spot ? gentle((weight - 0.55) / 0.45) * smooth((SLIDES.from - Math.hypot(...shoulder[s].map((v, k) => v - hip[s][k] - to[k] * THIGH - top[k] * high[1])) / this.room.reach) / (SLIDES.from - SLIDES.to)) : 0, fold = ankles[s].map((v, k) => v - knee[s][k]), bend = Math.acos(clamp(fold.reduce((sum, v, k) => sum + v * line[k], 0) / Math.hypot(...fold), -1, 1))
      // what is high over the joint is less so before it. Trousers stand higher over a knee than any skin does, and further before it
      const cloth = smooth((high[2] - 0.095) / 0.008), cap = high[2] - 0.43 * (clamp(high[2], 0.065, 0.095) - 0.0805) * (1 - cloth), sides = KNEE_SIDES.map(([share, less]) => [Math.sin(share * bend), Math.cos(share * bend), cap - less * (1 - 0.3 * cloth)] as const), tips = SLIDES.tips * deg
      // over the slope of the kneecap, tipped as the palm is
      const kneecap = (Math.min(...sides.slice(1, 3).map(([, , far]) => far)) + 0.0055 - SLIDES.ahead * Math.sin(tips)) / Math.cos(tips)
      const [back, middle] = high, slope = mix(Math.atan2(back - middle, 0.1 * long) + TIPS * deg, tips, folds), off = OFF * weight * (1 - weight), thick = SINKS + mix(mix(back, middle, (THIGH - WAYS[0]) / 0.1) - (this.spot ? 0.0065 * (1 - cloth) : 0), kneecap, folds) + off - (this.spot ? this.room.palm * PALM - FLESHY * g.wrist : 0), lies = mix(THIGH, 1 + SLIDES.ahead / long, folds)
      const crowded = this.spot && cloth ? this.crowded : 0
      // a shoulder that has come near sends the hand round to the outside of the knee
      const near = this.spot ? cloth * crowded * folds * smooth((SLIDES.close - Math.hypot(...shoulder[s].map((v, k) => v - hip[s][k] - to[k] * lies - top[k] * thick)) / this.room.reach) / (SLIDES.close - SLIDES.closer)) : 0, round = mix(ASIDE, SLIDES.outside, near) * deg
      const over = top.map((v, k) => v * Math.cos(round) + side[k] * sign * Math.sin(round)) as Vec3
      // and there the leg is not as thick as it is high
      const thin = near * Math.max(0, high[2] - g.lowerThigh / TAU - BESIDE), lie = thick - thin
      const along = line.map((v, k) => v * Math.cos(slope) - over[k] * Math.sin(slope)) as Vec3, out = over.map((v, k) => v * Math.cos(slope) + line[k] * Math.sin(slope)) as Vec3
      const palm = hip[s].map((v, k) => v + to[k] * lies + over[k] * lie) as Vec3, wrist = palm.map((v, k) => v - along[k] * 0.62 * this.room.palm + out[k] * PALM * this.room.palm - shoulder[s][k]), far = Math.hypot(...wrist)
      // from the shoulder to the wrist, ahead, and what of its look is square to that line
      const ahead = (wrist[0] * Math.sin(now.body.turn) + wrist[2] * Math.cos(now.body.turn)) / far, square = 1 - smooth(-ahead / SLIDES.passed), looks = SLIDES.elbow.map((v, k) => mix(v, [1, ahead * square, (-wrist[1] / far) * square][k], cloth * crowded))
      now.hands[s] = { palm, out, along, weight, fist: now.body[`${s}.fist`] * (1 - weight), elbow: [0.35, 0.3, 0.8].map((v, k) => mix(v, mix([1, -0.05, 0.2][k], looks[k], folds), weight)) as Vec3, round: this.spot ? LEANS_ON : ROUND, over: { from: hip[s], line, at: WAYS.map((v) => v * long), high: high.map((v) => v + off), knee: this.spot && { at: long, sides: sides.map(([a, b, far]) => [a, b, far + off]) }, loose: sign * this.own } }
    }
  }

  /** Whoever stays down leaves the weight on one leg for a while and then on the other. */
  private leans(dt: number, still: boolean) {
    const w = this.weighs, old = this.age > 65
    w.since += dt
    if (!still) return void (w.next = 0)
    if (w.since > w.next) {
      // no stay is as long as the one before
      const chance = 0.5 + 0.5 * Math.sin(12.9898 * ++w.count + 4.1 * this.alive.time)
      if (w.next) w.side = -w.side
      w.from = w.on
      w.since = 0
      w.next = mix(SWAPS.stays[0], SWAPS.stays[1], this.calm) * (0.6 + 0.9 * chance) * (old && w.count > 1 ? SWAPS.old : 1) + SWAPS.takes
    }
    w.on = mix(w.from, w.side, gentle(w.since / (SWAPS.takes + (old ? SWAPS.slower : 0))))
  }
  /** How far the weight has wandered and the back has gone up with a breath. Down in a crouch the weight goes over from one foot to the other as well. */
  private sways(): { aside: number; ahead: number; back: number; over: number } {
    const { much, time, chest } = this.alive, share = gentle(much), wander = (slow: number, quick: number) => 0.7 * Math.sin(time * slow) + 0.3 * Math.sin(time * quick + 1)
    const sway = { aside: DOWN.aside * share * wander(0.83, 1.9), ahead: DOWN.back * share * (wander(0.61, 1.47) - 1), back: DOWN.breath * deg * chest * share, over: 0 }
    if (this.kind !== 'crouch') return sway
    const { l, r } = this.ankles(), over = this.weighs.on * share
    // from the middle of the feet: whoever was recorded sat 2 cm to one side, and so did everybody
    sway.aside += (SWAPS.far * over * (l[0] - r[0])) / 2 - share * ((this.deepest?.x ?? 0) - (l[0] + r[0]) / 2)
    // nobody stops breathing on the way
    sway.back = DOWN.breath * deg * chest * smooth((this.t + 0.3) / 0.6) * (1 - smooth((this.t - this.piece.seconds + 0.6) / 0.6))
    return { ...sway, over }
  }
  /** Somebody who stays as they are goes on breathing, and the weight does not lie still. */
  private live(b: Body) {
    const { aside, ahead, back, over } = this.sways(), c = Math.cos(this.at.heading), n = Math.sin(this.at.heading)
    b.flex -= back
    b.list -= SWAPS.lean * deg * over
    b.side -= SWAPS.lean * deg * over
    b.x += aside * c + ahead * n
    b.z += ahead * c - aside * n
  }

  private arms?: [number, number, number, number]
  private deepest?: Body
  private weights?: [number, number]

  private holdBox(now: Look) {
    const q = this.way!, box = this.thing!, { low } = this.piece, t = this.t
    const { begin, side } = this.come, weight = gentle((t - begin) / (side - begin))
    // Reach and arm weight have different clocks. Both arms are fully aimed
    // while the palms are still well above and apart from the box.
    const reach = (t - begin) / (low - begin), wide = smooth((box.size[0] / this.room.reach - 0.68) / 0.32)
    // Wider boxes need a larger opening for longer. The fingers reach
    // full extension 62 to 77% of the way through the reach in time.
    const peak = mix(0.62, 0.77, wide), open = smooth(reach / peak)
    // On release t runs backwards. Open as the weight settles, 50 ms
    // before low, while the palms are still against the sides.
    const start = this.down ? mix(0.22, 0.09, wide) : Math.min((low - begin) * (1 - peak), mix(0.37, 0.09, wide))
    const close = smooth((t - low + start) / (this.down ? start + 0.05 : mix(0.27, 0.15, wide)))
    const away = (0.07 + 0.004 * wide) * (1 - smooth((t - low + 0.2) / 0.17))
    // The wrists straighten as the box rises. Ease the knuckles first.
    const press = 1 - smooth((this.up - 0.07 * (1 - wide)) / 0.09)
    const squat = clamp((80 * deg - this.piece.at('tilt', low) - this.piece.at('flex', low)) / (30 * deg), 0, 1)
    // they come down beside it as the recorded hands came
    const p = this.piece, soon = Math.min(low, Math.max(0, t) + 0.05), hand = (n: string, at: number) => (p.at(`wrist${n}L`, at) + p.at(`wrist${n}R`, at)) / 2, above = Math.max(0, hand('Y', soon) - hand('Y', low)) * this.leg, behind = Math.min(0, hand('Z', soon) - hand('Z', low)) * this.leg * smooth(above / 0.3 - 0.3)
    const right: Vec3 = [Math.cos(box.yaw), 0, -Math.sin(box.yaw)], ahead: Vec3 = [Math.sin(box.yaw), 0, Math.cos(box.yaw)]
    now.hands = {}
    const held = sides(box.size, this.room.palm, q.grip, this.up), { under } = tipped(this.tips, box.size[0]), rc = Math.cos(box.roll), rs = Math.sin(box.roll)
    for (const s of SIDES) {
      const moves = shifted(q.place, s, this.t - q.to, q.under ? q.stays : q.place), c = q.under ? below(held, box.size, this.room.palm, under[s], this.bends, moves.place) : held, on = handOn(box.size, this.room.palm, s, c, away + moves.off), into = (v: Vec3) => { const a = v[0] * rc - v[1] * rs, b = v[0] * rs + v[1] * rc; return right.map((x, k) => x * a + ahead[k] * v[2] + (k === 1 ? b : 0)) as Vec3 }
      const elbow = [0.45, 0.6, 0.7].map((v, k) => mix(mix(mix(STOOP[k], SQUAT[k], squat), v, gentle(this.up * 1.6)), c.elbow[k], q.under ? gentle(this.bends * 1.6) : 0)).map((v, k) => mix(v, OUT[k], gentle(under[s]) * (1 - gentle(this.bends * 1.6)))) as Vec3
      const wrap = q.under ? gentle(under[s]) : smooth((this.up - 0.48) / 0.47)
      const shape = wrap < 1 ? { open, close, wide, wrap, press } : undefined
      now.hands[s] = { shape, palm: into(on.palm).map((v, k) => box.at[k] + v + (k === 1 ? above : 0) + ahead[k] * behind) as Vec3, out: into(on.out), along: into(on.along), weight, fist: now.body[`${s}.fist`] * (1 - open), elbow, box }
    }
    if (this.top && this.on > 0) {
      const { side } = this.top.lies
      hoistedHands(now.hands as Record<Side, Hold>, this.on, box, this.at.heading, side, this.top.lies)
      const free = other(side), hand = now.hands[free]!
      hand.fist = mix(now.body[`${free}.fist`], hand.fist, hand.weight)
    }
    now.load = { at: box.at, mass: box.mass, share: smooth((t - low + 0.02) / 0.14), gone: this.gone, leant: this.top && this.leant() }
  }

  /** how far the trunk that leans under a box on the shoulder takes the own weight, metres in the world */
  private leant(): [number, number] {
    return aside(this.top!.lies, 0, [0, 0, 0], [0, 0, 0], this.at.heading, leaning(this.on))
  }

  private holdLight(now: Look) {
    const { low } = this.piece, t = this.t, o = this.at, s = this.hand, g = this.grasp!, b = now.body
    // the arm leaves the recorded way only to close the last of it; one that hangs from a back that is down already would go past the thing and come up again
    const weight = (this.kind === 'lift' ? gentle((t - this.come.begin) / Math.min(0.8, low - 0.4 - this.come.begin)) : g.shut ? gentle((t - low + 0.65) / 0.42) : gentle((t - low + 0.55) / 0.5)) * (1 - gentle(this.rises)), [X, Z] = put(o, this.spot![0], this.spot![2]), palm = this.room.palm, face = ry(o.heading), along = rotate(face, g.along), out = rotate(face, g.out)
    // where the palm is when the thing lies between thumb and fingers, which come at it along their own way
    const off = this.pinched(o.heading), short = g.shut ? ABOVE * (1 - (this.kind === 'lift' ? smooth((t - low + 0.6) / 0.55) : smooth((t - low + 0.28) / 0.27))) : 0.11 * (1 - smooth((t - low + 0.32) / 0.3)), comes = g.shut ? DOWNWARD : along, lift = UPWARD * gentle(this.rises), at = [X, o.y + this.spot![1] + lift, Z].map((v, k) => v - comes[k] * short)
    const on = at.map((v, k) => v - off[k] + along[k] * 0.62 * palm - out[k] * 0.36 * palm) as Vec3, shut = g.shut ? AJAR * smooth((t - low + 0.6) / 0.3) + (1 - AJAR) * smooth((t - low + 0.07) / 0.07) : smooth((t - low + 0.08) / 0.08), held = g.shut ? 0 : FIST
    now.hands = { [s]: { palm: on, out, along, weight, fist: t < low ? mix(b[`${s}.fist`], mix(-0.25, held, shut), weight) : held, elbow: this.kind === 'lift' ? OUTWARD : [0.4, 0.3, 0.8], shut: g.shut && { fingers: g.shut, share: shut } } }
    // it needs room beside the thigh, and the trunk leans to the other side for it
    bears(b, g, inOne(this.thing!.mass, this.room.weightOf), this.bearing)
    now.load = { at: [0, 0, 0], mass: 0, share: 0, leant: this.gives() }
    // backwards a foot lands where it would have left
    if (this.down) for (const q of SIDES) if (!now.feet[q].stand) now.feet[q].left = Math.max(0, t - (this.piece.stands[q].findLast((f) => f.to < t)?.to ?? 0))
  }
}
