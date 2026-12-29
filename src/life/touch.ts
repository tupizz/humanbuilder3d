/**
 * Arms against this person's own body. The recordings say when an arm goes to a hold and how it hangs in between;
 * where the hand lies in the hold is solved once for this body, and kept while trunk and head move under it.
 */
import { LIMITS, trunkRotation, type Arm } from '../body/joints.ts'
import { DIGITS, learnedRotations } from '../body/learnedJoints.ts'
import { forward, type World } from '../body/pose.ts'
import { IDENTITY, type Quat } from '../body/quat.ts'
import { bone } from '../body/skeleton.ts'
import type { Side } from '../motion/mover.ts'
import type { Vec3 } from '../person/vec.ts'
import { deg, ease } from './chance.ts'
import { along, clamp, dot, FORE, FOREARMS, HAND, less, long, QUARTER, formOf, measured, Shape, type Ball, type Form, type Gaps, type Limb, type Reach, type Trunk } from './shape.ts'
import type { Skin } from './skin.ts'

/** what a hand can lie on: the other arm, the hip, the chin, and the other hand in front or behind */
export const WAYS = ['cross', 'hip', 'face', 'front', 'behind'] as const
export type Way = (typeof WAYS)[number]
/** How far a hand is on its way to each of them, 0 to 1. */
export type Held = Record<Way, number>
/** `over`: the arm or hand that lies on the other one. */
export interface Hold { l: Held; r: Held; over: Side }
export const free = (): Held => ({ cross: 0, hip: 0, face: 0, front: 0, behind: 0 })

const PARTS = ['flex', 'abd', 'rot', 'elbow', 'pronation', 'wrist', 'deviation', 'fist'] as const
const N = PARTS.length
const FIST = PARTS.indexOf('fist')
/** the wrist bent to the back of the hand */
const WRIST = 5
/** metres that a fingertip on the hip is from the cloth: near enough for no light in between */
const TOUCH = 0.001
/** how closed a digit is that finds nothing to hold */
const LOOSE = 0.35
/** the most that a digit closes round a wrist, and how far its middle may sink into the skin there */
const ROUND_WRIST = 0.75, SOFT = 0.002
/** metres that a fingertip travels while its finger goes from open to closed, near a wrist */
const TRAVEL = 0.11
/** what a degree away from the wish weighs against a millimetre of skin inside skin */
const KEEP = [0.05, 0.05, 0.03, 0.05, 0.04, 0.05, 0.08, 0.04]
/** the joints that make room while the person moves: the shoulder and the elbow */
const ROOM = [0, 1, 2, 3, N, N + 1, N + 2, N + 3], ALL = Array.from({ length: 2 * N }, (_, i) => i)
/** the most the correction of a joint changes, radians a second, and how fast it gets there */
const FASTEST = 2.5, PUSH = 25
/** the most an arm turns, radians a second, the twist counted half: an arm let go by the other does not spring away, and no hand outruns the recorded ones in a turn */
const SWIFT = 2.8
/** the same with what it takes to get out of the other arm: that takes a few ticks rather than one jump */
const PARTING = 3.6
/** ticks between two searches; the correction is eased in between */
const EVERY = 2
/** radians a second at most, shoulder and elbow together, of an arm whose hand has the other elbow in it */
const HOLDING = 0.25
/** how much more an arm holds on to the pose solved for its body than while that is solved: else it creeps along the cloth to where the round forms are wrong */
const STAY = 3
/** how much more the upper arm of a hand at the chin holds on to its place on the trunk than the rest of the arm: the elbow rests in the other hand while the head moves */
const UPPER = 60
/** steps downhill in every answer for the hand under that elbow, for it to go along */
const FOLLOWS = 6
/** metres that fingers under an elbow stay more open while it moves in them than they were at rest */
const ROOMY = 0.002
/** how much the elbow asks for the middle of the palm */
const SEAT = 2
/** metres from the middle of the palm towards the fingers where the elbow sits, for them to go round it */
const INWARD = 0.03
/** metres within which the elbow pulls the palm harder the further it is */
const NEARBY = 0.01
/** what is wrong with a pose, in square millimetres, from which on it may be caught on the wrong side of something, and the steps it takes to get out */
const CAUGHT = 100, RESCUE = 8
/** metres a hand keeps from other people */
const APART = 0.09
/** the round pieces of a body that somebody else's hand could meet, metres */
export const ROUND: [string, number][] = [
  ...(['l', 'r'] as const).flatMap((s): [string, number][] => [[`upperarm_${s}`, 0.06], [`lowerarm_${s}`, 0.045], [`hand_${s}`, 0.035], [`middle_01_${s}`, 0.03], [`middle_03_${s}`, 0.015], [`thigh_${s}`, 0.1]]),
  ['spine_03', 0.15], ['spine_01', 0.14], ['pelvis', 0.15],
]
/** beside the hip, degrees: where a hand passes on its way to the back or from it */
const BESIDE = [-4, 16, -8, 28]
/** degrees further back for the second hand, which passes behind the first before it lies down on it */
const BEYOND = 25
/** metres past the middle of the back that a fingertip goes */
const ACROSS = 0.09
/** metres above the chin that the first knuckle may be */
const UNDER = 0.01
/** where the hand lies on the other upper arm, from the shoulder down */
const GRIP = 0.58
/** from where on that hand would lie over the hollow of the elbow */
const HOLLOW = 0.68
/** metres above the middle of the forearm on top up to where the hand below it is hidden */
const HIDDEN = 0.025
/** metres of loose shirt between an upper arm and the ribs */
const PRESSED = 0.025
/** the pieces of an arm before those of its hand */
const ARM = FORE.length
/** room left between the two arms, for what the round forms do not know of the skin */
const SPARE = 0.006
/** the same between a hand and the trunk, where hand and hip are each a few millimetres off */
const LIE = 0.0065
/** metres that a hand at rest is really from the cloth or skin it lies on, and the most the round forms are put right for it */
const REST = 0.0025, MOST = 0.02
/** metres that the skin of a hand and an arm give way to each other */
const GIVE = 0.001
/** metres that the hand keeps from the head, which moves under it */
const CHIN = 0.005
/** metres that the round forms of a forearm stand off its skin and the shirt gives way */
const FOREARM = 0.013
/** how much the arm on top of folded arms asks for the ribs */
const RIBS = 0.3, RAISED = 0.4
/** how much the knuckles of the hand on top of folded arms ask for the other arm */
const FLAT = 0.6
/** how much more a forearm below in folded arms keeps out of the trunk */
const LAID = 4
/** how much an arm that props the other one still asks for the trunk */
const PROP = 0.2
/** how far the fingers under an elbow are closed while its hold is chosen: judged open, a flat hand would win */
const ROUND_ELBOW = 0.4
/** degrees of shoulder, elbow and wrist to start from under an elbow, from below: out of the middle of the other arm there is no way */
const UNDER_ELBOW = [[44, 62, 46], [44, 30, 46], [36, 45, 30], [36, 30, 30]]
/** how far ahead of the shoulder the elbow on top of folded arms goes at most, of the length of the upper arm: the sine of its angle */
const AHEAD = 0.69
/** how much more one finger closes than the next, of a fist: 15 degrees in its middle joint */
const EVEN = 0.16
/** metres that the round forms of a palm under an elbow may be in that arm, and the most that palm and open fingertips are really from it, and an elbow in folded arms from the ribs */
const PRESSED_PALM = 0.015, NEAR_RIBS = 0.05, NEAR_PALM = 0.008, NEAR_TIP = 0.012
/** metres that the round forms of a hand and of the arm it holds stand off their skin */
const BONY = 0.005
/** radians the head of whoever thinks with a hand at the chin looks aside and down, and a leg goes in or out, while a body is measured, and how a back stands meanwhile: how far back, and how much of that lean it takes up */
const LOOKS = [-0.15, 0.25], NOD = 0.12, ASIDE = 0.17, STANDS = { flex: -0.07, side: 0.65 }
/** the holds that lie on the trunk: what covers it is measured in each */
const LYING = ['hip', 'behind', 'cross'] as const
const CHEST = bone('spine_03')
const SIGN = [1, -1] as const, SIDES = ['l', 'r'] as const

