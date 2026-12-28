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
import { along, clamp, dot, FORE, HAND, less, long, QUARTER, formOf, measured, Shape, type Ball, type Form, type Gaps, type Limb, type Reach, type Trunk } from './shape.ts'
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
/** metres that a fingertip on the hip is from the cloth: near enough for no light in between */
const TOUCH = 0.001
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
/** ticks between two searches; the correction is eased in between */
const EVERY = 2
/** how much more an arm holds on to the pose solved for its body than while that is solved: else it creeps along the cloth to where the round forms are wrong */
const STAY = 3
/** how much the elbow asks for the middle of the palm */
const SEAT = 2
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
const GRIP = 0.8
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
/** metres that the hand keeps from the head, which moves under it */
const CHIN = 0.005
/** how much an arm that props the other one still asks for the trunk */
const PROP = 0.2
/** metres that the round forms of a hand and of the arm it holds stand off their skin */
const BONY = 0.005
/** radians a leg goes in or out while the trunk is measured, and how a back stands meanwhile: how far back, and how much of that lean it takes up */
const ASIDE = 0.17, STANDS = { flex: -0.07, side: 0.65 }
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

/** the ends of the fingers and of the thumb */
const TIPS = [HAND.index, HAND.middle, HAND.ring, HAND.small, HAND.thumb].map((i) => ARM + i)

