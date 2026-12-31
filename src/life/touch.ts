/**
 * Arms against this person's own body. The recordings say when an arm goes to a hold and how it hangs in between;
 * where the hand lies in the hold is solved once for this body, and kept while trunk and head move under it.
 */
import { LIMITS, trunkRotation, type Arm } from '../body/joints.ts'
import { DIGITS, learnedRotations } from '../body/learnedJoints.ts'
import { forward, type World } from '../body/pose.ts'
import { IDENTITY, inverse, rotate, type Quat } from '../body/quat.ts'
import { bone } from '../body/skeleton.ts'
import type { Side } from '../motion/mover.ts'
import type { Vec3 } from '../person/vec.ts'
import { deg, ease } from './chance.ts'
import { laid, linear } from './palm.ts'
import { along, AWAY, carriedBy, clamp, contact, dot, elbowed, ELBOWS, FORE, FOREARMS, HAND, less, long, QUARTER, formOf, measured, middleOf, patchOf, plus, Shape, type Ball, type Carrier, type Form, type Gaps, type Limb, type Reach, type Trunk } from './shape.ts'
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
const FIST = PARTS.indexOf('fist'), ELBOW = PARTS.indexOf('elbow')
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
/** the most that a finger opens for the shirt under it, of a fist */
const OPENS = 0.35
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
/** and while every hand rests: only the elbows are still looked for */
const RESTING = 10
/** how much a millimetre between a hand and where it rests weighs against one of skin inside skin while the rest of its arm is looked for */
const RESTED = 2
/** steps in every tick that put a resting hand exactly there, and what a degree of the arm weighs against a millimetre of the hand meanwhile: the upper arm of a hand at the chin stays, since its elbow may lie in the other hand */
const PINNING = 3, HALVINGS = 3, LIGHT = 0.05, UPPER_LIGHT = 0.5
/** how much a forearm that comes into the shirt asks for room while its hand holds the other arm, against a hand that stays */
const YIELDING = 0.3
/** metres that a forearm behind the back may lie in the hand under it */
const WEIGHING = 0.002
/** how much a hand asks to be held as it was too, for every tenth of a metre: on the trunk or an upper arm, at a chin that nods, and under an elbow that turns in it */
const TURNED = 1, TURNING = 0.1, BEARING = 0.2
/** seconds in which a hand has gone out with the cloth as far as it does */
const LONG = 60
/** how much of what an arm is away from where it should be it makes up for in a second, while its hand arrives */
const SOON = 25
/** metres a second that a hand goes out and in with the cloth under it: at rest, where the cloth is further than `BURIED` from where it was, and on its way there; and the most it does */
const LIFTING = 0.004, SURFACING = 0.01, ARRIVING = 0.06, BURIED = 0.003, LIFT = 0.015
/** metres from where a hand rests at which it begins to be put there, for a wrist that comes into the other hand behind the back, and at which it is */
const FROM = 0.1, FROM_BEHIND = 0.2, UPON = 0.03
/** seconds in which it is */
const SETTLING = 0.25
/** how much of the way to what is worked out an arm goes in a tick, how much firmer than its joints a hand that rests stays, and how far into the room it keeps from the body an arm on its way may come for that, metres */
const SOFTLY = 0.35, STAYS = 1e5, DEEPER = 0.015
/** seconds after which a hand that found no way round is put there all the same, and metres a second that it is then reached for from further off */
const CAUGHT_FOR = 0.4, REACHES = 0.4
/** seconds in which arms that have just come to rest find their elbows, and how fast they do at first */
const FINDING = 0.6, QUICK = 20
/** metres from a hand behind the back in which it closes round the wrist that comes into it, and up to which that is there; and metres further out of the palm that the wrist first comes to */
const CLOSES = 0.06, INSIDE = 0.005, OUTSIDE = 0.06
/** seconds in which that hand closes or opens, and those in which arms go over to what is newly known of their body */
const CLOSING = 0.25, HANDED = 0.6
/** degrees that an upper arm goes back from the line of the trunk on its way behind it: 35 in one of ten recorded ways, 43 at most; the body that moves adds to it */
const BACK = 34
/** how much more firmly a hand on the trunk is put on its place than it is held as it was; with a hand at the chin that would pull elbow and hand apart */
const PLACED = 4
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
/** beside the hip, degrees: where an arm passes on its way to the back or from it, and from which part of that way on its elbow bends */
const BESIDE = [-24, 14, 40, 20], BENDS_AT = 0.4
/** degrees that it swings further back in between, and with a hand to go past that is there already */
const ROUND_HIP = 8, BEYOND = 10
/** as arms fold, the part of its way by which each forearm is turned in and by which its elbow is bent, first of the arm on top and then of the one below; and how far ahead that on top swings in between, degrees */
const TURNED_BY = [0.75, 0.5], BENT_BY = [0.6, 0.75], SWINGS = 4
/** seconds in which they change to the way out, where all of an arm goes down at once */
const UNFOLDS = 0.1
/** from a hand at the chin to folded arms and back: from which part of the way on, and for how much of it, what each arm changes goes on, first of the arm that was at the chin: its turn, its elbow, the rest. The hand under the elbow has to be out of the way before its own arm bends, else it goes through the other */
const FROM_CHIN = { turn: [[0.4, 0.6], [0, 0.6]], elbow: [[0, 0.5], [0.4, 0.6]], rest: [[0, 0.6], [0.2, 0.6]] }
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
/** how far the thumb under an elbow may be stretched out, and the metres that each further one has to win */
const SPREADS = [0, 0.25, 0.5, 0.75, 1], SPREADING = 5e-4
/** how far the thumb round a wrist behind the back may be laid towards the index, of a stretched one */
const TUCKS = [0, -0.15, -0.3, -0.45, -0.6]
/** radians that legs and trunk are moved to see what the cloth does, and metres that it goes over them at most */
const MOVED = 0.13, SLIDES = 0.025
/** What legs and trunk do in people who stand and wait, for how fingers follow the cloth, radians: own leg out, forward and turned inwards, the other leg, then twist, side and bend of the trunk. First what they do together, the weight on either leg and the pelvis turned either way over the feet, then each alone, which counts for less. */
const TOGETHER = [[0.33, 0, 0, -0.18, 0, 0, 0, -0.11, 0], [-0.18, 0, 0, 0.33, 0, 0, 0, 0.11, 0], [0, 0, 0.2, 0, 0, -0.42, 0.4, 0, 0], [0, 0, -0.42, 0, 0, 0.2, -0.4, 0, 0]], ALONE = [0.35, 0.35, 0.4, 0.35, 0.35, 0.4, 0.45, 0.15, 0.12], COUNTS = 0.3
/** the steps in which each is done, every how many of them the fingers are looked at, and how little a rule may say for nothing */
const WALKED = 6, LOOKED = 3, PLAIN = 1e-3
/** metres that the thumb round a wrist behind the back stays off it, since that wrist bends in the hand */
const BEND = 0.006
/** of a fist: how much digits are closed and opened to see what that does to their tips, and the most that they follow the cloth, straighter and more closed; and metres that a whole fist brings a tip nearer at least */
const CLOSED = 0.05, FOLLOWED = [-0.3, 0.2], NEARING = 0.05
/** radians that an arm is bent and turned to see what the skin of its elbow does */
const BENT = [0.15, 0.25]
/** metres that the palm goes in or out for that at most, and that it is held further out than it was laid, for the cloth to move */
const GOES = 0.01, SPARED = 0.002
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
const ON_TRUNK = new Set<string>(['hip', 'back'])
const CHEST = bone('spine_03'), PELVIS = bone('pelvis'), NECK = bone('neck_01')
const SIGN = [1, -1] as const, SIDES = ['l', 'r'] as const