/** the pieces of the hand that are asked against the trunk: the ones that stick out */
const OUTER = [HAND.palm, HAND.knuckle, HAND.finger, HAND.index, HAND.middle, HAND.small, HAND.thumb, HAND.root].map((i) => ARM + i)

/** metres a hand that lies on nothing keeps from the trunk: the skin of a hip that carries is not quite where the round forms have it */
const PASSING = 0.015
/** square metres of an arm in the trunk that are left only when no way out was found */
const SUNKEN = 0.01 ** 2
/** the pieces of an arm that never go into the trunk */
const SUNK = [1, 2, 3, 4, ...OUTER]

/** metres from the trunk within which every piece of a hand is asked, not only the ones that stick out */
const CLOSE = 0.02

/** the pieces of an arm that are asked against other people */
const OTHERS = [1, 3, ARM + HAND.palm, ARM + HAND.finger, ARM + HAND.middle]

/** the pieces beyond the knuckles */
const BEYOND_KNUCKLES = [2, 3, 4, 6, 7, 8, 10, 11, 12, 13, 14, 17].map((k) => ARM + k)

/** of these the ones of the thumb, which goes between the arm on which its hand lies and the ribs, and closes round nothing */
const THUMB = [HAND.thumb, HAND.thumb + 1].map((k) => ARM + k)

/** the ends of the fingers and of the thumb */
const TIPS = [HAND.index, HAND.middle, HAND.ring, HAND.small, HAND.thumb].map((i) => ARM + i)

/** degrees that folded arms are tried from, the one on top and the one below */
const FOLDINGS = [
  [48, -4, 87, 101, -43, 4, 14, 12, 36, -6, 90, 89, -30, 20, 20, 18],
  [50, -6, 88, 100, -38, -13, 18, 14, 38, -7, 90, 85, -46, 20, 16, 23],
  [46, -4, 88, 100, -50, 1, 6, 16, 34, -5, 90, 87, -41, 0, 20, 21],
]
/** Degrees to start from, led by the recorded rests and by what the first bodies came to. The hands are ours: the recordings have no fingers. */
const START = {
  under: [36, 4, 74, 111, -10, 16, -4, 22], over: [50, 3, 84, 98, 4, 10, 8, 12],
  hip: [-21, 39, 45, 104, 8, -23, 0, 20], face: [51, 0, 34, 132, -2, 4, 0, 64], prop: [44, -10, 86, 62, -85, 46, 0, 35],
  frontUnder: [15, 6, 62, 44, 11, 8, 0, 32], frontOver: [20, 3, 64, 59, 10, 10, 4, 50],
  behindUnder: [-24, 14, 76, 90, 14, 0, 4, 22], behindOver: [-27, 8, 78, 70, 18, -4, -12, 32],
}
/** degrees more in each elbow to start from: the search goes downhill only, and the best of these is kept */
const TRIES = [[0, 0], [10, 0], [0, 10], [-10, 0], [0, -10], [10, 10]]
type Pair = [number[], number[]]
const unit = (i: number) => (i % N === N - 1 ? QUARTER : deg)
const low = (i: number) => LIMITS.arm[PARTS[i % N]][0] * unit(i), high = (i: number) => LIMITS.arm[PARTS[i % N]][1] * unit(i)
const armOf = (q: number[], at: number): Arm => ({ flex: q[at], abd: q[at + 1], rot: q[at + 2], elbow: q[at + 3], pronation: q[at + 4], wrist: q[at + 5], deviation: q[at + 6], fist: q[at + 7] / QUARTER })
const numbers = (l: Arm, r: Arm) => [l, r].flatMap((a) => PARTS.map((k) => (a[k] ?? 0) * (k === 'fist' ? QUARTER : 1)))
const touching = (progress: number) => (progress > 0.55 ? ease((progress - 0.55) / 0.45) : 0)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** What each of `DIGITS` needs on top of the fist to be this closed. */
const digits = (closed: number[], fist: number, share = 1): Arm => Object.fromEntries(DIGITS.map((d, i) => [d, share * (closed[i] - fist)]))
const dots = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0)
const least = (v: number[]) => v.reduce((a, b) => Math.min(a, b))

/** The body in one tick, and what the arms are near enough to for their skin to matter: the same during one search. */
interface Scene { trunk: Trunk; chest: Quat; hold: Hold; arms: boolean; hands: boolean; head: boolean[]; near: Ball[]; press: number[][]; lie: number[]; open: number }
/** What is wrong with a pose, in millimetres: what each arm has with the body, and the two with each other. */
interface Tried { limbs: Limb[]; own: number[][]; both: number[] }

/** Radians. Pairs by the side that lies on top: arms folded, a hand at the chin over a folded arm, hands together in front and behind. */
type Holds = { hip: Pair; face: Pair } & Record<'folded' | 'propped' | 'front' | 'behind', Record<Side, Pair>>
/** What covers the trunk under a hand that lies on it, and what the round forms have to say between the two for the hand to lie as it should. */
interface Worn { reach: Reach; lie: number }
type Gap = (world: World, side: Side) => Gaps
/** The holds in which one hand closes round the other arm: its wrist behind the back, its elbow under a chin, its upper arm in folded arms. */
const CLASPS = ['behind', 'propped', 'folded'] as const
/** How closed each of `DIGITS` is round that arm, and how far the round forms then say the fingertips are from it. */
interface Clasp { closed: number[]; tips: number[] }
/** What one body has to know once: its skin in numbers, and its arms in every hold. Plain, so that another thread can work it out. */
export interface Fit { form: Form; holds: Holds; worn?: Record<(typeof LYING)[number], Worn>; clasps?: Record<(typeof CLASPS)[number], Clasp>; grasp?: number; fore?: number; prop?: [number, number]; spare?: { cross: number; propped: number } }

export function fit(rest: Vec3[], skin: Skin): Fit {
  const form = formOf(rest, skin), first = { form, holds: new Touch({ form, holds: {} as Holds }).solve() }, covered = new Touch(first).covers(skin)
  let known: Fit & Pick<Required<Fit>, 'worn'> = { form, holds: new Touch({ ...first, worn: covered }).nearer(), worn: covered }
  const gap = measured(skin)
  // a hand put right may come to lie on another part of itself
  for (let i = 0; i < 3; i++) {
    const worn = new Touch(known).lying(gap)
    known = { form, holds: new Touch({ ...known, worn }).nearer(), worn }
  }
  known = { ...known, worn: new Touch(known).lying(gap, ['behind']) }
  // closing the fingers lifts the hand, and laying it down again moves them
  for (let i = 0; i < 3; i++) {
    known = { ...known, holds: new Touch(known).closed(gap) }
    known = { ...known, worn: new Touch(known).lying(gap, ['hip']) }
  }
  const arm = measured(skin, 'arm')
  known = { ...known, ...new Touch(known).folding(arm) }
  // how the forearm below lies on the cloth moves the hand on top, and that the forearm
  const forearm = measured(skin, 'trunk', FOREARMS)
  for (let i = 0; i < 3; i++) {
    known = { ...known, fore: new Touch(known).resting(forearm), worn: new Touch(known).lying(gap, ['cross']) }
    known = { ...known, ...new Touch(known).folding(arm, [[...known.holds.folded.l[0], ...known.holds.folded.l[1]]], 12, 1) }
    known = { ...known, spare: new Touch(known).giving(arm, 'cross') }
  }
  for (let i = 0; i < 3; i++) {
    known = { ...known, holds: new Touch(known).propping(arm, measured(skin, 'arm', FOREARMS)) }
    known = { ...known, prop: new Touch(known).pressing(forearm), spare: new Touch(known).giving(arm, 'propped') }
  }
  // a hand that holds the other arm closes round it last, digit by digit
  const done = new Touch(known)
  return { ...known, clasps: { behind: done.clasped('behind', arm), propped: done.clasped('propped', arm), folded: done.clasped('folded', arm) } }
}