/** Degrees to start from, led by the recorded rests and by what the first bodies came to. The hands are ours: the recordings have no fingers. */
const START = {
  under: [36, 4, 74, 111, -10, 16, -4, 22], over: [50, 3, 84, 98, 4, 10, 8, 12],
  hip: [-21, 39, 45, 104, 8, -23, 0, 20], face: [51, 0, 34, 132, -2, 4, 0, 50], prop: [32, 7, 81, 98, -70, 10, 0, 35],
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
/** How closed each of `DIGITS` is round the other wrist behind, and how far the round forms then say the fingertips are from it. */
interface Clasp { closed: number[]; tips: number[] }
/** What one body has to know once: its skin in numbers, and its arms in every hold. Plain, so that another thread can work it out. */
export interface Fit { form: Form; holds: Holds; worn?: Record<(typeof LYING)[number], Worn>; clasp?: Clasp }

export function fit(rest: Vec3[], skin: Skin): Fit {
  const form = formOf(rest, skin), first = { form, holds: new Touch({ form, holds: {} as Holds }).solve() }, covered = new Touch(first).covers(skin)
  let known: Fit & Pick<Required<Fit>, 'worn'> = { form, holds: new Touch({ ...first, worn: covered }).nearer(), worn: covered }
  const gap = measured(skin)
  // a hand put right may come to lie on another part of itself
  for (let i = 0; i < 3; i++) {
    const worn = new Touch(known).lying(gap)
    known = { form, holds: new Touch({ ...known, worn }).nearer(), worn }
  }
  // closing the fingers lifts the hand, and laying it down again moves them
  for (let i = 0; i < 3; i++) {
    known = { ...known, holds: new Touch(known).closed(gap) }
    known = { ...known, worn: { ...known.worn, hip: new Touch(known).lying(gap).hip } }
  }
  // the hand that holds the other wrist behind closes round it last, digit by digit
  return { ...known, clasp: new Touch(known).clasped(measured(skin, 'arm')) }
}

export class Touch {
  private readonly shape: Shape
  private readonly holds: Holds
  private readonly worn: Fit['worn']
  private readonly clasp?: Clasp
  private tick = 0
  private kept: number[] = new Array(2 * N).fill(0)
  private found: number[] = new Array(2 * N).fill(0)
  private pace: number[] = new Array(2 * N).fill(0)

  constructor({ form, holds, worn, clasp }: Fit) {
    this.shape = new Shape(form)
    this.holds = holds
    this.worn = worn
    this.clasp = clasp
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
    return {
      hip: [hip[0], hip[0]],
      face: [face, face],
      folded: pair(START.over, START.under, 'cross', 'cross'),
      propped: pair(START.face, START.prop, 'face', 'cross'),
      front: pair(START.frontOver, START.frontUnder, 'front', 'front'),
      behind: pair(START.behindOver, START.behindUnder, 'behind', 'behind'),
    }
  }

  private pairOf(way: (typeof LYING)[number]): { q: number[]; hold: Hold } {
    const { hip, folded, behind } = this.holds, [l, r] = { hip, behind: behind.l, cross: folded.l }[way]
    return { q: [...l, ...r], hold: { l: { ...free(), [way]: 1 }, r: { ...free(), [way]: 1 }, over: 'l' } }
  }

  /** Standing on either leg in a hold on the trunk, with the arms gone along; with the hands on the hips, whose bones they feel most, on both too. */
  private standing(way: (typeof LYING)[number], leans = way === 'hip' ? [-ASIDE, 0, ASIDE] : [-ASIDE, ASIDE]): { world: World; q: number[]; hold: Hold; stand(q: number[], digits?: Arm): World }[] {
    const { rest } = this.shape.form, { q: from, hold } = this.pairOf(way)
    return leans.map((lean) => {
      const stand = (q: number[], digits: Arm = {}) => forward(rest, { rotations: learnedRotations({ spine: { flex: STANDS.flex, side: -STANDS.side * lean }, l: { arm: armOf(q, 0), leg: { abd: lean } }, r: { arm: { ...armOf(q, N), ...digits }, leg: { abd: -lean } } }, trunkRotation), translation: [0, 0, 0] })
      const { q } = this.settle(this.scene(stand(from), from, hold), from, from, ROOM, 8)
      return { world: stand(q), q, hold, stand }
    })
  }

  /** What covers the trunk in each hold on it: cloth goes with the arms and the hips. */
  covers(skin: Skin): Record<(typeof LYING)[number], Worn> {
    const worn = (way: (typeof LYING)[number]) => {
      return { reach: this.shape.reachIn(skin, this.standing(way).map((s) => s.world)), lie: LIE }
    }
    return { hip: worn('hip'), behind: worn('behind'), cross: worn('cross') }
  }

  /** The same, put right by how far the hands really are. */
  lying(gap: Gap): Record<(typeof LYING)[number], Worn> {
    const right = (way: (typeof LYING)[number]): Worn => {
      // of two hands on each other, the one below lies on the trunk
      const i = way === 'hip' ? 0 : 1, off = this.standing(way).map(({ world, q, hold }) => {
        const scene = this.scene(world, q, hold), said = least(this.limb(scene, q, i).balls.slice(ARM).map((b) => this.shape.fromTrunk(scene.trunk, b.at) - b.radius))
        return clamp(said + REST - gap(world, SIDES[i]).hand, -MOST, MOST)
      })
      return { ...this.worn![way], lie: off.reduce((a, b) => a + b) / off.length }
    }
    return { hip: right('hip'), behind: right('behind'), cross: right('cross') }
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

  /** The digits of the hand that holds the other wrist behind, each closed until its end lies on that arm. */
  clasped(gap: Gap): Clasp {
    const [{ world, q, hold, stand }] = this.standing('behind', [0]), fist = q[N + FIST] / QUARTER
    let best = DIGITS.map(() => ({ closed: 0, off: Infinity }))
    for (const [from, step, count] of [[0, 0.05, ROUND_WRIST / 0.05], [-0.04, 0.01, 8]]) {
      const start = best.map(({ closed }) => closed + from)
      for (let k = 0; k <= count; k++) {
        const closed = start.map((v) => clamp(v + k * step, 0, ROUND_WRIST)), { ends, middles } = gap(stand(q, digits(closed, fist)), 'r')
        best = best.map((b, i) => {
          const off = Math.abs(ends[i] - TOUCH) + (i ? 2 * Math.max(0, -SOFT - middles[i]) : 0)
          return off < b.off ? { closed: closed[i], off } : b
        })
      }
    }
    const scene = this.scene(world, q, hold)
    return { closed: best.map((b) => b.closed), tips: this.tips(this.limb(scene, q, 1), this.limb(scene, q, 0)) }
  }

  /** Metres from each fingertip of one arm to the skin of the other. */
  private tips({ balls }: Limb, other: Limb): number[] {
    return TIPS.slice(0, 4).map((k) => Math.min(this.shape.fromArm(other, balls[k].at), this.shape.fromHand(other, balls[k].at)) - balls[k].radius)
  }

  /** The digits of an arm that holds the other wrist behind: they follow that wrist as it moves in the hand. */
  private clasping(scene: Scene, q: number[], i: number): Arm {
    const { clasp } = this, { l, r, over } = scene.hold, share = over === SIDES[i] ? 0 : touching(l.behind) * touching(r.behind)
    if (!clasp || !share) return {}
    const tips = this.tips(this.limb(scene, q, i), this.limb(scene, q, 1 - i)), closed = clasp.closed.map((v, d) => v + (d ? clamp((tips[d - 1] - clasp.tips[d - 1]) / TRAVEL, -0.1, 0.1) : 0))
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
      const other = limbs[1 - i], bony = Math.max(behind, BONY * touching(scene.hold[SIDES[i]].cross) * touching(scene.hold[SIDES[1 - i]].face))
      for (let k = scene.hands ? 0 : ARM; k < limbs[i].balls.length; k++) {
        const { at, radius } = limbs[i].balls[k]
        out.push(shape.fromArm(other, at, scene.open) - radius + (k < ARM ? 0 : bony))
      }
      out.push(...shape.forearms(limbs[i], other))
    }
    if (scene.hands) for (let a = ARM; a < limbs[0].balls.length; a++) {
      const { at, radius } = limbs[0].balls[a]
      out.push(shape.fromHand(limbs[1], at) - radius - SPARE + behind)
    }
    return out
  }

  /** What an arm has with trunk and head. */
  private body(scene: Scene, limb: Limb, i: number): number[] {
    const { shape } = this, { trunk, hold } = scene, own = hold[SIDES[i]], other = hold[SIDES[1 - i]], { balls } = limb, out: number[] = []
    const push = (gap: number, weight = 1) => out.push(gap * 1000 * weight)
    const gap = (k: number) => shape.fromTrunk(trunk, balls[k].at) - balls[k].radius * (k ? 0.95 : 0.6)
    const fore = FORE.map((_, k) => gap(k)), lie = scene.lie[i], hand = OUTER.map((k) => gap(k) - lie)
    for (const g of [...fore, ...hand]) push(Math.min(0, g))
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
    const under = cross * (1 - (over ? touching(other.cross) : 0)) * mix(1, PROP, touching(other.face))
    if (under) {
      push(clamp(fore[3], 0, 0.15), 0.5 * under)
      push(near, 1.5 * under)
      push(palm, 0.5 * under)
    }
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
    const grip = ({ balls, hand, wrist, sign }: Limb, to: Vec3, from: (p: Vec3) => number, share: number) => {
      const way = less(to, balls[ARM].at)
      push(1 - dot(less(hand.out([-sign, 0, 0]), wrist), way) / long(way), 0.03 * share)
      push(from(balls[ARM].at) - balls[ARM].radius - SPARE, 0.6 * share)
      for (const k of TIPS) push(from(balls[k].at) - balls[k].radius - SPARE, 0.35 * share)
    }
    if (folded) {
      // the hand on top holds the other upper arm, the one below goes in between that arm and the ribs
      const way = less(b.elbow, b.shoulder)
      push(dot(less(a.balls[ARM].at, along(b.shoulder, b.elbow, GRIP)), way) / long(way), 0.5 * folded)
      // the hand below goes behind the middle of the forearm on top, and wrist and fingers do not look out over it
      const fore = less(a.wrist, a.elbow)
      for (const k of [ARM - 1, ARM, ARM + HAND.middle]) {
        const { at } = b.balls[k], line = along(a.elbow, a.wrist, clamp(dot(less(at, a.elbow), fore) / dot(fore, fore), 0, 1))
        push(k === ARM ? at[1] - line[1] : Math.max(0, at[1] - line[1]), 0.5 * folded)
      }
      grip(a, along(b.shoulder, b.elbow, GRIP), (p) => shape.fromArm(b, p), folded)
      push(Math.max(0, shape.fromUpper(a, b.balls[ARM].at) - b.balls[ARM].radius - SPARE), 0.4 * folded)
      push(shape.forearms(a, b)[1], 0.7 * folded)
    }
    for (const i of [0, 1]) {
      const prop = touching(scene.hold[SIDES[i]].cross) * touching(scene.hold[SIDES[1 - i]].face), { elbow, shoulder, wrist, point } = limbs[1 - i], palm = limbs[i].balls[ARM]
      if (!prop) continue
      // the point of the elbow sits in the palm, with the fingers round it
      const down = less(along(elbow, shoulder, -1 / long(less(shoulder, elbow))), along(elbow, wrist, 1 / long(less(wrist, elbow)))), seat = along(elbow, [elbow[0] + down[0], elbow[1] + down[1], elbow[2] + down[2]], (point + palm.radius) / long(down))
      less(palm.at, seat).forEach((d) => push(d, SEAT * prop))
      push(shape.fromArm(limbs[1 - i], palm.at) - palm.radius, 1.2 * prop)
      grip(limbs[i], elbow, (p) => shape.fromArm(limbs[1 - i], p), prop)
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
  private settle(scene: Scene, wish: number[], start: number[], joints: number[], rounds: number, stay = 1) {
    // a hand at the chin goes with the head alone, and the arm that props it comes after
    const { l, r } = scene.hold, first = l.face && r.cross ? 0 : r.face && l.cross ? 1 : -1
    if (first < 0) return this.descend(scene, wish, start, joints, rounds, stay)
    const of = (arm: number) => joints.filter((i) => (i < N ? 0 : 1) === arm), { q } = this.descend(scene, wish, start, of(first), rounds, stay, true)
    return this.descend(scene, wish, q, of(1 - first), rounds, stay)
  }

  /** `alone`: without a thought for the other arm. */
  private descend(scene: Scene, wish: number[], start: number[], joints: number[], rounds: number, stay: number, alone = false) {
    const keep = (q: number[], i: number) => ((q[i] - wish[i]) / deg) * KEEP[i % N] * stay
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
      const hold = joints.map((i) => KEEP[i % N] * stay)
      const g = J.map((row, i) => live.reduce((s, k) => s + row[k] * e[k], 0) + hold[i] * keep(q, joints[i]))
      const A = J.map((x, i) => J.map((y, j) => live.reduce((s, k) => s + x[k] * y[k], 0) + (i === j ? hold[i] ** 2 : 0)))
      // a step that leads up is tried again, shorter: that is cheap beside looking round for the slope
      let gain = 0
      for (let tries = 0; tries < 3 && !gain; tries++, damp *= gain ? 0.4 : 6) {
        const step = linear(A.map((row, i) => row.map((v, j) => (i === j ? v + damp : v))), g), next = [...q]
        joints.forEach((i, k) => (next[i] = clamp(q[i] - clamp(step[k], -12, 12) * deg, low(i), high(i))))
        const then = weigh(next)
        if (then.cost >= now.cost) continue
        gain = 1 - then.cost / now.cost
        ;(q = next), (now = then)
      }
      if (gain < 1e-3) break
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
    const slow = wish.map((v, i) => clamp(v + this.kept[i], low(i), high(i))), { last } = this
    if (last) for (const s of [0, N]) {
      const most = Math.hypot(slow[s] - last[s], slow[s + 1] - last[s + 1]) + Math.abs(slow[s + 2] - last[s + 2]) / 2 + Math.abs(slow[s + 3] - last[s + 3]), share = Math.min(1, (SWIFT * dt) / most)
      if (share < 1) for (let k = s; k < s + N; k++) slow[k] = mix(last[k], slow[k], share)
    }
    const q = this.part(scene, this.clear(scene, slow))
    this.last = q
    this.kept = q.map((v, i) => v - wish[i])
    return { l: { ...l, ...armOf(q, 0), ...this.clasping(scene, q, 0) }, r: { ...r, ...armOf(q, N), ...this.clasping(scene, q, 1) } }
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
    const inHead = head[i] ? balls.slice(ARM - 1).reduce((s, { at, radius }) => s + Math.max(0, radius - this.shape.fromHead(trunk, at)) ** 2, 0) : 0
    return [...SUNK, ...press[i]].reduce((s, k) => s + Math.max(0, (k < ARM ? PASSING * loose : hand) + balls[k].radius * 0.95 - this.shape.fromTrunk(trunk, balls[k].at)) ** 2, inHead)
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
    return this.out(q, top, (v) => {
      const a = this.limb(scene, v, top)
      return (this.apart(scene, top ? [below, a] : [a, below]).reduce((s, gap) => s + Math.max(0, SPARE - 5e-4 - gap) ** 2, 0) + this.sunk(scene, a, top)) ** 0.5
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