/** the pieces of the hand that are asked against the trunk: the ones that stick out */
const OUTER = [HAND.palm, HAND.knuckle, HAND.finger, HAND.index, HAND.middle, HAND.small, HAND.thumb, HAND.root].map((i) => ARM + i)

/** the pieces that say how a hand lies: its palm, the knuckles and the heel */
const FLAT_OF_HAND = [HAND.palm, HAND.knuckle, HAND.little, 18, 20].map((k) => ARM + k)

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
const opening = (open: number[], share = 1): Arm => Object.fromEntries(DIGITS.map((d, i) => [d, -share * open[i]]))
const dots = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0)
const least = (v: number[]) => v.reduce((a, b) => Math.min(a, b))

/** The body in one tick, and what the arms are near enough to for their skin to matter: the same during one search. */
interface Scene { trunk: Trunk; chest: Quat; hold: Hold; arms: boolean; hands: boolean; head: boolean[]; near: Ball[]; press: number[][]; lie: number[]; open: number; rested: number[] }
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
/** Where a resting hand is, of a left one: the point of it that touches, as the hand and as what carries it see that, two directions of the hand as seen from there, and for one on the trunk how much each bone carries the place there, the way off the cloth and how far off it is, and how far that cloth goes over the bones as `Shape.posture` changes, or the skin of an elbow as `elbowOf` does; under an elbow how its skin goes with the two halves of the arm. */
interface Pin { touch: Vec3; at: Vec3; ways: Vec3[]; from?: number[]; off?: { way: Vec3; gap: number }; slides?: { posture: number[]; by: Vec3[] }; bend?: [upper: number, turned: number] }
/** The hands that rest: on the hip, folded on top and below, behind with the wrist held and next to the body, under an elbow, at the chin. */
const PINS = ['hip', 'over', 'under', 'held', 'back', 'prop', 'chin'] as const
type Pinned = (typeof PINS)[number]
type Arms = Pick<Limb, 'upper' | 'fore' | 'hand' | 'pronation'>
/** Where a resting hand has to go, how far it has got there and how much it asks to be held as it was. */
interface Rest { name: Pinned; touch: Vec3; at: Vec3; ways: Vec3[]; share: number; turned: number; off?: { way: Vec3; gap: number } }
/** How far the trunk, from neck to pelvis, points ahead of where an arm hangs from the chest. */
function leaning({ position, rotation }: World): number {
  const [, y, z] = rotate(inverse(rotation[CHEST]), less(position[PELVIS], position[NECK]))
  return Math.atan2(z, -y)
}
/** A place in the palm of an arm, so much further out of it. */
function outOf(p: Vec3, { hand }: Arms, sign: number, by: number): Vec3 {
  const way = less(hand.out([-sign, 0, 0]), hand.out([0, 0, 0]))
  return plus(p, along([0, 0, 0], way, by / long(way)))
}
/** Metres that each elbow, first that of the arm on top, is nearer to the shirt than the round forms say. */
type Elbows = Record<(typeof LYING)[number] | 'propped', [number, number]>
/** Legs and trunk away from how somebody stands, radians. */
interface Moved { legs?: { flex?: number; abd?: number; rot?: number }[]; spine?: { flex?: number; side?: number; twist?: number } }
/** Somebody in a hold, and the way to have them in it with other arms, digits, legs and trunk. */
interface Standing { world: World; q: number[]; hold: Hold; stand(q: number[], digits?: Arm, of?: number, moved?: Moved): World }
/** How much further each digit of a hand on the hip closes, of a fist, and last how many metres the palm goes in, as `Shape.posture` changes from what it was: by its numbers, then by their squares, since cloth comes out over a bent hip and does not go in as much. */
interface Follows { posture: number[]; by: number[][] }
/** How far an arm is bent, and how its hand is turned, radians. */
function elbowOf({ upper, fore, pronation }: Arms): number[] {
  const [, y, z] = less(upper.local(fore.out([0, 1, 0])), upper.local(fore.out([0, 0, 0])))
  return [Math.atan2(-z, y), pronation]
}
/** What such a rule goes by. */
function said(posture: number[], was: number[]): number[] {
  const by = posture.map((v, k) => v - was[k])
  return [...by, ...by.map((v) => v * v)]
}
/** What one body has to know once: its skin in numbers, and its arms in every hold. Plain, so that another thread can work it out. */
export interface Fit { form: Form; holds: Holds; worn?: Record<(typeof LYING)[number], Worn>; clasps?: Record<(typeof CLASPS)[number], Clasp>; grasp?: number; fore?: number; prop?: [number, number]; spare?: { cross: number; propped: number }; flat?: Arm; pins?: Record<Pinned, Pin>; elbows?: Elbows; spread?: number; tuck?: number; below?: number[]; follows?: Follows }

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
  known = { ...known, clasps: { behind: done.clasped('behind', arm), propped: done.clasped('propped', arm), folded: done.clasped('folded', arm) } }
  // the hands on the hips are laid there by their palms, and every hand that rests stays where it is
  const flat = laid(skin, rest, form.waist, (arm, digits) => done.posed(arm, digits), gap)
  const { pins, spread } = new Touch(known).under(done.pinned(flat.arm, skin, gap), arm), head = measured(skin, 'head')
  // one step of it moves the wrist, and that the fingers
  for (let i = 0; i < 3; i++) pins.chin = new Touch({ ...known, pins }).chinned(head)
  const last: Fit = { ...known, flat: flat.digits, holds: { ...known.holds, hip: [flat.arm, flat.arm] }, pins, spread, below: done.flattened(gap), elbows: done.elbowed(measured(skin, 'trunk', ELBOWS)) }
  const laidOn = new Touch(last)
  return { ...last, follows: laidOn.following(gap), tuck: laidOn.tucked(arm) }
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
  /** the digits of a hand laid on the hip */
  private readonly flat: Arm
  private readonly pins: Fit['pins']
  private readonly elbows: Fit['elbows']
  /** how far the thumb under an elbow is stretched out */
  private readonly spread: number
  /** how far the thumb round a wrist behind the back is laid towards the index */
  private readonly tuck: number
  /** how much each digit of the hand below in folded arms opens for it to lie on the shirt, of a fist */
  private readonly below: number[]
  private readonly follows: Fit['follows']
  private tick = 0
  private kept: number[] = new Array(2 * N).fill(0)
  private found: number[] = new Array(2 * N).fill(0)
  private pace: number[] = new Array(2 * N).fill(0)

  constructor({ form, holds, worn, clasps, grasp = -PRESSED_PALM / 2, fore = FOREARM, prop = [0, 0], spare = { cross: 0, propped: 0 }, flat = {}, pins, elbows, spread = 0, tuck = 0, below = DIGITS.map(() => 0), follows }: Fit) {
    this.shape = new Shape(form)
    this.holds = holds
    this.worn = worn
    this.clasps = clasps
    this.grasp = grasp
    this.fore = fore
    this.prop = prop
    this.spare = spare
    this.flat = flat
    this.pins = pins
    this.elbows = elbows
    this.spread = spread
    this.tuck = tuck
    this.below = below
    this.follows = follows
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
  private standing(way: (typeof LYING)[number] | 'propped', leans = { hip: [-ASIDE, 0, ASIDE], behind: [-ASIDE, ASIDE], cross: [-ASIDE, ASIDE], propped: LOOKS }[way]): Standing[] {
    const { rest } = this.shape.form, { q: from, hold } = this.pairOf(way)
    return leans.map((by) => {
      const [lean, look] = way === 'propped' ? [0, { flex: NOD / 2, twist: by / 2 }] : [by, {}]
      const stand = (q: number[], digits: Arm = {}, of = 1, { legs = [], spine = {} }: Moved = {}) => forward(rest, { rotations: learnedRotations({ spine: { flex: STANDS.flex + (spine.flex ?? 0), side: -STANDS.side * lean + (spine.side ?? 0), twist: spine.twist }, neck: look, head: look, l: { arm: { ...armOf(q, 0), ...(of ? {} : digits) }, leg: { flex: legs[0]?.flex, abd: lean + (legs[0]?.abd ?? 0), rot: legs[0]?.rot } }, r: { arm: { ...armOf(q, N), ...(of ? digits : {}) }, leg: { flex: legs[1]?.flex, abd: -lean + (legs[1]?.abd ?? 0), rot: legs[1]?.rot } } }, trunkRotation), translation: [0, 0, 0] })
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
    return clamp(this.fore + Math.min(...this.standing('cross').map(({ world }) => gap(world, 'r').hand)) - REST, -FOREARM, 2 * FOREARM)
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

  /** Standing on both feet with both arms like this. */
  posed(arm: number[], digits: Arm, moved?: Moved): World {
    return this.standing('hip', [0])[0].stand([...arm, ...arm], digits, 0, moved)
  }

  /** Into a pose little by little, as people get there, with the hands resting: from too far off a hand does not find its place. */
  private walked(way: number[], { stand, hold, q: from }: Pick<Standing, 'stand' | 'hold' | 'q'>): { scene: Scene; q: number[]; moved: Moved }[] {
    let q = from
    this.lift = [0, 0]
    return Array.from({ length: WALKED + 1 }, (_, n) => {
      const [abd, flex, rot, abd2, flex2, rot2, twist, side, bow] = way.map((v) => (v * n) / WALKED), moved = { legs: [{ abd, flex, rot }, { abd: abd2, flex: flex2, rot: rot2 }], spine: { twist, side, flex: bow } }
      const scene = this.scene(stand(q, {}, 1, moved), q, hold)
      for (let i = 0; i < PINNING; i++) q = this.pin(scene, q, LONG)
      return n % LOOKED ? undefined : { scene, q, moved }
    }).filter((v) => v !== undefined)
  }

  /** How far the thumb of the hand that holds a wrist behind the back is laid towards the index, for a trunk that moves not to press the wrist against it. */
  tucked(gap: Gap): number {
    const [still] = this.standing('behind', [0]), poses = TOGETHER.flatMap((way) => this.walked(way, still))
    return TUCKS.map((tuck) => ({ tuck, deep: Math.max(SOFT, ...poses.map(({ scene, q, moved }) => { const { ends, middles, roots } = gap(still.stand(q, { ...this.clasping(scene, q, 1), stretch: tuck }, 1, moved), 'r'); return -Math.min(ends[0], middles[0], roots[0]) })) })).reduce((a, b) => (b.deep < a.deep - SPREADING ? b : a)).tuck
  }

  /** What the digits of a hand on the hip do for the cloth under them to move: the palm goes along with it, and every tip stays as near as it was. */
  following(gap: Gap): Follows {
    const [{ stand, hold }] = this.standing('hip', [0]), [arm] = this.holds.hip, flat = [...arm, ...arm], tips = (world: World) => { const { ends, middles } = gap(world, 'l'); return ends.map((v, k) => Math.min(v, middles[k])) }
    const palm = (world: World) => { const { quarters: [a, b, c, d], roots } = gap(world, 'l'); return (Math.min(a, b) + Math.min(c, d) + roots[0]) / 3 }
    const closed = (by: number) => tips(stand(flat, { ...this.flat, ...Object.fromEntries(DIGITS.map((d) => [d, (this.flat[d] ?? 0) + by])) }, 0)), [open, shut] = [closed(-CLOSED), closed(CLOSED)]
    const walked = (way: number[]) => this.walked(way, { stand, hold, q: flat }).map(({ scene, q, moved }) => ({ posture: this.shape.posture(scene.trunk, 0), tips: tips(stand(q, this.flat, 0, moved)), palm: palm(stand(q, this.flat, 0, moved)) }))
    const ways = [...TOGETHER.map((way) => ({ way, counts: 1 })), ...ALONE.flatMap((most, k) => [-most, most].map((v) => ({ way: ALONE.map((_, j) => (j === k ? v : 0)), counts: COUNTS })))], [still] = walked(ALONE.map(() => 0))
    const poses = ways.flatMap(({ way, counts }) => walked(way).slice(1).map(({ posture, tips, palm }) => {
      // the fingers go in and out with the palm
      const out = palm - still.palm
      return { says: said(posture, still.posture).map((v) => v * counts), seen: [...tips.map((v, k) => v - still.tips[k] - out), out].map((v) => v * counts) }
    }))
    const square = still.posture.concat(still.posture).map((_, r, all) => all.map((_, k) => poses.reduce((s, { says }) => s + says[r] * says[k], r === k ? PLAIN : 0)))
    const by = poses[0].seen.map((_, k) => linear(square, square.map((_, r) => poses.reduce((s, { says, seen }) => s + says[r] * seen[k], 0))))
    // a tip that closing does not bring nearer has nothing to follow
    return { posture: still.posture, by: square.map((_, r) => by.map((row, k) => k < DIGITS.length ? row[r] / Math.max(NEARING, (open[k] - shut[k]) / (2 * CLOSED)) : row[r])) }
  }

  /** Where every resting hand is once its arms are as they are lived in. */
  pinned(hip: number[], skin: Skin, gap: Gap): Required<Fit>['pins'] {
    const of = (way: (typeof LYING)[number] | 'propped') => {
      const [{ world, q: from, hold, stand }] = this.standing(way, [0]), q = way === 'hip' ? [...hip, ...hip] : from, scene = this.scene(way === 'hip' ? stand(q) : world, q, hold), limbs = [0, 1].map((i) => this.limb(scene, q, i))
      return (name: Pinned, i: number): Pin => {
        const flip = (p: Vec3): Vec3 => [p[0] * SIGN[i], p[1], p[2]], { hand } = limbs[i], here = way === 'hip' ? stand(q) : world
        // the hand under an elbow turns about the skin that touches, and nothing slides there
        const touch = name === 'prop' ? contact(skin, here, SIDES[i], FOREARMS[SIDES[1 - i]]) : this.nearestTo(name, limbs[i], limbs[1 - i]).at, from = ON_TRUNK.has(name) ? carriedBy(skin, here, touch, i) : undefined
        const bend = name === 'prop' ? elbowed(skin, patchOf(skin, here, touch, FOREARMS[SIDES[1 - i]])) : undefined, { place, turn } = this.carrier(scene, name, i, limbs[1 - i], from, bend)
        const slides = from ? this.slides(skin, patchOf(skin, here, touch), from, i, (moved) => stand(q, {}, 1, moved)) : bend && this.skins(skin, patchOf(skin, here, touch, FOREARMS[SIDES[1 - i]]), bend, i, hold, q, stand)
        const off = from && this.offTrunk(scene, limbs[i], (d) => flip(seen(turn, d))), at = flip(seen(place, touch)), out =
          // the round forms leave a hand on the back up to a centimetre off the shirt
          name === 'back' ? clamp(REST - gap(here, SIDES[i]).hand, -MOST, MOST) : name === 'hip' ? SPARED : 0
        return { ...(bend && { bend }), ...(slides && { slides }), touch: flip(hand.local(touch)), at: off ? along(at, plus(at, off.way), out) : at, ways: held(hand).map((d) => flip(seen(turn, d))), ...(off && { from, off: { way: off.way, gap: off.gap + out } }) }
      }
    }
    const hips = of('hip'), folded = of('cross'), behind = of('behind'), propped = of('propped')
    return { hip: hips('hip', 0), over: folded('over', 0), under: folded('under', 1), held: behind('held', 0), back: behind('back', 1), prop: propped('prop', 1), chin: propped('chin', 0) }
  }

  /** How far the cloth under a hand goes over what carries it when legs and trunk move. */
  private slides(skin: Skin, patch: number[], from: number[], i: number, stand: (moved: Moved) => World): Pin['slides'] {
    const { posture, by } = this.moves(i, (moved) => {
      const world = stand(moved), [x, y, z] = seen(this.shape.carrier(this.shape.trunkOf(world), from, i), middleOf(skin, world, patch))
      return [x * SIGN[i], y, z]
    }, stand)
    return { posture, by: by as Vec3[] }
  }

  /** How far the skin under an elbow goes over its bones when that arm bends and turns: by both, then by their squares. */
  private skins(skin: Skin, patch: number[], bend: [number, number], i: number, hold: Hold, q: number[], stand: (q: number[]) => World): Pin['slides'] {
    const at = (by: number[]) => {
      const to = q.map((v, k) => v + (by[k - (1 - i) * N - ELBOW] ?? 0)), world = stand(to), scene = this.scene(world, to, hold), other = this.limb(scene, to, 1 - i)
      const [x, y, z] = seen(this.carrier(scene, 'prop', i, other, undefined, bend).place, middleOf(skin, world, patch))
      return { posture: elbowOf(other), is: [x * SIGN[i], y, z] }
    }
    const still = at([]), ways = BENT.map((most, way) => [-1, 1].map((sign) => at(BENT.map((_, k) => (k === way ? sign * most : 0))).is))
    const rule = (of: (less: number, more: number, still: number, by: number) => number) => ways.map(([a, b], way) => still.is.map((v, c) => of(a[c], b[c], v, BENT[way])) as Vec3)
    return { posture: still.posture, by: [...rule((a, b, _, by) => (b - a) / (2 * by)), ...rule((a, b, v, by) => (a + b - 2 * v) / (2 * by * by))] }
  }

  /** What some numbers do for every part of `Shape.posture`, beside side `i`, from legs and trunk moved one after the other. */
  private moves(i: number, of: (moved: Moved) => number[], stand: (moved: Moved) => World): { posture: number[]; by: number[][] } {
    const at = (moved: Moved) => ({ posture: this.shape.posture(this.shape.trunkOf(stand(moved)), i), is: of(moved) })
    const legs = (leg: NonNullable<Moved['legs']>[number], own: boolean) => ({ legs: own === !i ? [leg] : [{}, leg] })
    const ways: ((v: number) => Moved)[] = [(abd) => legs({ abd }, true), (flex) => legs({ flex: 1.5 * flex }, true), (rot) => legs({ rot: 2 * rot }, true), (abd) => legs({ abd }, false), (flex) => legs({ flex: 1.5 * flex }, false), (rot) => legs({ rot: 2 * rot }, false), (twist) => ({ spine: { twist: 2 * twist } }), (side) => ({ spine: { side } }), (flex) => ({ spine: { flex } })]
    const found = ways.map((way) => { const [a, b] = [way(-MOVED), way(MOVED)].map(at); return { change: b.posture.map((v, k) => v - a.posture[k]), by: b.is.map((v, k) => v - a.is[k]) } }), square = ways.map((_, r) => ways.map((_, k) => found.reduce((s, { change }) => s + change[r] * change[k], r === k ? 1e-6 : 0)))
    const by = found[0].by.map((_, c) => linear(square, ways.map((_, r) => found.reduce((s, { change, by }) => s + change[r] * by[c], 0))))
    return { posture: at({}).posture, by: ways.map((_, k) => by.map((row) => row[k])) }
  }

  /** The hand under an elbow opens its thumb and then goes down until it is not in that arm: the arm that moves brings it a few millimetres back. */
  under(pins: Required<Fit>['pins'], gap: Gap): Pick<Required<Fit>, 'pins' | 'spread'> {
    const { closed } = this.clasps!.propped, stands = this.standing('propped')
    const { spread, deep } = SPREADS.map((spread) => ({ spread, deep: Math.max(...stands.map(({ q, stand }) => -gap(stand(q, { ...digits(closed, q[N + FIST] / QUARTER), stretch: spread }, 1), 'r').hand)) })).reduce((a, b) => (b.deep < a.deep - SPREADING ? b : a)), { at } = pins.prop
    return { spread, pins: { ...pins, prop: { ...pins.prop, at: along([0, 0, 0], at, 1 + clamp(deep, 0, MOST) / long(at)) } } }
  }

  /** The hand at the chin, put where it rests, moves away from the head by as much as it is in it, however that looks about. */
  chinned(gap: Gap): Pin {
    const pin = this.pins!.chin, stands = this.standing('propped'), deep = -Math.min(...stands.map(({ world, q: from, hold, stand }) => {
      const scene = this.scene(world, from, hold)
      let q = from
      for (let i = 0; i < PINNING; i++) q = this.pin(scene, q, LONG)
      return gap(stand(q), 'l').hand
    }))
    const trunk = this.shape.trunkOf(stands[0].world), off = (p: Vec3) => this.shape.fromHead(trunk, trunk.head.out(p))
    const slope = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]).map((e) => off(along(pin.at, plus(pin.at, e), 0.002)) - off(pin.at)) as Vec3
    return { ...pin, at: along(pin.at, plus(pin.at, slope), clamp(deep, 0, MOST) / long(slope)) }
  }

  /** The fingers of the hand below in folded arms open until none digs into the shirt; no finger opens alone. */
  flattened(gap: Gap): number[] {
    const stands = this.standing('cross')
    let open = DIGITS.map(() => 0)
    for (let round = 0; round < 4; round++) {
      const seen = stands.map(({ q, stand }) => gap(stand(q, opening(open), 1), 'r'))
      open = open.map((v, k) => (k ? clamp(v + (REST - Math.min(...seen.map(({ ends, middles }) => Math.min(ends[k], middles[k])))) / TRAVEL, 0, OPENS) : 0))
      for (const by of [1, -1]) for (let i = by > 0 ? 2 : 3; i > 0 && i < 5; i += by) open[i] = Math.max(open[i], open[i - by] - EVEN)
    }
    return open
  }

  /** How much nearer the elbows really are to what covers the trunk in every hold. */
  elbowed(gap: Gap): Elbows {
    const of = (way: keyof Elbows) => {
      const stands = this.standing(way)
      return [0, 1].map((i) => Math.max(0, ...stands.map(({ world, q, hold }) => {
        // far off, the two may speak of different places
        const real = gap(world, SIDES[i]).hand, scene = this.scene(world, q, hold), said = this.shape.elbow(scene.trunk, this.limb(scene, q, i))
        return Math.max(real, said) < AWAY ? Math.min(MOST, said - real) : 0
      }))) as [number, number]
    }
    return { hip: of('hip'), behind: of('behind'), cross: of('cross'), propped: of('propped') }
  }

  /** The same in the hold an arm is in. */
  private elbow(hold: Hold, i: number): number {
    if (!this.elbows) return 0
    const { hip, behind, cross, propped } = this.elbows, own = hold[SIDES[i]], prop = touching(hold[SIDES[1 - i]].face), k = hold.over === SIDES[i] ? 0 : 1
    return touching(own.hip) * hip[0] + touching(own.behind) * behind[k] + touching(own.face) * propped[0] + touching(own.cross) * mix(cross[k], propped[1], prop)
  }

  /** Metres that the round forms have the flat of a hand off the trunk. */
  private flatOff({ trunk }: Scene, { balls }: Limb, by: Vec3 = [0, 0, 0]): number {
    return FLAT_OF_HAND.reduce((s, k) => s + this.shape.fromTrunk(trunk, plus(balls[k].at, by)) - balls[k].radius, 0) / FLAT_OF_HAND.length
  }

  /** The same, and the way in which it gets more. */
  private offTrunk(scene: Scene, limb: Limb, as: (d: Vec3) => Vec3): { way: Vec3; gap: number } {
    const gap = this.flatOff(scene, limb), slope = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]).map((e) => this.flatOff(scene, limb, along([0, 0, 0], e, 0.002)) - gap) as Vec3
    return { way: as(along([0, 0, 0], slope, 1 / long(slope))), gap }
  }

  /** The piece of a hand by which it is held where it rests: the one that touches the upper arm, or else the middle of the palm. */
  private nearestTo(name: Pinned, { balls }: Limb, other: Limb): Ball {
    if (name === 'chin') return balls[ARM + HAND.finger]
    if (name !== 'over') return balls[ARM + HAND.palm]
    const gap = ({ at, radius }: Ball) => this.shape.fromArm(other, at) - radius
    return balls.filter((_, k) => k >= ARM && !BEYOND_KNUCKLES.includes(k)).reduce((a, b) => (gap(b) < gap(a) ? b : a))
  }

  /** What a resting hand goes along with, and what it turns with: its place on the trunk, the head, or the upper arm, the elbow or the hand of the other arm. */
  private carrier({ trunk }: Scene, name: Pinned, i: number, other: Arms, from?: number[], bend?: [number, number]): { place: Carrier; turn: Carrier } {
    const around = (place: Carrier) => ({ place, turn: ((p) => less(place(p), place([0, 0, 0]))) as Carrier }), [, , , chest] = trunk.spine
    if (from) return around(this.shape.carrier(trunk, from, i))
    if (name === 'over') return around((p) => other.upper.out(p))
    if (name === 'held') return around((p) => other.hand.out(p))
    // the arm below goes behind the one on top, and both hang from the chest
    if (name === 'under') return around((p) => chest.out(p))
    if (name === 'chin') return { place: (p) => trunk.head.out(p), turn: around((p) => chest.out(p)).turn }
    // the skin under an elbow goes with both halves of the arm, and a little with the turn of the hand
    const [upper, turned] = bend!, a = SIGN[1 - i] * other.pronation * turned, sin = Math.sin(a), cos = Math.cos(a)
    return around((p) => along(other.fore.out([p[0] * cos - p[2] * sin, p[1], p[2] * cos + p[0] * sin]), other.upper.out([p[0], p[1] - this.shape.form.upper, p[2]]), upper))
  }

  /** Where the hand of an arm rests. */
  private rest(scene: Scene, i: number, other: () => Arms): Rest | undefined {
    if (!this.pins) return
    const { hold } = scene, own = hold[SIDES[i]], away = hold[SIDES[1 - i]], top = hold.over === SIDES[i]
    const shares: Partial<Record<Pinned, number>> = { hip: touching(own.hip), chin: touching(own.face), [top ? 'over' : 'under']: touching(own.cross) * touching(away.cross), [top ? 'held' : 'back']: touching(own.behind) * touching(away.behind), prop: touching(own.cross) * touching(away.face) }
    const name = PINS.reduce((a, b) => ((shares[b] ?? 0) > (shares[a] ?? 0) ? b : a)), share = Math.min(1, shares[name] ?? 0)
    if (!share) return
    const { touch, at, ways, from, off, slides, bend } = this.pins[name], flip = ([x, y, z]: Vec3): Vec3 => [x * SIGN[i], y, z], { place, turn } = this.carrier(scene, name, i, from || name === 'chin' ? (undefined as never) : other(), from, bend)
    const says = slides ? said(bend ? elbowOf(other()) : this.shape.posture(scene.trunk, i), slides.posture) : [], slid = [0, 1, 2].map((c) => (slides ? slides.by.reduce((s, by, k) => s + by[c] * says[k], 0) : 0)) as Vec3, far = long(slid), here = plus(at, along([0, 0, 0], slid, Math.min(1, SLIDES / (far || 1)))), out = off ? dot(less(here, at), off.way) : 0
    return { name, touch: flip(touch), at: name === 'held' && scene.rested[i] < 1 ? outOf(place(flip(here)), other(), SIGN[1 - i], OUTSIDE * (1 - scene.rested[i])) : place(flip(here)), ways: ways.map((d) => turn(flip(d))), share, turned: name === 'chin' ? TURNING : name === 'prop' ? BEARING : TURNED, ...(off && { off: { way: turn(flip(off.way)), gap: off.gap + out - (name === 'hip' ? clamp(this.followed(scene, i, DIGITS.length), -GOES, GOES) : 0) } }) }
  }

  /** Millimetres that a hand is from where it rests, and that it is turned away from how it lay. */
  private unrested(hand: Limb['hand'], { touch, at, ways, turned }: Rest, firm = 1): number[] {
    return [...less(hand.out(touch), at).map((d) => d * 1000 * firm), ...held(hand).flatMap((d, k) => less(d, ways[k]).map((d) => d * 100 * turned))]
  }

  /** Millimetres that the forearm of a hand holding the other wrist, or folded over the other arm, is too deep in that other hand: a trunk that turns brings it there. */
  private pressed(limbs: Limb[], i: number): number[] {
    return limbs[1 - i].balls.slice(ARM).map(({ at, radius }) => Math.max(0, radius - WEIGHING - this.shape.fromArm(limbs[i], at)) * 1000)
  }

  /** The hands that rest, put exactly where they rest: they go along with what carries them and never slide on it. */
  private pin(scene: Scene, q: number[], dt: number): number[] {
    const { hold } = scene, top = hold.over === 'l' ? 0 : 1
    // first the one that carries the other; an elbow makes room for the arm that props it
    return (hold.l.face || hold.r.face ? [[0, 1]] : [[1 - top], [top]]).reduce((q, arms) => this.placed(scene, q, arms, dt), q)
  }

  private placed(scene: Scene, q: number[], given: number[], dt: number): number[] {
    const at = (q: number[]) => { const limbs = [0, 1].map((i) => this.limb(scene, q, i)); return { limbs, rests: [0, 1].map((i) => this.rest(scene, i, () => limbs[1 - i])) } }, { limbs, rests } = at(q), arms = given.filter((i) => scene.rested[i])
    for (const i of given) {
      const off = rests[i]?.off
      if (!off) this.lift[i] = 0
      else {
        // cloth comes out over a hip that carries, and the hand on it with it, slowly; on its way there it is still far off, and that is nothing to make up for
        // asked where it is laid: the arm may just have been taken out of the shirt by its elbow, and the hand with it
        const there = scene.rested[i] === 1, by = there ? off.gap - this.flatOff(scene, limbs[i], less(this.lifted(rests[i]!, i), limbs[i].hand.out(rests[i]!.touch))) : -this.lift[i], most = mix(ARRIVING, Math.abs(by) > BURIED ? SURFACING : LIFTING, there ? clamp(this.rested / FINDING, 0, 1) : 0) * dt
        this.lift[i] = clamp(this.lift[i] + clamp(by, -most, most), -LIFT, LIFT)
      }
    }
    if (!arms.length) return q
    const joints = arms.flatMap((i) => Array.from({ length: FIST }, (_, k) => i * N + k))
    const light = joints.map((j) => (rests[Math.floor(j / N)]!.name === 'chin' && j % N < 2 ? UPPER_LIGHT : LIGHT) ** 2)
    const from = arms.map((i) => this.unplaced(limbs[i], rests[i]!, i).map((v) => v * (1 - scene.rested[i])))
    const off = (q: number[]) => {
      const { limbs, rests } = at(q)
      // on the way there it is asked to be as far as it has got
      return arms.flatMap((i, a) => [...this.unplaced(limbs[i], rests[i]!, i).map((v, k) => v - from[a][k]), ...this.into(scene, limbs[i], i).map((v) => v * 1000 * (rests[i]!.off ? 1 : YIELDING)), ...(['held', 'over'].includes(rests[i]!.name) ? this.pressed(limbs, i) : [])])
    }
    const q0 = q, cost = (q: number[], e: number[]) => dots(e, e) + joints.reduce((s, j, k) => s + light[k] * ((q[j] - q0[j]) / deg) ** 2, 0)
    let now = q, e = off(now)
    for (let round = 0; round < PINNING; round++) {
      const was = cost(now, e), J = joints.map((j) => off(now.map((v, k) => (k === j ? v + 0.1 * deg : v))).map((v, k) => (v - e[k]) / 0.1))
      const rest = [...e], solved = () => linear(J.map((a, r) => J.map((b, c) => dots(a, b) + (r === c ? light[r] : 0))), J.map((row, r) => dots(row, rest) + light[r] * ((now[joints[r]] - q[joints[r]]) / deg)))
      const to = (step: number[]) => joints.map((j, k) => now[j] - clamp(step[k], -12, 12) * deg), first = to(solved()), next = [...now]
      // a joint at its end gives no more: the others do its share
      first.forEach((v, k) => {
        const end = clamp(v, low(joints[k]), high(joints[k]))
        if (end === v) return
        const by = (end - now[joints[k]]) / deg
        J[k].forEach((slope, r) => (rest[r] += slope * by))
        J[k].fill(0)
      })
      const then = to(solved())
      joints.forEach((j, k) => (next[j] = clamp(J[k].some((v) => v) ? then[k] : first[k], low(j), high(j))))
      // a step that leads up is made shorter
      let there = next, left = off(there)
      for (let i = 0; i < HALVINGS && cost(there, left) >= was; i++) (there = there.map((v, j) => mix(now[j], v, 0.4))), (left = off(there))
      if (cost(there, left) >= was) break
      ;(now = there), (e = left)
    }
    return now
  }

  /** A hand is put on its place only once it is beside it, 0 to 1: from further off the way there leads through whatever is between. */
  private near({ hand }: Limb, { name, touch, at }: Rest, i: number): number {
    const from = (name === 'held' ? FROM_BEHIND : FROM) + REACHES * Math.max(0, this.late[i] - CAUGHT_FOR)
    return clamp((from - long(less(hand.out(touch), at))) / (FROM - UPON), 0, 1)
  }

  /** How far the wrist still is from the hand behind the back that is to hold it, 0 to 1: that one is open for it, and closes once it is there. */
  private opened(scene: Scene, q: number[]): number {
    const top = scene.hold.over === 'l' ? 0 : 1, limbs = [0, 1].map((i) => this.limb(scene, q, i)), rest = this.rest(scene, top, () => limbs[1 - top])
    return rest?.name === 'held' ? clamp(Math.max((long(less(limbs[top].hand.out(rest.touch), rest.at)) - INSIDE) / CLOSES, 1 - scene.rested[top]), 0, 1) : 1
  }

  /** Where a hand rests, as far out as the cloth is now. */
  private lifted({ at, off }: Rest, i: number): Vec3 {
    return off ? along(at, plus(at, off.way), this.lift[i]) : at
  }

  /** How far a hand is from where it rests, as firmly as that is asked. */
  private unplaced({ hand }: Limb, rest: Rest, i: number): number[] {
    return this.unrested(hand, { ...rest, at: this.lifted(rest, i) }, rest.off ? PLACED : 1)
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
    if (way === 'behind') while (thumb < ROUND_WRIST && at([thumb, ...open.slice(1)]).ends[0] < BEND) thumb += 0.05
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
    const { hold } = scene, own = hold[SIDES[i]], other = hold[SIDES[1 - i]], behind = hold.over === SIDES[i] ? 0 : touching(own.behind) * touching(other.behind) * (1 - ease(this.open)), propped = touching(own.cross) * touching(other.face)
    const folded = hold.over === SIDES[i] ? touching(own.cross) * touching(other.cross) : 0, share = Math.max(behind, propped, folded)
    const clasp = this.clasps?.[share === behind ? 'behind' : share === propped ? 'propped' : 'folded']
    if (!clasp || !share) return {}
    const tips = this.tips(this.limb(scene, q, i), this.limb(scene, q, 1 - i)), closed = clasp.closed.map((v, d) => v + (d ? clamp((tips[d - 1] - clasp.tips[d - 1] - ROOMY * propped) / TRAVEL, -0.3, 0.03) : 0))
    return { ...digits(closed, q[i * N + FIST] / QUARTER, share), ...(propped ? { stretch: propped * this.spread } : behind && { stretch: behind * this.tuck }) }
  }

  /** What the rule of a hand on the hip says for one digit, or after them for the palm. */
  private followed({ trunk }: Scene, i: number, which: number): number {
    const { follows } = this
    return follows ? said(this.shape.posture(trunk, i), follows.posture).reduce((s, v, k) => s + v * follows.by[k][which], 0) : 0
  }

  /** The digits of an arm: round what they hold, or flat on the hip. */
  private digits(scene: Scene, q: number[], i: number): Arm {
    const { hold } = scene, share = touching(hold[SIDES[i]].hip), under = hold.over === SIDES[i] ? 0 : touching(hold.l.cross) * touching(hold.r.cross)
    if (under) return opening(this.below, under)
    if (!share) return this.clasping(scene, q, i)
    const more = DIGITS.map((_, d) => clamp(this.followed(scene, i, d), FOLLOWED[0], FOLLOWED[1]))
    // a hand that lives closes a little more or less than the one that was laid
    const fist = (this.holds.hip[0][FIST] - q[i * N + FIST]) / QUARTER
    return Object.fromEntries([...Object.entries(this.flat), ...DIGITS.map((d, k) => [d, (this.flat[d] ?? 0) + fist + more[k]] as const)].map(([k, v]) => [k, v * share]))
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
  /** metres that each hand on the trunk is further out than where it was laid */
  private lift = [0, 0]
  /** how far each hand was put on its place in the tick before */
  private put = [0, 0]
  /** seconds that each hand should have been where it rests and is not */
  private late = [0, 0]
  /** seconds that every hand has rested */
  private rested = FINDING
  /** how far the hand is open that is to hold the other wrist behind the back, 0 to 1 */
  private open = 0
  /** how far the arm on top was folded in the tick before, and how much it is on its way out, 0 to 1 */
  private folded = 0
  private unfolding = 0
  /** the side whose hand is between chin and folded arms */
  private chin?: Side
  /** the arms of the tick before */
  private last?: number[]
  /** the arms as they were drawn last, and for how long each hand has rested, 0 to 1 */
  private drawn?: number[]
  private calm = [0, 0]
  /** arms that were somebody else's until now, and how much they still are from what this body asks for */
  private taken?: { arms: number[]; gap?: number[]; at: number }

  /** The arms were somebody else's for a while: nothing is left of the last correction. */
  forget(): void {
    this.kept.fill(0)
    this.found = this.kept.map(() => 0)
    this.pace.fill(0)
    this.lift.fill(0)
    this.rested = FINDING
    this.open = 0
    this.last = undefined
    this.taken = undefined
  }

  /** Hanging arms as they are, to go on from. */
  take(l: Arm, r: Arm): void {
    this.taken = { arms: numbers(l, r), at: 0 }
  }

  /** Arms on their way from where they were taken over. */
  private handed(q: number[], dt: number): number[] {
    const { taken } = this
    if (!taken) return q
    taken.gap ??= taken.arms.map((v, i) => v - q[i])
    taken.at += dt / HANDED
    if (taken.at >= 1) this.taken = undefined
    const left = 1 - ease(taken.at)
    return q.map((v, i) => v + taken.gap![i] * left)
  }

  private scene(world: World, q: number[], hold: Hold, near: Ball[] = []): Scene {
    const { worn } = this, held = worn ? LYING.flatMap((way) => { const share = ease(Math.max(hold.l[way], hold.r[way])); return share ? [{ reach: worn[way].reach, share, mirrored: hold.over === 'r' }] : [] }) : []
    const scene: Scene = { trunk: this.shape.covered(this.shape.trunkOf(world), held), chest: world.rotation[CHEST], hold, arms: true, hands: true, head: [q[3] > 55 * deg, q[N + 3] > 55 * deg], near, press: [[], []], lie: [0, 1].map((i) => this.lie(hold, i)), open: 0, rested: [1, 1] }
    const [a, b] = [this.limb(scene, q, 0), this.limb(scene, q, 1)]
    scene.rested = [a, b].map((limb, i) => { const rest = this.rest(scene, i, () => [a, b][1 - i]); return rest ? rest.share * this.near(limb, rest, i) : 0 })
    // a hand goes under an elbow once the other one is at the chin: before that the elbow is still on its way
    if (hold.l.face !== hold.r.face) for (const i of [0, 1]) if (hold[SIDES[1 - i]].face) scene.rested[i] = Math.min(...scene.rested)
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
      // on its way there a hand under an elbow does not hold it yet
      const other = limbs[1 - i], prop = touching(scene.hold[SIDES[i]].cross) * touching(scene.hold[SIDES[1 - i]].face) * (this.last ? scene.rested[i] : 1), folded = scene.hold.over === SIDES[i] ? touching(l.cross) * touching(r.cross) : 0, bony = Math.max(behind, PRESSED_PALM * prop, Math.max(PRESSED_PALM, BONY - this.grasp) * folded) - this.spare.propped * prop - (scene.hold.over === SIDES[i] ? 0 : this.spare.cross * touching(l.cross) * touching(r.cross))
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
    const chin = own.face ? this.rest(scene, i, () => limb) : undefined
    if (chin) for (const d of this.unrested(limb.hand, chin)) push(d / 1000, RESTED * chin.share)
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
    for (const i of [0, 1]) {
      const rest = scene.rested[i] ? this.rest(scene, i, () => limbs[1 - i]) : undefined
      if (rest) for (const d of this.unrested(limbs[i].hand, rest)) push(d / 1000, RESTED * rest.share)
    }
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
    return this.descend(scene, wish, q, of(1 - first).filter((i) => (known && !this.pins ? ROOM.includes(i) : i % N <= WRIST)), known ? Math.max(rounds, FOLLOWS) : rounds, known ? STAY : stay, false, known ? 8 : 9)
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
      if (this.chin) {
        const [from, long] = FROM_CHIN[k === 2 ? 'turn' : k === ELBOW ? 'elbow' : 'rest'][this.chin === side ? 0 : 1]
        return mix(propped[this.chin][s][k], folded[this.chin][s][k], ease((hold[this.chin].cross - from) / long))
      }
      // both forearms are across the belly before the upper arms come up: the other way about, they reach out ahead
      const folds = !other.cross ? me.cross : me.cross / (k === 2 ? TURNED_BY[over ? 0 : 1] : k === 3 ? BENT_BY[over ? 0 : 1] : 1), fold = mix(folds, me.cross, this.unfolding)
      const share = WAYS.map((w) => ease(w === 'cross' ? fold : w === 'behind' && k === 3 ? (me.behind - BENDS_AT) / (1 - BENDS_AT) : me[w])), sum = share.reduce((a, b) => a + b), all = Math.max(1, sum)
      const at = [
        mix(mix(folded[away][s][k], folded[hold.over][s][k], ease(other.cross)), propped[away][s][k], ease(other.face)),
        hip[s][k],
        mix(face[s][k], propped[side][s][k], ease(other.cross)),
        front[hold.over][s][k],
        behind[hold.over][s][k] * (k === FIST && !over ? 1 - ease(this.open) : 1),
      ]
      const wide = (w: Way) => 4 * ease(me[w]) * (1 - ease(me[w])), swung = ease(me.cross), round = over && k === 0 ? 14 * deg * (wide('front') - wide('behind')) + SWINGS * (1 - this.unfolding) * deg * 6.75 * swung * swung * (1 - swung) : 0
      const straight = (v * (all - sum) + at.reduce((t, a, w) => t + a * share[w], 0)) / all + round
      // the straight way between back and front goes through the body
      const back = ease(me.behind), second = over ? ease(other.behind) : 0, beside = back * (1 - back) * mix(4, 6.75 * (1 - back), second)
      return (k < BESIDE.length ? mix(straight, BESIDE[k] * deg, beside) : straight) - (k ? 0 : (over ? BEYOND : ROUND_HIP) * deg * 6.75 * back * back * (1 - back))
    })
  }

  /** The two arms, moved as little as the body asks for. `world` is the pose they would have had, `near` what is close of other people. */
  free(world: World, l: Arm, r: Arm, hold: Hold, dt: number, near: Ball[] = []): { l: Arm; r: Arm } {
    const folded = hold[hold.over].cross
    this.unfolding = clamp(this.unfolding + (folded < this.folded ? dt : -dt) / UNFOLDS, 0, 1)
    this.folded = folded
    this.chin = SIDES.find((s, i) => { const { cross, face } = hold[s]; return cross > 0 && cross < 1 && (face > 0 || this.chin === s) && hold[SIDES[1 - i]].cross === 1 && hold.over === s })
    const wish = this.wish(numbers(l, r), hold), scene = this.scene(world, wish.map((v, i) => v + this.kept[i]), hold, near)
    // it is not snatched there from beside it
    scene.rested = this.put = scene.rested.map((share, i) => (this.last ? Math.min(share, this.put[i] + dt / SETTLING) : share))
    // what an arm went round on its way is behind it when it arrives: held on to, it leaves the elbow in the other arm for seconds
    const coming = (i: number) => (scene.rested[i < N ? 0 : 1] < 1 ? (1 - scene.rested[i < N ? 0 : 1]) ** 2 : 1)
    // only on the way: worked out at rest, the hands find each other better without
    scene.open = touching(hold.l.behind) * touching(hold.r.behind)
    const resting = SIDES.every((s, i) => scene.rested[i] === 1 || WAYS.every((w) => !hold[s][w])) && scene.rested.some((v) => v)
    // between chin and folded arms the way is known to be clear, and a search would take the hand to the wrong side of the other arm
    if (this.chin) this.found.fill(0)
    else if (this.tick++ % (resting ? RESTING : EVERY) === 0) {
      // the answer hardly moves from one time to the next: it goes on from there
      // a head turns and nods: the hand at it follows with the wrist too
      const face = hold.l.face || hold.r.face, joints = face || scene.rested.some((v) => v) ? ALL : ROOM, stay = face ? 1 : STAY
      let best = this.settle(scene, wish, wish.map((v, i) => v + this.found[i]), joints, 1, stay)
      // far from what was wished: perhaps it is caught on the wrong side of the body
      const far = Math.max(...this.found.map(Math.abs)) / deg
      if (far > 6 && best.cost > CAUGHT && this.tick % (EVERY * 8) === 1) {
        const fresh = this.settle(scene, wish, wish, joints, RESCUE, stay)
        if (fresh.cost < best.cost * 0.9) best = fresh
      }
      this.found = best.q.map((v, i) => (v - wish[i]) * coming(i))
    }
    // a hand that has to go round the body goes there at the speed of a hand, the one at the chin as the head goes; an elbow between hands that rest takes its time
    this.late = this.late.map((s, i) => (WAYS.some((w) => hold[SIDES[i]][w] === 1) && scene.rested[i] < 1 && this.pins ? s + dt : 0))
    this.rested = resting ? this.rested + dt : 0
    const soon = resting ? mix(QUICK, 1.5, clamp(this.rested / FINDING, 0, 1)) : hold.l.face || hold.r.face ? SOON : 9
    this.kept = this.kept.map((v, i) => {
      const wanted = (this.found[i] * coming(i) - v) * (coming(i) < 1 ? SOON : soon), pushed = clamp(wanted, this.pace[i] - PUSH * dt, this.pace[i] + PUSH * dt)
      this.pace[i] = clamp(pushed, -FASTEST, FASTEST)
      return v + this.pace[i] * dt
    })
    const back = hold.l.behind || hold.r.behind ? leaning(world) - BACK * deg : -Infinity
    const slow = this.slower(wish.map((v, i) => clamp(v + this.kept[i], i % N ? low(i) : Math.max(low(i), back), high(i))), SWIFT * dt), out = this.clear(scene, slow), settled = Math.min(...scene.rested), apart = settled < 1 ? this.part(scene, out) : out
    const q = this.yielding(scene, this.slower(this.pin(scene, apart.map((v, i) => mix(v, out[i], settled)), dt), PARTING * dt))
    const open = this.opened(scene, q)
    this.open = this.last ? clamp(open, this.open - dt / CLOSING, this.open + dt / CLOSING) : open
    this.last = q
    this.kept = q.map((v, i) => v - wish[i])
    const shown = this.handed(this.calmed(scene, q, dt), dt)
    return { l: { ...l, ...armOf(shown, 0), ...this.digits(scene, q, 0) }, r: { ...r, ...armOf(shown, N), ...this.digits(scene, q, 1) } }
  }

  /**
   * What is worked out for an arm goes to and fro a little from tick to tick, between places as good. It is drawn going there softly, but not through the body.
   * Of an arm whose hand rests only the elbow does, round the line from shoulder to hand: the hand stays where it is. An elbow that lies in the other hand is not touched.
   */
  private calmed(scene: Scene, q: number[], dt: number): number[] {
    const { drawn } = this, { hold } = scene
    this.calm = this.calm.map((v, i) => (scene.rested[i] === 1 ? Math.min(1, v + dt / SETTLING) : 0))
    if (!drawn) return (this.drawn = q)
    return (this.drawn = [0, 1].flatMap((i) => {
      const calm = this.calm[i], own = q.slice(i * N, i * N + N), arm = (own: number[]) => this.limb(scene, i ? [...q.slice(0, N), ...own] : [...own, ...q.slice(N)], i)
      const by = own.slice(0, FIST).map((v, k) => (drawn[i * N + k] - v) * (1 - SOFTLY)), went = (by: number[]) => own.map((v, k) => (k < FIST ? clamp(v + by[k], low(k), high(k)) : v))
      if (calm) {
        const hand = (own: number[]) => ([[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]).flatMap((p) => arm(own).hand.out(p)), at = hand(own), J = by.map((_, j) => hand(own.map((v, k) => (k === j ? v + 1e-3 : v))).map((v, k) => (v - at[k]) / 1e-3))
        const round = linear(J.map((a, r) => J.map((b, c) => STAYS * dots(a, b) + (r === c ? 1 : 0))), by), holds = touching(hold[SIDES[i]].face) * touching(hold[SIDES[1 - i]].cross)
        return went(by.map((v, k) => mix(v, round[k] * (1 - holds), calm)))
      }
      const deep = (share: number) => Math.max(...this.into(scene, arm(went(by.map((v) => v * share))), i)), most = Math.max(deep(0), DEEPER)
      let [from, to] = [0, 1]
      if (deep(1) > most) for (let k = 0; k < 6; k++) deep((from + to) / 2) > most ? (to = (from + to) / 2) : (from = (from + to) / 2)
      else from = 1
      return went(by.map((v) => v * from))
    }))
  }

  /** While an arm is on its way, the one below waits rather than go further into the other than it was. */
  private yielding(scene: Scene, q: number[]): number[] {
    const { last } = this, top = scene.hold.over === 'l' ? 0 : 1
    if (!last || !scene.arms || Math.min(...scene.rested) === 1) return q
    const deep = (q: number[]) => -least(this.apart(scene, [0, 1].map((i) => this.limb(scene, q, i)))), most = Math.max(deep(last), 0.001)
    let slow = q
    for (const share of [0.5, 0.25, 0]) {
      if (deep(slow) <= most) break
      slow = q.map((v, i) => (i < N === (top === 1) ? mix(last[i], v, share) : v))
    }
    return slow
  }

  /** Neither arm turns by more than its share of `most` since the tick before. */
  private slower(q: number[], most: number): number[] {
    const { last } = this
    if (!last) return q
    const share = [0, N].map((s) => Math.min(1, most / (Math.hypot(q[s] - last[s], q[s + 1] - last[s + 1]) + Math.abs(q[s + 2] - last[s + 2]) / 2 + Math.abs(q[s + 3] - last[s + 3]) + 1e-9)))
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

  /** How deep each piece of an arm is in trunk and head, metres. */
  private into({ trunk, hold, press, lie, head, rested }: Scene, limb: Limb, i: number): number[] {
    const { balls } = limb, own = hold[SIDES[i]], loose = clamp((1 - Math.max(...WAYS.map((w) => own[w]))) / 0.15, 0, 1), hand = mix(lie[i] - REST, PASSING, loose), rests = this.rests(hold, i)
    // a hand at rest is where it should be
    const lying = Math.sqrt(1 - rested[i]), inTrunk = [Math.max(0, PASSING * loose + this.elbow(hold, i) - this.shape.elbow(trunk, limb)), ...[...SUNK, ...press[i]].map((k) => (k >= ARM && !lying ? 0 : (k < ARM ? 1 : lying) * Math.max(0, (k < ARM ? PASSING * loose - rests : hand) + balls[k].radius * 0.95 - this.shape.fromTrunk(trunk, balls[k].at))))]
    return head[i] ? [...inTrunk, ...balls.slice(ARM - 1).map(({ at, radius }) => Math.max(0, radius - this.shape.fromHead(trunk, at)))] : inTrunk
  }

  /** The same squared, over all its pieces. */
  private sunk(scene: Scene, limb: Limb, i: number): number {
    return this.into(scene, limb, i).reduce((s, v) => s + v * v, 0)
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
    // where one holds the other they lie on each other; to be folded, only once both are there
    const room = SPARE * (1 - touching(hold[SIDES[top]].cross) * Math.max(touching(hold[SIDES[1 - top]].face), touching(hold[SIDES[1 - top]].cross) * Math.min(...scene.rested))) - 5e-4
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

/** Down a hand, and towards its thumb. */
const held = (hand: Limb['hand']): Vec3[] => { const at = hand.out([0, 0, 0]); return [less(hand.out([0, -1, 0]), at), less(hand.out([0, 0, 1]), at)] }
/** A point of the world as what carries it sees it. */
function seen(carrier: Carrier, p: Vec3): Vec3 {
  const o = carrier([0, 0, 0]), [x, y, z] = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]).map((e) => less(carrier(e), o))
  return linear([0, 1, 2].map((c) => [x[c], y[c], z[c]]), less(p, o)) as Vec3
}

/** How far a piece is above the middle of a forearm, metres. */
function above({ elbow, wrist }: Limb, { at }: Ball): number {
  const fore = less(wrist, elbow)
  return at[1] - along(elbow, wrist, clamp(dot(less(at, elbow), fore) / dot(fore, fore), 0, 1))[1]
}