export class Touch {
  private readonly shape: Shape
  private readonly holds: Holds
  private readonly worn: Fit['worn']
  private readonly clasps: Fit['clasps']
  /** metres that the round forms say are left under the palm in folded arms when it lies on the other arm */
  private readonly grasp: number
  /** metres that the round forms of the lower forearm in folded arms may be in the shirt it rests on */
  private readonly fore: number
  /** metres that those of the arm at the chin and of the one under it stay off the shirt, for neither to be in it */
  private readonly prop: [number, number]
  /** metres more that the round forms of the hand below in folded arms and of the one under an elbow stay off the other arm, for the skin of both to give way no more than skin does */
  private readonly spare: { cross: number; propped: number }
  private tick = 0
  private kept: number[] = new Array(2 * N).fill(0)
  private found: number[] = new Array(2 * N).fill(0)
  private pace: number[] = new Array(2 * N).fill(0)

  constructor({ form, holds, worn, clasps, grasp = -PRESSED_PALM / 2, fore = FOREARM, prop = [0, 0], spare = { cross: 0, propped: 0 } }: Fit) {
    this.shape = new Shape(form)
    this.holds = holds
    this.worn = worn
    this.clasps = clasps
    this.grasp = grasp
    this.fore = fore
    this.prop = prop
    this.spare = spare
  }

  /** Every hold of this body, standing. */
  solve(): Holds {
    const { rest } = this.shape.form, world: World = { position: rest, rotation: rest.map(() => IDENTITY) }
    const pose = (l: number[], r: number[], left: Way, right?: Way): Pair => {
      const hold: Hold = { l: { ...free(), [left]: 1 }, r: right ? { ...free(), [right]: 1 } : free(), over: 'l' }
      const [{ q }] = TRIES.map((by) => {
        const start = [...l, ...r].map((v, i) => (v + (i % N === 3 ? by[i < N ? 0 : 1] : 0)) * deg)
        return this.settle(this.scene(world, start, hold), start, start, ALL, 30, 0.35)
      }).sort((a, b) => a.cost - b.cost)
      return [q.slice(0, N), q.slice(N)]
    }
    const pair = (l: number[], r: number[], left: Way, right: Way): Record<Side, Pair> => {
      const [a, b] = pose(l, r, left, right)
      return { l: [a, b], r: [b, a] }
    }
    const hip = pose(START.hip, START.hip, 'hip', 'hip'), [face] = pose(START.face, [0, 12, 30, 20, 0, 0, 0, 20], 'face')
    const prop = START.prop.map((v) => v * deg)
    return {
      hip: [hip[0], hip[0]],
      face: [face, face],
      folded: pair(START.over, START.under, 'cross', 'cross'),
      // the hand at the chin lies there as it does alone, and the other arm is laid under it later
      propped: { l: [face, prop], r: [prop, face] },
      front: pair(START.frontOver, START.frontUnder, 'front', 'front'),
      behind: pair(START.behindOver, START.behindUnder, 'behind', 'behind'),
    }
  }

  private pairOf(way: (typeof LYING)[number] | 'propped'): { q: number[]; hold: Hold } {
    const { hip, folded, behind, propped } = this.holds, [l, r] = { hip, behind: behind.l, cross: folded.l, propped: propped.l }[way], [left, right] = way === 'propped' ? ['face', 'cross'] : [way, way]
    return { q: [...l, ...r], hold: { l: { ...free(), [left]: 1 }, r: { ...free(), [right]: 1 }, over: 'l' } }
  }

  /** Standing on either leg in a hold on the trunk, with the arms gone along; with the hands on the hips, whose bones they feel most, on both too. With a hand at the chin, looking about as people then do. */
  private standing(way: (typeof LYING)[number] | 'propped', leans = { hip: [-ASIDE, 0, ASIDE], behind: [-ASIDE, ASIDE], cross: [-ASIDE, ASIDE], propped: LOOKS }[way]): { world: World; q: number[]; hold: Hold; stand(q: number[], digits?: Arm, of?: number): World }[] {
    const { rest } = this.shape.form, { q: from, hold } = this.pairOf(way)
    return leans.map((by) => {
      const [lean, look] = way === 'propped' ? [0, { flex: NOD / 2, twist: by / 2 }] : [by, {}]
      const stand = (q: number[], digits: Arm = {}, of = 1) => forward(rest, { rotations: learnedRotations({ spine: { flex: STANDS.flex, side: -STANDS.side * lean }, neck: look, head: look, l: { arm: { ...armOf(q, 0), ...(of ? {} : digits) }, leg: { abd: lean } }, r: { arm: { ...armOf(q, N), ...(of ? digits : {}) }, leg: { abd: -lean } } }, trunkRotation), translation: [0, 0, 0] })
      const q = way === 'propped' ? this.lived(this.scene(stand(from), from, hold), from, ALL) : this.lived(this.scene(stand(from), from, hold), from, ROOM, STAY)
      return { world: stand(q), q, hold, stand }
    })
  }

  /** A pose as it is lived in: with what `free` does to it in the end. */
  private lived(scene: Scene, wish: number[], joints: number[], stay = 1): number[] {
    return this.part(scene, this.clear(scene, this.settle(scene, wish, wish, joints, 8, stay).q))
  }

  /** What covers the trunk in each hold on it: cloth goes with the arms and the hips. */
  covers(skin: Skin): Record<(typeof LYING)[number], Worn> {
    const worn = (way: (typeof LYING)[number]) => {
      return { reach: this.shape.reachIn(skin, this.standing(way).map((s) => s.world)), lie: LIE }
    }
    return { hip: worn('hip'), behind: worn('behind'), cross: worn('cross') }
  }

  /** The same, put right by how far the hands really are. */
  lying(gap: Gap, ways: readonly (typeof LYING)[number][] = LYING): Record<(typeof LYING)[number], Worn> {
    const right = (way: (typeof LYING)[number]): Worn => {
      // of two hands on each other, the one below lies on the trunk
      const i = way === 'hip' ? 0 : 1, off = this.standing(way).map(({ world, q, hold }) => {
        const scene = this.scene(world, q, hold), said = least(this.limb(scene, q, i).balls.slice(ARM).map((b) => this.shape.fromTrunk(scene.trunk, b.at) - b.radius))
        return clamp(said + REST - gap(world, SIDES[i]).hand, -MOST, MOST)
      })
      return { ...this.worn![way], lie: off.reduce((a, b) => a + b) / off.length }
    }
    return { ...this.worn!, ...Object.fromEntries(ways.map((way) => [way, right(way)])) }
  }

  /** How deep the round forms of the lower forearm go when it really rests on the shirt. */
  resting(gap: Gap): number {
    return clamp(this.fore + Math.min(...this.standing('cross').map(({ world }) => gap(world, 'r').hand)) - REST, 0, 2 * FOREARM)
  }

  /** The same of both arms with a hand at the chin, which need not touch the shirt, only stay out of it. */
  pressing(gap: Gap): [number, number] {
    const worlds = this.standing('propped').map((s) => s.world), [l, r] = SIDES.map((side, i) => clamp(this.prop[i] - Math.min(0, ...worlds.map((w) => gap(w, side).hand - SOFT)), 0, 3 * FOREARM))
    return [l, r]
  }

  /** How much further the hand below has to stay off the other arm in a hold. */
  giving(gap: Gap, way: 'cross' | 'propped'): { cross: number; propped: number } {
    const real = Math.min(...this.standing(way).map(({ world }) => gap(world, 'r')[way === 'cross' ? 'hand' : 'palm']))
    return { ...this.spare, [way]: clamp(this.spare[way] - real - GIVE, 0, MOST) }
  }

  /** The hand on the hip with its fingers closed until each end really lies on the cloth: the round forms do not know how it falls there. */
  closed(gap: Gap): Holds {
    const [{ q: from, stand }] = this.standing('hip', [0]), off = (q: number[]) => gap(stand(q), 'l').ends.slice(1).map((g) => (g - TOUCH) * 1000)
    let more = 0
    for (let round = 0; round < 3; round++) {
      const bent = (by: number) => from.map((v, k) => (k === FIST ? clamp(v + by, low(k), high(k)) : v)), e = off(bent(more)), slope = off(bent(more + 2 * deg)).map((v, k) => (v - e[k]) / (2 * deg))
      more -= clamp(dots(slope, e) / (dots(slope, slope) + 1), -8 * deg, 8 * deg)
    }
    const hip = this.holds.hip[0].map((v, k) => (k === FIST ? clamp(v + more, low(k), high(k)) : v))
    return { ...this.holds, hip: [hip, hip] }
  }

  /** Folded arms, by how the hand on top really lies on the other arm and how near its elbow comes to the ribs, asked of the pose they live in. */
  folding(gap: Gap, starts = FOLDINGS.map((v) => v.map((v) => v * deg)), rounds = 24, turns = 4): { holds: Holds; grasp: number } {
    const stands = this.standing('cross'), off = (v: number, most: number) => Math.max(0, -SOFT - v, v - most), { form } = this.shape
    const tried = (from: number[], grasp: number, rounds: number) => {
      const touch = new Touch({ form, holds: this.holds, worn: this.worn, grasp, fore: this.fore, prop: this.prop, spare: this.spare }), [{ world, hold }] = stands, { q } = touch.descend(touch.scene(world, from, hold), from, from, ALL, rounds, 0.35, false, 9)
      const seen = stands.map(({ world, hold, stand }) => {
        const scene = touch.scene(world, q, hold), lives = touch.lived(scene, q, ROOM, STAY), limbs = [0, 1].map((i) => touch.limb(scene, lives, i)), { hand, palm, quarters, ends } = gap(stand(lives, digits(DIGITS.map(() => 0), q[FIST] / QUARTER), 0), 'l')
        const [top, below] = limbs.map(({ balls }) => FORE.map((_, k) => this.shape.fromTrunk(scene.trunk, balls[k].at) - balls[k].radius))
        return { palm: Math.min(palm, hand + SOFT), sum: off(palm, NEAR_PALM) + quarters.reduce((s, v) => s + off(v, NEAR_PALM), 0) + 6 * Math.max(0, -SOFT - hand) + ends.slice(1).reduce((s, v) => s + off(v, NEAR_TIP), 0) + Math.max(0, top[0] - NEAR_RIBS) + 2 * Math.max(0, below[2]) + 6 * this.shown(limbs[0], limbs[1]) + 0.2 * Math.max(0, this.ahead(scene.trunk, limbs[0]) - AHEAD) + 0.4 * Math.max(0, this.down(limbs[0], limbs[1]) - HOLLOW) }
      })
      const sum = seen.reduce((s, v) => s + v.sum, 0), palm = seen.reduce((s, v) => s + v.palm, 0) / seen.length
      return { sum, q, palm, grasp }
    }
    const better = <T extends { sum: number }>(all: T[]) => all.reduce((a, b) => (b.sum < a.sum ? b : a))
    let best = better(starts.map((v) => tried(v, this.grasp, rounds))), next = best
    // the palm moved by as much as it really is too far
    for (let i = 0; i < turns; i++) {
      next = tried(next.q, clamp(next.grasp + REST - next.palm, -0.05, 2 * MOST), 12)
      best = better([best, next])
    }
    const a = best.q.slice(0, N), b = best.q.slice(N)
    return { holds: { ...this.holds, folded: { l: [a, b], r: [b, a] } }, grasp: best.grasp }
  }

  /** How far down the upper arm of one the hand of the other lies, from the shoulder to the elbow. */
  private down({ balls }: Limb, { elbow, shoulder }: Limb): number {
    const arm = less(elbow, shoulder)
    return dot(less(balls[ARM].at, shoulder), arm) / dot(arm, arm)
  }

  /** How far ahead of the shoulder an elbow is, of the length of the upper arm. */
  private ahead(trunk: Trunk, { elbow, shoulder }: Limb): number {
    return (this.shape.atRest(trunk, elbow)[2] - this.shape.atRest(trunk, shoulder)[2]) / long(less(elbow, shoulder))
  }

  /** Metres that the hand below looks out over or under the forearm on top. */
  private shown(a: Limb, b: Limb): number {
    return Math.max(0, ...OUTER.map((k) => Math.abs(above(a, b.balls[k])) + b.balls[k].radius - HIDDEN - 0.01))
  }

  /** The hand under an elbow, by how it really lies there while the head looks to either side: palm near, half-closed fingers at the arm but not in it. */
  propping(gap: Gap, forearm: Gap): Holds {
    const stands = this.standing('propped'), [l] = this.holds.propped.l, own = ALL.slice(N), off = (v: number, most: number) => Math.max(0, -SOFT - v, v - most)
    let best = { off: Infinity, r: this.holds.propped.l[1] }
    for (const [flex, elbow, wrist] of UNDER_ELBOW) {
      const [{ world, q, hold }] = stands, from = [...q.slice(0, N), ...START.prop.map((v, k) => ({ 0: flex, 3: elbow, [WRIST]: wrist })[k] ?? v).map((v) => v * deg)]
      const r = this.settle(this.scene(world, from, hold), from, from, own, 20, 0.35).q.slice(N)
      const offs = stands.map(({ world, q, hold, stand }) => {
        const wish = [...q.slice(0, N), ...r], posed = stand(this.lived(this.scene(world, wish, hold), wish, own), digits(DIGITS.map(() => ROUND_ELBOW), wish[N + FIST] / QUARTER)), { hand, palm, ends } = gap(posed, 'r')
        return SIDES.reduce((s, side) => s + Math.max(0, -SOFT - forearm(posed, side).hand), 0) + 2 * Math.max(0, -SOFT - hand) + off(palm, NEAR_PALM) + ends.slice(1).reduce((s, v) => s + off(v, NEAR_TIP), 0)
      })
      const sum = offs.reduce((a, b) => a + b)
      if (sum < best.off) best = { off: sum, r }
    }
    return { ...this.holds, propped: { l: [l, best.r], r: [best.r, l] } }
  }

  /** The digits of a hand that holds the other arm, each closed until its end lies on that arm. */
  clasped(way: (typeof CLASPS)[number], gap: Gap): Clasp {
    const i = way === 'folded' ? 0 : 1, stands = way === 'propped' ? this.standing(way) : this.standing(way === 'folded' ? 'cross' : way, [0]), least = (of: number[][]) => of[0].map((_, i) => Math.min(...of.map((v) => v[i])))
    const at = (closed: number[]) => {
      const gaps = stands.map(({ q, stand }) => gap(stand(q, digits(closed, q[i * N + FIST] / QUARTER), i), SIDES[i]))
      return { ends: least(gaps.map((g) => g.ends)), middles: least(gaps.map((g) => g.middles)) }
    }
    // each finger closes until it meets the arm, found by halves; the thumb, which starts beside it, to where it is nearest
    let open = DIGITS.map(() => 0), shut = DIGITS.map(() => ROUND_WRIST), near = Infinity, thumb = 0
    const met = DIGITS.map((_, k) => !k)
    for (let round = 0; round < 7; round++) {
      const span = ROUND_WRIST / 2 ** Math.max(1, round - 2), closed = open.map((v, k) => (k ? (v + shut[k]) / 2 : clamp(round < 4 ? (round * ROUND_WRIST) / 3 : thumb + (round % 2 ? span : -span) / 2, i ? 0 : LOOSE, ROUND_WRIST))), { ends, middles } = at(closed), off = Math.abs(ends[0] - TOUCH) + Math.max(0, -SOFT - middles[0])
      if (off < near) (near = off), (thumb = closed[0])
      const meets = closed.map((_, k) => ends[k] < TOUCH || middles[k] < -SOFT)
      meets.forEach((m, k) => m && (met[k] = true))
      open = open.map((v, k) => (meets[k] ? v : closed[k]))
      shut = shut.map((v, k) => (meets[k] ? closed[k] : v))
    }
    const closed = [thumb, ...open.slice(1)], others = closed.filter((_, i) => i && met[i]), loose = others.length ? others.reduce((x, y) => x + y) / others.length + EVEN / 2 : LOOSE
    // no finger bends alone: one that would have to stays short of the arm, and one that passes the arm by goes with the others
    let even = closed.map((v, i) => (met[i] ? v : loose))
    for (const by of [1, -1]) for (let i = by > 0 ? 2 : 3; i > 0 && i < 5; i += by) even[i] = Math.min(even[i], even[i - by] + EVEN)
    if (way === 'folded') {
      // side by side on an arm, each bends a little more or less than the next, as far as the first of them that meets it
      const lines = Array.from({ length: 9 }, (_, i) => EVEN * (i / 4 - 1)).map((by) => ({ by, from: Math.min(...even.slice(1).map((v, i) => v - by * (i - 1.5))) })), { by, from } = lines.reduce((a, b) => (b.from > a.from ? b : a))
      even = even.map((v, i) => (i ? clamp(from + by * (i - 2.5), 0, 1) : v))
    }
    const tips = least(stands.map(({ world, q, hold }) => { const scene = this.scene(world, q, hold); return this.tips(this.limb(scene, q, i), this.limb(scene, q, 1 - i)) }))
    return { closed: even, tips }
  }

  /** Metres from each fingertip of one arm to the skin of the other. */
  private tips({ balls }: Limb, other: Limb): number[] {
    return TIPS.slice(0, 4).map((k) => Math.min(this.shape.fromArm(other, balls[k].at), this.shape.fromHand(other, balls[k].at)) - balls[k].radius)
  }

  /** The digits of an arm that holds the other one: they follow it as it moves in the hand. */
  private clasping(scene: Scene, q: number[], i: number): Arm {
    const { hold } = scene, own = hold[SIDES[i]], other = hold[SIDES[1 - i]], behind = hold.over === SIDES[i] ? 0 : touching(own.behind) * touching(other.behind), propped = touching(own.cross) * touching(other.face)
    const folded = hold.over === SIDES[i] ? touching(own.cross) * touching(other.cross) : 0, share = Math.max(behind, propped, folded)
    const clasp = this.clasps?.[share === behind ? 'behind' : share === propped ? 'propped' : 'folded']
    if (!clasp || !share) return {}
    const tips = this.tips(this.limb(scene, q, i), this.limb(scene, q, 1 - i)), closed = clasp.closed.map((v, d) => v + (d ? clamp((tips[d - 1] - clasp.tips[d - 1] - ROOMY * propped) / TRAVEL, -0.3, 0.03) : 0))
    return digits(closed, q[i * N + FIST] / QUARTER, share)
  }

  /** What the round forms have to say between trunk and hand. */
  private lie(hold: Hold, i: number): number {
    const own = hold[SIDES[i]], top = hold.over === SIDES[i]
    return LYING.reduce((sum, way) => sum + (this.worn && (way === 'hip' || !top) ? ease(own[way]) * (this.worn[way].lie - LIE) : 0), LIE)
  }

  /** The holds on the trunk once more, from where they are. */
  nearer(): Holds {
    const { rest } = this.shape.form, world: World = { position: rest, rotation: rest.map(() => IDENTITY) }
    const [hip, behind, folded] = LYING.map((way): Pair => {
      const { q: from, hold } = this.pairOf(way), { q } = this.settle(this.scene(world, from, hold), from, from, ALL, 12, 0.35)
      return [q.slice(0, N), q.slice(N)]
    })
    return { ...this.holds, hip: [hip[0], hip[0]], folded: { l: folded, r: [folded[1], folded[0]] }, behind: { l: behind, r: [behind[1], behind[0]] } }
  }

  /** what somebody else's arms were moved by in the tick before */
  private moved: number[] = new Array(2 * N).fill(0)
  /** the arms of the tick before */
  private last?: number[]

  /** The arms were somebody else's for a while: nothing is left of the last correction. */
  forget(): void {
    this.kept.fill(0)
    this.found = this.kept.map(() => 0)
    this.pace.fill(0)
    this.last = undefined
  }

  private scene(world: World, q: number[], hold: Hold, near: Ball[] = []): Scene {
    const { worn } = this, held = worn ? LYING.flatMap((way) => { const share = ease(Math.max(hold.l[way], hold.r[way])); return share ? [{ reach: worn[way].reach, share, mirrored: hold.over === 'r' }] : [] }) : []
    const scene: Scene = { trunk: this.shape.covered(this.shape.trunkOf(world), held), chest: world.rotation[CHEST], hold, arms: true, hands: true, head: [q[3] > 55 * deg, q[N + 3] > 55 * deg], near, press: [[], []], lie: [0, 1].map((i) => this.lie(hold, i)), open: 0 }
    const [a, b] = [this.limb(scene, q, 0), this.limb(scene, q, 1)]
    scene.press = [a, b].map(({ balls }) => balls.flatMap((ball, k) => (k >= ARM && !OUTER.includes(k) && this.shape.fromTrunk(scene.trunk, ball.at) - ball.radius < CLOSE ? [k] : [])))
    scene.hands = long(less(a.wrist, b.wrist)) < 0.34
    scene.arms = scene.hands || least([...this.shape.forearms(a, b), ...this.shape.forearms(b, a)]) < 0.15
    return scene
  }

  private limb({ trunk, chest }: Scene, q: number[], i: number): Limb {
    return this.shape.limb(trunk, chest, q, i * N, SIGN[i])
  }

  /** Metres between the skins of the two arms at every place that could touch, less than nothing inside. */
  private apart(scene: Scene, limbs: Limb[]): number[] {
    const out: number[] = [], { shape } = this
    if (!scene.arms) return out
    const { l, r } = scene.hold, behind = BONY * touching(l.behind) * touching(r.behind)
    for (const i of [0, 1]) {
      const other = limbs[1 - i], prop = touching(scene.hold[SIDES[i]].cross) * touching(scene.hold[SIDES[1 - i]].face), folded = scene.hold.over === SIDES[i] ? touching(l.cross) * touching(r.cross) : 0, bony = Math.max(behind, PRESSED_PALM * prop, Math.max(PRESSED_PALM, BONY - this.grasp) * folded) - this.spare.propped * prop - (scene.hold.over === SIDES[i] ? 0 : this.spare.cross * touching(l.cross) * touching(r.cross))
      for (let k = scene.hands ? 0 : ARM; k < limbs[i].balls.length; k++) {
        const { at, radius } = limbs[i].balls[k]
        // round an elbow or an upper arm the digits close by themselves in the end
        out.push(shape.fromArm(other, at, scene.open) - radius + (k < ARM ? 0 : THUMB.includes(k) ? bony * (1 - folded) : bony) + (BEYOND_KNUCKLES.includes(k) ? Math.max(prop, THUMB.includes(k) ? 0 : folded) : 0))
      }
      out.push(...shape.forearms(limbs[i], other))
    }
    if (scene.hands) for (let a = ARM; a < limbs[0].balls.length; a++) {
      const { at, radius } = limbs[0].balls[a]
      out.push(shape.fromHand(limbs[1], at) - radius - SPARE + behind)
    }
    return out
  }

  /** Metres that the round forms of the lower forearm in folded arms may be in the shirt it rests on. */
  private rests(hold: Hold, i: number): number {
    const own = hold[SIDES[i]], other = hold[SIDES[1 - i]]
    return touching(own.cross) * ((hold.over === SIDES[i] ? 0 : this.fore * touching(other.cross)) - this.prop[1] * touching(other.face)) - this.prop[0] * touching(own.face)
  }

  /** What an arm has with trunk and head. */
  private body(scene: Scene, limb: Limb, i: number): number[] {
    const { shape } = this, { trunk, hold } = scene, own = hold[SIDES[i]], other = hold[SIDES[1 - i]], { balls } = limb, out: number[] = []
    const push = (gap: number, weight = 1) => out.push(gap * 1000 * weight)
    const gap = (k: number) => shape.fromTrunk(trunk, balls[k].at) - balls[k].radius * (k ? 0.95 : 0.6)
    const rests = this.rests(hold, i), fore = FORE.map((_, k) => gap(k) + (k ? rests : 0)), lie = scene.lie[i], hand = OUTER.map((k) => gap(k) - lie)
    // the forearm below in folded arms rests on the trunk and does not sink into it to bring its hand there
    const laid = hold.over === SIDES[i] ? 1 : 1 + (LAID - 1) * touching(own.cross) * touching(other.cross)
    for (const g of fore) push(Math.min(0, g), laid)
    for (const g of hand) push(Math.min(0, g))
    const press = scene.press[i].map((k) => gap(k) - lie)
    for (const g of press) push(Math.min(0, g))
    // the upper arm rests against the ribs, soft on soft, and presses a loose shirt flat between them
    push(Math.min(0, shape.fromTrunk(trunk, along(limb.shoulder, limb.elbow, 0.6)) - balls[0].radius * 0.7 + PRESSED))
    if (scene.head[i]) for (let k = ARM - 1; k < balls.length; k++) push(Math.min(0, shape.fromHead(trunk, balls[k].at) - balls[k].radius - CHIN))
    for (const other of scene.near) for (const k of OTHERS) push(Math.min(0, long(less(balls[k].at, other.at)) - balls[k].radius - other.radius - APART))
    const near = clamp(least([...hand, ...press]), -0.02, 0.15), palm = clamp(hand[0], 0, 0.15)
    const hip = touching(own.hip), cross = touching(own.cross), behind = touching(own.behind), over = hold.over === SIDES[i]
    if (hip) {
      push(near, 2 * hip)
      for (const k of [0, 2, 5]) push(clamp(hand[k], 0, 0.15), 0.25 * hip)
      for (const k of TIPS.slice(0, 4)) push(gap(k), 0.2 * hip)
      push(shape.atRest(trunk, balls[ARM].at)[1] - shape.form.waist, 0.15 * hip)
    }
    // folded on top, an arm lies on the other one, and a hand under an elbow on that; else it lies on the trunk
    const propping = touching(other.face), under = cross * (1 - (over ? touching(other.cross) : 0)) * mix(1, PROP, propping)
    if (under) {
      push(clamp(fore[3], 0, 0.15), 0.5 * under)
      for (const k of [1, 2]) push(clamp(fore[k], 0, 0.15), 0.6 * under * (1 - propping))
      push(near, 2.5 * under * (1 - propping))
      push(palm, 0.5 * under * (1 - propping))
    }
    // and its elbow comes in to the ribs all the same
    const top = over ? cross * touching(other.cross) : 0
    if (top) for (const k of [0, 1]) push(clamp(fore[k], 0, 0.15), RIBS * top)
    if (top) push(Math.max(0, this.ahead(trunk, limb) - AHEAD), RAISED * top)
    // seen from ahead, no fingertip looks out on the other side
    if (behind) push(Math.max(0, -limb.sign * shape.atRest(trunk, balls[ARM + HAND.middle].at)[0] - ACROSS), 0.6 * behind)
    const back = behind * (over ? 1 - touching(other.behind) : 1)
    if (back) push(near, 2 * back)
    if (own.face) {
      const finger = balls[ARM + HAND.finger]
      push(long(less(finger.at, shape.chinAt(trunk, finger.radius))), touching(own.face))
      // the hand stays under the mouth
      for (const k of [HAND.knuckle, HAND.palm]) push(Math.max(0, shape.overChin(trunk, balls[ARM + k].at) - UNDER), 0.8 * touching(own.face))
    }
    return out
  }

  /** What the two arms have with each other. */
  private between(scene: Scene, limbs: Limb[]): number[] {
    const { shape } = this, { l, r, over } = scene.hold, top = over === 'l' ? 0 : 1, a = limbs[top], b = limbs[1 - top]
    const firm = 1500 * (1 + touching(l.cross) * touching(r.face) + touching(r.cross) * touching(l.face)), out = this.apart(scene, limbs).map((gap) => Math.min(0, gap - SPARE) * firm), push = (gap: number, weight: number) => out.push(gap * 1000 * weight)
    const folded = touching(l.cross) * touching(r.cross)
    // palm turned to something, and on it with the fingertips
    const grip = ({ balls, hand, wrist, sign }: Limb, to: Vec3, from: (p: Vec3) => number, share: number, turned = 0.03, off = SPARE, firmly = 0.6) => {
      const way = less(to, balls[ARM].at)
      push(1 - dot(less(hand.out([-sign, 0, 0]), wrist), way) / long(way), turned * share)
      push(from(balls[ARM].at) - balls[ARM].radius - off, firmly * share)
      for (const k of TIPS) push(from(balls[k].at) - balls[k].radius - SPARE, 0.35 * share)
    }
    if (folded) {
      // the hand on top holds the other upper arm, the one below goes in between that arm and the ribs
      const way = less(b.elbow, b.shoulder)
      push(dot(less(a.balls[ARM].at, along(b.shoulder, b.elbow, GRIP)), way) / long(way), 0.5 * folded)
      // the hand below goes behind the middle of the forearm on top, and as little as may be of it looks out over that or under it
      for (const k of [ARM - 1, ...OUTER]) {
        const { radius } = b.balls[k], over = above(a, b.balls[k])
        if (k === ARM) push(over, 0.5 * folded)
        push(Math.max(0, over + radius - HIDDEN), folded)
        if (k >= ARM) push(Math.max(0, radius - over - HIDDEN - 0.01), 0.8 * folded)
      }
      grip(a, along(b.shoulder, b.elbow, GRIP), (p) => shape.fromArm(b, p), folded, 0.35, this.grasp, 1.2)
      // the palm lies on it from the index to the little finger, not on its edge
      for (const k of [HAND.knuckle, HAND.little]) push(shape.fromArm(b, a.balls[ARM + k].at) - a.balls[ARM + k].radius - this.grasp, FLAT * folded)
      push(Math.max(0, shape.fromUpper(a, b.balls[ARM].at) - b.balls[ARM].radius - SPARE), 0.4 * folded)
      push(shape.forearms(a, b)[1], 0.7 * folded)
    }
    for (const i of [0, 1]) {
      const prop = touching(scene.hold[SIDES[i]].cross) * touching(scene.hold[SIDES[1 - i]].face), { elbow, shoulder, wrist, point } = limbs[1 - i], palm = limbs[i].balls[ARM]
      if (!prop) continue
      // the point of the elbow sits in the palm, with the fingers round it
      const down = less(along(elbow, shoulder, -1 / long(less(shoulder, elbow))), along(elbow, wrist, 1 / long(less(wrist, elbow)))), seat = along(elbow, [elbow[0] + down[0], elbow[1] + down[1], elbow[2] + down[2]], (point + palm.radius - PRESSED_PALM / 2 + this.spare.propped) / long(down))
      // from far away it pulls no harder than from near by: else it pulls the arms into each other where they cannot reach
      const { hand, sign } = limbs[i], fingers = less(hand.out([0, -1, 0]), limbs[i].wrist), off = less(along(palm.at, [palm.at[0] + fingers[0], palm.at[1] + fingers[1], palm.at[2] + fingers[2]], INWARD), seat), far = long(off), pull = far > 1e-6 ? Math.sqrt(2 * (Math.hypot(1, far / NEARBY) - 1)) * (NEARBY / far) : 1
      off.forEach((d) => push(d, SEAT * prop * pull))
      // the hand goes across under the elbow, out of the side of the body
      const out = less(shoulder, limbs[i].shoulder), up = less(elbow, palm.at)
      push(1 - dot(fingers, out) / long(out), 0.08 * prop)
      push(1 - dot(less(hand.out([-sign, 0, 0]), limbs[i].wrist), up) / long(up), 0.1 * prop)
    }
    const front = touching(l.front) * touching(r.front), behind = touching(l.behind) * touching(r.behind)
    // hanging joined, the hands come to where the trousers close
    if (front) push(shape.atRest(scene.trunk, b.balls[ARM].at)[1] - shape.form.waist + 0.14, 0.12 * front)
    // in front the hand on top holds the other wrist, behind the one next to the body does
    for (const [limb, held, share, firmly] of [[a, b, front, 0.6], [b, a, behind, 3]] as const) {
      if (!share) continue
      const wrist = held.balls[ARM - 1], palm = limb.balls[ARM]
      push(Math.max(0, long(less(palm.at, wrist.at)) - palm.radius - wrist.radius), firmly * share)
      grip(limb, wrist.at, (p) => Math.min(shape.fromArm(held, p), shape.fromHand(held, p)), share)
    }
    return out
  }

  /** `moved`: only this arm is another one than in `before`. */
  private look(scene: Scene, q: number[], before?: Tried, moved?: number): Tried {
    const limbs = [0, 1].map((i) => (before && i !== moved ? before.limbs[i] : this.limb(scene, q, i)))
    return { limbs, own: limbs.map((limb, i) => (before && i !== moved ? before.own[i] : this.body(scene, limb, i))), both: this.between(scene, limbs) }
  }

  /** A few steps downhill over the joints that may move, `stay` being how much the pose holds on to the wish. */
  private settle(scene: Scene, wish: number[], start: number[], given: number[], rounds: number, stay = 1) {
    // it stays as closed as it is: open fingers under a chin look affected
    const joints = given.filter((i) => i % N !== FIST || !scene.hold[SIDES[i < N ? 0 : 1]].face)
    // a hand at the chin goes with the head alone, and the arm that props it comes after, with shoulder and elbow only once its pose is known
    const { l, r } = scene.hold, first = l.face && r.cross ? 0 : r.face && l.cross ? 1 : -1
    if (first < 0) return this.descend(scene, wish, start, joints, rounds, stay)
    const known = stay >= 1, of = (arm: number) => joints.filter((i) => (i < N ? 0 : 1) === arm), { q } = this.descend(scene, wish, start, of(first), rounds, stay, true)
    return this.descend(scene, wish, q, of(1 - first).filter((i) => (known ? ROOM.includes(i) : i % N <= WRIST)), known ? Math.max(rounds, FOLLOWS) : rounds, known ? STAY : stay, false, known ? 8 : 9)
  }

  /** `alone`: without a thought for the other arm; `most`: how often a step is made shorter before it is given up. */
  private descend(scene: Scene, wish: number[], start: number[], joints: number[], rounds: number, stay: number, alone = false, most = 3) {
    const firm = (i: number) => KEEP[i % N] * stay * (alone && stay >= 1 && i % N < 2 ? UPPER : 1), keep = (q: number[], i: number) => ((q[i] - wish[i]) / deg) * firm(i)
    const errors = ({ own, both }: Tried) => (alone ? own.flat() : [...own[0], ...own[1], ...both])
    const weigh = (q: number[]) => {
      const t = this.look(scene, q), e = errors(t)
      return { t, e, cost: e.reduce((s, v) => s + v * v, 0) + joints.reduce((s, i) => s + keep(q, i) ** 2, 0) }
    }
    let q = start, now = weigh(q), damp = 0.5
    for (let round = 0; round < rounds && now.cost > 1e-4; round++) {
      const { t, e } = now
      const J = joints.map((i) => {
        const near = [...q], arm = i < N ? 0 : 1
        near[i] += 0.3 * deg
        const other = this.look(scene, near, t, arm)
        return errors(other).map((v, k) => (v - e[k]) / 0.3)
      })
      // what is far from touching does not change and is left out
      const live = e.flatMap((v, k) => (v || J.some((row) => row[k]) ? [k] : []))
      const hold = joints.map(firm)
      const g = J.map((row, i) => live.reduce((s, k) => s + row[k] * e[k], 0) + hold[i] * keep(q, joints[i]))
      const A = J.map((x, i) => J.map((y, j) => live.reduce((s, k) => s + x[k] * y[k], 0) + (i === j ? hold[i] ** 2 : 0)))
      // a step that leads up is tried again, shorter: that is cheap beside looking round for the slope
      let gain = 0
      for (let tries = 0; tries < most && !gain; tries++, damp *= gain ? 0.4 : 6) {
        const step = linear(A.map((row, i) => row.map((v, j) => (i === j ? v + damp : v))), g), next = [...q]
        joints.forEach((i, k) => (next[i] = clamp(q[i] - clamp(step[k], -12, 12) * deg, low(i), high(i))))
        const then = weigh(next)
        if (then.cost >= now.cost) continue
        gain = 1 - then.cost / now.cost
        ;(q = next), (now = then)
      }
      if (gain < (most > 3 ? 1e-6 : 1e-3)) break
    }
    return { q, cost: now.cost }
  }

  /** The recorded arms on their way to and from the holds of this body. */
  private wish(own: number[], hold: Hold): number[] {
    const { folded, hip, face, propped, front, behind } = this.holds
    return own.map((v, i) => {
      const s = i < N ? 0 : 1, side = SIDES[s], away = SIDES[1 - s], k = i % N, me = hold[side], other = hold[away], over = hold.over === side
      // on top, the hand goes out ahead before it turns in over the other arm
      const share = WAYS.map((w) => ease(over && k === 2 && w === 'cross' ? (me[w] - 0.25) / 0.75 : me[w])), sum = share.reduce((a, b) => a + b), all = Math.max(1, sum)
      const at = [
        mix(mix(folded[away][s][k], folded[hold.over][s][k], ease(other.cross)), propped[away][s][k], ease(other.face)),
        hip[s][k],
        mix(face[s][k], propped[side][s][k], ease(other.cross)),
        front[hold.over][s][k],
        behind[hold.over][s][k],
      ]
      const wide = (w: Way) => 4 * ease(me[w]) * (1 - ease(me[w])), round = over && k === 0 ? 14 * deg * (wide('cross') + wide('front') - wide('behind')) : 0
      const straight = (v * (all - sum) + at.reduce((t, a, w) => t + a * share[w], 0)) / all + round
      // the straight way between back and front goes through the body
      const back = share[4], second = over ? ease(other.behind) : 0, beside = back * (1 - back) * mix(4, 6.75 * (1 - back), second)
      return (k < BESIDE.length ? mix(straight, BESIDE[k] * deg, beside) : straight) - (k ? 0 : BEYOND * deg * second * 6.75 * back * back * (1 - back))
    })
  }

  /** The two arms, moved as little as the body asks for. `world` is the pose they would have had, `near` what is close of other people. */
  free(world: World, l: Arm, r: Arm, hold: Hold, dt: number, near: Ball[] = []): { l: Arm; r: Arm } {
    const wish = this.wish(numbers(l, r), hold), scene = this.scene(world, wish.map((v, i) => v + this.kept[i]), hold, near)
    // only on the way: worked out at rest, the hands find each other better without
    scene.open = touching(hold.l.behind) * touching(hold.r.behind)
    if (this.tick++ % EVERY === 0) {
      // the answer hardly moves from one time to the next: it goes on from there
      // a head turns and nods: the hand at it follows with the wrist too
      const face = hold.l.face || hold.r.face, joints = face ? ALL : ROOM, stay = face ? 1 : STAY
      let best = this.settle(scene, wish, wish.map((v, i) => v + this.found[i]), joints, 1, stay)
      // far from what was wished: perhaps it is caught on the wrong side of the body
      const far = Math.max(...this.found.map(Math.abs)) / deg
      if (far > 6 && best.cost > CAUGHT && this.tick % (EVERY * 8) === 1) {
        const fresh = this.settle(scene, wish, wish, joints, RESCUE, stay)
        if (fresh.cost < best.cost * 0.9) best = fresh
      }
      this.found = best.q.map((v, i) => v - wish[i])
    }
    // a hand that has to go round the body goes there at the speed of a hand, the one at the chin as the head goes
    const soon = hold.l.face || hold.r.face ? 25 : 9
    this.kept = this.kept.map((v, i) => {
      const wanted = (this.found[i] - v) * soon, pushed = clamp(wanted, this.pace[i] - PUSH * dt, this.pace[i] + PUSH * dt)
      this.pace[i] = clamp(pushed, -FASTEST, FASTEST)
      return v + this.pace[i] * dt
    })
    const slow = this.slower(wish.map((v, i) => clamp(v + this.kept[i], low(i), high(i))), [SWIFT * dt, SWIFT * dt]), held = SIDES.map((s, i) => mix(PARTING, HOLDING, touching(hold[s].cross) * touching(hold[SIDES[1 - i]].face)) * dt), q = this.slower(this.part(scene, this.clear(scene, slow)), held)
    this.last = q
    this.kept = q.map((v, i) => v - wish[i])
    return { l: { ...l, ...armOf(q, 0), ...this.clasping(scene, q, 0) }, r: { ...r, ...armOf(q, N), ...this.clasping(scene, q, 1) } }
  }

  /** Neither arm turns by more than its share of `most` since the tick before. */
  private slower(q: number[], most: number[]): number[] {
    const { last } = this
    if (!last) return q
    const share = [0, N].map((s, arm) => Math.min(1, most[arm] / (Math.hypot(q[s] - last[s], q[s + 1] - last[s + 1]) + Math.abs(q[s + 2] - last[s + 2]) / 2 + Math.abs(q[s + 3] - last[s + 3]) + 1e-9)))
    return q.map((v, i) => mix(last[i], v, share[i < N ? 0 : 1]))
  }

  /** Somebody else's arms, with whatever of them is in the trunk or a thigh taken out. */
  outside(world: World, l: Arm, r: Arm, hold: Hold): { l: Arm; r: Arm } | undefined {
    const given = numbers(l, r), scene = this.scene(world, given, hold)
    // where no way out is found, the one of the tick before still holds
    const deep = (q: number[], i: number) => this.sunk(scene, this.limb(scene, q, i), i), before = given.map((v, i) => v + this.moved[i]), found = this.clear(scene, given)
    const stuck = [0, 1].map((i) => deep(found, i) > SUNKEN && deep(before, i) < deep(found, i)), q = found.map((v, i) => (stuck[i < N ? 0 : 1] ? before[i] : v))
    this.moved = q.map((v, i) => v - given[i])
    return q.every((v, i) => v === given[i]) ? undefined : { l: { ...l, ...armOf(q, 0) }, r: { ...r, ...armOf(q, N) } }
  }

  /** How deep an arm is in trunk and head, squared, over all its pieces. */
  private sunk({ trunk, hold, press, lie, head }: Scene, { balls }: Limb, i: number): number {
    const own = hold[SIDES[i]], loose = clamp((1 - Math.max(...WAYS.map((w) => own[w]))) / 0.15, 0, 1), hand = mix(lie[i] - REST, PASSING, loose)
    const rests = this.rests(hold, i), inHead = head[i] ? balls.slice(ARM - 1).reduce((s, { at, radius }) => s + Math.max(0, radius - this.shape.fromHead(trunk, at)) ** 2, 0) : 0
    return [...SUNK, ...press[i]].reduce((s, k) => s + Math.max(0, (k < ARM ? PASSING * loose - rests : hand) + balls[k].radius * 0.95 - this.shape.fromTrunk(trunk, balls[k].at)) ** 2, inHead)
  }

  /** In every tick, whatever is left of an arm inside trunk or head is taken out. */
  private clear(scene: Scene, q: number[]): number[] {
    return [0, 1].reduce((v, i) => this.out(v, i, (w) => this.sunk(scene, this.limb(scene, w, i), i) ** 0.5, 0.002), q)
  }

  /** In every tick, whatever is left of one arm inside the other is taken out by the arm on top. */
  private part(scene: Scene, q: number[]): number[] {
    if (!scene.arms) return q
    // an arm that holds the other one's elbow makes room for it, not the hand at the chin
    const { hold } = scene, over = hold.over === 'l' ? 0 : 1, top = hold[SIDES[over]].face > hold[SIDES[1 - over]].face ? 1 - over : over, below = this.limb(scene, q, 1 - top)
    // where one holds the other they lie on each other
    const room = SPARE * (1 - touching(hold[SIDES[top]].cross) * Math.max(touching(hold[SIDES[1 - top]].face), touching(hold[SIDES[1 - top]].cross))) - 5e-4
    return this.out(q, top, (v) => {
      const a = this.limb(scene, v, top)
      return (this.apart(scene, top ? [below, a] : [a, below]).reduce((s, gap) => s + Math.max(0, room - gap) ** 2, 0) + this.sunk(scene, a, top)) ** 0.5
    }, 5e-4)
  }

  /** Shoulder and elbow of one arm, turned the shortest way until what is `inside` is less than `enough`. */
  private out(q: number[], arm: number, inside: (q: number[]) => number, enough: number): number[] {
    let deep = inside(q)
    for (let round = 0; round < 6 && deep > enough; round++) {
      const slope = [0, 1, 2, 3].map((k) => {
        const near = [...q]
        near[arm * N + k] += 0.5 * deg
        return (inside(near) - deep) / (0.5 * deg)
      })
      const steep = slope.reduce((s, v) => s + v * v, 0)
      if (steep < 1e-8) break
      const next = [...q]
      slope.forEach((v, k) => (next[arm * N + k] = clamp(q[arm * N + k] - clamp((v * deep) / steep, -6 * deg, 6 * deg), low(k), high(k))))
      const left = inside(next)
      if (left >= deep) break
      ;(q = next), (deep = left)
    }
    return q
  }
}

/** How far a piece is above the middle of a forearm, metres. */
function above({ elbow, wrist }: Limb, { at }: Ball): number {
  const fore = less(wrist, elbow)
  return at[1] - along(elbow, wrist, clamp(dot(less(at, elbow), fore) / dot(fore, fore), 0, 1))[1]
}

/** Solves a small system of equations. */
function linear(A: number[][], b: number[]): number[] {
  const n = b.length, M = A.map((r, i) => [...r, b[i]])
  for (let i = 0; i < n; i++) {
    let p = i
    for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k
    ;[M[i], M[p]] = [M[p], M[i]]
    for (let k = i + 1; k < n; k++) {
      const f = M[k][i] / M[i][i]
      for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j]
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j < n; j++) M[i][n] -= M[i][j] * M[j][n]
    M[i][n] /= M[i][i]
  }
  return M.map((r) => r[n])
}
