/** The skin of one person as a few round forms, near enough to say how far a hand is from it. Metres, from the skin at rest. */
import { DIGITS, learnedRotations } from '../body/learnedJoints.ts'
import { forward, type World } from '../body/pose.ts'
import { mul, rotate, rx, ry, rz, IDENTITY, type Quat } from '../body/quat.ts'
import { bone, BONES } from '../body/skeleton.ts'
import { vertexNormals } from '../person/part.ts'
import type { Vec3 } from '../person/vec.ts'
import type { Skin } from './skin.ts'

const TURNS = 36, LEVEL = 0.02, HEAD = bone('head')
const CLAVICLE = bone('clavicle_l'), SHOULDER = bone('upperarm_l')
/** metres round the elbow where both halves of the arm share the skin */
const ROUND = 0.055
/** radians between two samples of how far the girdle goes up with the arm */
const LIFT = 0.1
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const along = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export const less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const long = (a: Vec3) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
export const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

/** The two nearest points of two straight pieces. */
function nearest(a: Vec3, b: Vec3, c: Vec3, d: Vec3): [Vec3, Vec3] {
  const u = less(b, a), v = less(d, c), w = less(a, c), uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), uw = dot(u, w), vw = dot(v, w)
  let s = clamp((uv * vw - vv * uw) / (uu * vv - uv * uv || 1), 0, 1)
  const t = clamp((uv * s + vw) / vv, 0, 1)
  s = clamp((uv * t - uw) / uu, 0, 1)
  return [along(a, b, s), along(c, d, t)]
}

/** Metres from a point to the skin of a hand, of which `balls` are the pieces from `first` on. */
function outsideHand(p: Vec3, balls: Ball[], first = 0): number {
  const far = long(less(p, balls[first].at))
  if (far > 0.25) return far - 0.15
  let best = 1
  for (const [i, k] of JOINED) {
    const { at: a, radius } = balls[first + i], { at: b, radius: end } = balls[first + k], x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], u = p[0] - a[0], v = p[1] - a[1], w = p[2] - a[2]
    const t = clamp((u * x + v * y + w * z) / (x * x + y * y + z * z), 0, 1), dx = u - x * t, dy = v - y * t, dz = w - z * t
    best = Math.min(best, Math.sqrt(dx * dx + dy * dy + dz * dz) - radius - (end - radius) * t)
  }
  for (let k = first; k < balls.length; k++) {
    const { at, radius } = balls[k], x = p[0] - at[0], y = p[1] - at[1], z = p[2] - at[2]
    best = Math.min(best, Math.sqrt(x * x + y * y + z * z) - radius)
  }
  return best
}

/** The outline of an upright part, level by level, as far as the skin reaches in each direction. */
interface Outline {
  low: number
  middle: number[]
  reach: Float32Array[]
  /** the furthest it reaches, and where its middle is on the whole */
  most: number
  centre: number
}

/** With `known` the outline goes round the middles of that one, level by level. */
function outline(points: Vec3[], low: number, high: number, known?: Outline): Outline {
  const middle: number[] = [], reach: Float32Array[] = []
  for (let y = low; y <= high + 1e-6; y += LEVEL) {
    const near = points.filter((p) => Math.abs(p[1] - y) < LEVEL)
    const zs = near.map((p) => p[2]), z = known?.middle[middle.length] ?? (near.length ? (Math.min(...zs) + Math.max(...zs)) / 2 : (middle.at(-1) ?? 0))
    const out = new Float32Array(TURNS)
    for (const p of near) {
      const k = Math.round((Math.atan2(p[0], p[2] - z) / (2 * Math.PI)) * TURNS + TURNS) % TURNS
      out[k] = Math.max(out[k], Math.hypot(p[0], p[2] - z))
    }
    middle.push(z)
    reach.push(out)
  }
  // rows of skin lie up to 5 cm apart: a place without any is between the rows above and below, or else between its neighbours
  const found = reach.map((r) => r.slice())
  reach.forEach((out, i) => {
    if (!found[i].some((v) => v)) return
    for (let k = 0; k < TURNS; k++) if (!out[k]) {
      const under = [1, 2].find((d) => found[i - d]?.[k]), over = [1, 2].find((d) => found[i + d]?.[k])
      if (under && over) out[k] = (found[i - under][k] * over + found[i + over][k] * under) / (under + over)
    }
    const known = out.slice()
    for (let k = 0; k < TURNS; k++) if (!out[k]) {
      let a = 1, b = 1
      while (a < TURNS && !known[(k + TURNS - a) % TURNS]) a++
      while (b < TURNS && !known[(k + b) % TURNS]) b++
      out[k] = (known[(k + TURNS - a) % TURNS] * b + known[(k + b) % TURNS] * a) / (a + b)
    }
  })
  return { low, middle, reach, most: Math.max(...reach.map((r) => Math.max(...r))), centre: middle.reduce((s, z) => s + z, 0) / middle.length }
}

/** Per level and direction of an outline the middle of what its points carry; where there is none, that of the nearest direction. */
function spread(points: Vec3[], carried: number[], { low, middle }: Outline): Float32Array[] {
  return middle.map((z, i) => {
    const sum = new Float32Array(TURNS), count = new Float32Array(TURNS), y = low + i * LEVEL
    points.forEach((p, v) => {
      if (Math.abs(p[1] - y) >= LEVEL) return
      const k = Math.round((Math.atan2(p[0], p[2] - z) / (2 * Math.PI)) * TURNS + TURNS) % TURNS
      sum[k] += carried[v]
      count[k]++
    })
    return sum.map((_, k) => {
      for (let d = 0; d <= TURNS / 2; d++) {
        const a = (k + d) % TURNS, b = (k + TURNS - d) % TURNS, n = count[a] + count[b]
        if (n) return (sum[a] + sum[b]) / n
      }
      return 0
    })
  })
}

/** Metres outside the outline, less than nothing inside. Above and below it: far away, or with `capped` round the end. Asked many thousand times a second, so it goes without a list. */
function outside({ low, middle, reach, most, centre }: Outline, x: number, y: number, deep: number, capped = false): number {
  // well away from it, only how wide it can be matters
  const round = Math.sqrt(x * x + (deep - centre) * (deep - centre))
  if (capped && round > most + 0.1) return round - most
  const last = reach.length - 1.001, wanted = (y - low) / LEVEL, at = clamp(wanted, 0, last)
  if (at !== wanted && !capped) return 1
  const i = Math.floor(at), f = at - i, z = middle[i] * (1 - f) + middle[i + 1] * f
  const turn = (Math.atan2(x, deep - z) / (2 * Math.PI)) * TURNS + TURNS, k = Math.floor(turn), g = turn - k, a = k % TURNS, b = (k + 1) % TURNS, under = reach[i], above = reach[i + 1]
  const from = Math.sqrt(x * x + (deep - z) * (deep - z)), over = Math.abs(wanted - at) * LEVEL, wide = (under[a] * (1 - g) + under[b] * g) * (1 - f) + (above[a] * (1 - g) + above[b] * g) * f
  if (over) {
    const aside = Math.max(0, from - wide)
    return Math.sqrt(aside * aside + over * over)
  }
  // near an end the way out is through that end: no step there for a search to be caught on
  return capped ? Math.max(from - wide, -Math.min(wanted, last - wanted) * LEVEL) : from - wide
}

/** a round piece of a hand, from the wrist of a left arm that hangs */
export interface Ball { at: Vec3; radius: number }
/** A turned place: takes points of the world into its own frame. */
class Frame {
  readonly at: Vec3
  readonly x: Vec3
  readonly y: Vec3
  readonly z: Vec3
  constructor(at: Vec3, [x, y, z, w]: Quat) {
    this.at = at
    this.x = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)]
    this.y = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)]
    this.z = [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]
  }
  local(p: Vec3): Vec3 {
    const { at, x, y, z } = this, a = p[0] - at[0], b = p[1] - at[1], c = p[2] - at[2]
    return [a * x[0] + b * x[1] + c * x[2], a * y[0] + b * y[1] + c * y[2], a * z[0] + b * z[1] + c * z[2]]
  }
  /** back into the world */
  out(p: Vec3): Vec3 {
    const { at, x, y, z } = this, a = p[0], b = p[1], c = p[2]
    return [at[0] + a * x[0] + b * y[0] + c * z[0], at[1] + a * x[1] + b * y[1] + c * z[1], at[2] + a * x[2] + b * y[2] + c * z[2]]
  }
}

/** Where each part of an arm is; `sign` is 1 on the left, `bend` the two looks it is between, `point` metres from the elbow to its point. Most questions are about a few of these only, so what stands round the bones is found when somebody asks. */
export class Limb {
  readonly sign: number
  readonly shoulder: Vec3
  readonly elbow: Vec3
  readonly wrist: Vec3
  readonly hand: Frame
  readonly bend: { looks: Form['arms']; share: number }
  readonly point: number
  readonly pronation: number
  private readonly bones: Bones
  private readonly piece: (k: number) => Ball
  private known: { upper?: Frame; fore?: Frame; along?: Ball[]; balls?: Ball[] } = {}
  private readonly found: Ball[] = []

  constructor(bones: Bones, sign: number, looks: Form['arms'], share: number, piece: (k: number) => Ball) {
    this.sign = sign
    this.shoulder = bones.shoulder
    this.elbow = bones.elbow
    this.wrist = bones.wrist
    this.hand = bones.hand
    this.bend = { looks, share }
    this.point = mix(looks[0].point, looks[1].point, share)
    this.pronation = bones.pronation
    this.bones = bones
    this.piece = piece
  }

  get upper(): Frame {
    return (this.known.upper ??= new Frame(this.shoulder, this.bones.upper))
  }

  get fore(): Frame {
    return (this.known.fore ??= new Frame(this.elbow, this.bones.fore))
  }

  /** The pieces of the forearm. */
  get along(): Ball[] {
    const { looks, share } = this.bend
    return (this.known.along ??= FORE.map((t, i) => ({ at: along(this.elbow, this.wrist, t), radius: mix(looks[0].thick[i], looks[1].thick[i], share) })))
  }

  /** One piece of the hand, in the order of `HAND`. */
  of(k: number): Ball {
    return (this.found[k] ??= this.piece(k))
  }

  /** The pieces of the forearm and then those of the hand. */
  get balls(): Ball[] {
    return (this.known.balls ??= [...this.along, ...this.bend.looks[0].hand.map((_, k) => this.of(k))])
  }
}
interface Bones { shoulder: Vec3; elbow: Vec3; wrist: Vec3; upper: Quat; fore: Quat; hand: Frame; pronation: number }
/** Takes a point of something into the world, wherever that is now. */
export type Carrier = (p: Vec3) => Vec3
/** Where trunk and head are, and how far what covers the trunk reaches just now. `back`: for each bone of the spine and each thigh the twelve numbers that take a point of the world to where that bone had it at rest. */
export interface Trunk { spine: Frame[]; thighs: Frame[]; head: Frame; outline: Outline; back: Float64Array[] }

/** the pieces of a hand by name, in the order of `Shape.hand` */
export const HAND = { palm: 0, knuckle: 1, finger: 2, index: 3, middle: 4, little: 5, small: 6, thumb: 7, root: 9, ring: 12 } as const
/** how many there are with the unnamed ones: eight named, seventeen more round bones and palm, five ends of digits, and 26 where the skin would be bare */
export const PIECES = 56
/** the pieces that skin joins: the palm to each finger, then the finger to its end */
const JOINED = [[18, 1], [18, 15], [18, 16], [18, 5], [20, 9], [1, 14], [14, 2], [2, 3], [15, 10], [10, 4], [16, 11], [11, 12], [5, 17], [17, 13], [13, 6], [18, 9], [9, 8], [8, 7]]
/** where the skin of the forearm is asked, from the elbow */
export const FORE = [0.1, 0.3, 0.5, 0.7, 0.92]
/** The arm is looked at four times: how closed the hand was, and how bent the elbow, in radians. */
const FISTS = [0, 0.3, 0.6, 0.9], BENDS = [0, 0.9, 1.7, 2.4]

/** a fist counts as a quarter turn, so that it can stand among the angles */
export const QUARTER = Math.PI / 2

/** The skin of one person in numbers that go from one thread to another. */
export interface Form {
  rest: Vec3[]
  chin: Vec3
  /** how high a hand on the hip lies */
  waist: number
  trunk: Outline
  /** how much the skin of the trunk goes with each bone of the spine, from the pelvis up, and with the leg, at each place of its outline: shares that make one */
  carry: Float32Array[][]
  head: Outline
  /** the skin round the chin, where a hand comes closer than an outline can tell: points with the way out of them */
  jaw: { at: Vec3; out: Vec3 }[]
  upper: number
  fore: number
  /** how far the girdle turns up, for every `LIFT` the arm is raised */
  girdle: number[]
  /** the left arm each time it was looked at: its outlines, half its thickness at each place of `FORE`, from the elbow to its point, the pieces of the hand */
  arms: { above: Outline; below: Outline; thick: number[]; point: number; hand: Ball[] }[]
}

/** How much each bone of the spine, the thigh on side `i` and the other one move what of the trunk lies nearest to a place: the cloth there, or the bare skin. */
export function carriedBy(skin: Skin, world: World, at: Vec3, i: number): number[] {
  const near = patchOf(skin, world, at)
  const share = new Array<number>(6).fill(0), thigh = (name: string) => (name.endsWith('_l') === !i ? 4 : 5)
  for (const v of near) for (let k = v * 4; k < v * 4 + 4; k++) {
    const name = BONES[skin.skinIndex[k]], w = skin.skinWeight[k] / near.length, spine = SPINE.indexOf(skin.skinIndex[k])
    if (spine >= 0) share[spine] += w
    else if (name.startsWith('thigh')) share[thigh(name)] += w
    else if (name.startsWith('hip_half')) (share[0] += w / 2), (share[thigh(name)] += w / 2)
  }
  const sum = share.reduce((a, b) => a + b)
  return share.map((w) => w / sum)
}

/** The points of cloth or skin on the trunk nearest to a place. */
export function patchOf(skin: Skin, world: World, at: Vec3, onto = TRUNK): number[] {
  const all = skin.posed(world), names = strongest(skin)
  return [...new Set(skin.indices as number[])].filter((v) => onto.test(names[v])).map((v) => [Math.hypot(all[v * 3] - at[0], all[v * 3 + 1] - at[1], all[v * 3 + 2] - at[2]), v]).sort((a, b) => a[0] - b[0]).slice(0, NEAREST).map(([, v]) => v)
}

/** Where a hand and the arm it holds are nearest to each other: halfway between their skins. */
export function contact(skin: Skin, world: World, hand: 'l' | 'r', arm: RegExp): Vec3 {
  const names = strongest(skin), all = skin.posed(world), at = (v: number): Vec3 => [all[v * 3], all[v * 3 + 1], all[v * 3 + 2]], seen = [...new Set(Uint32Array.from(skin.indices))]
  const to = seen.filter((v) => arm.test(names[v])).map(at)
  let near = Infinity, half: Vec3 = [0, 0, 0]
  for (const v of seen) {
    if (!new RegExp(`^(hand|(thumb|index|middle|ring|pinky)_01)_${hand}$`).test(names[v])) continue
    const p = at(v)
    for (const q of to) {
      const far = long(less(p, q))
      if (far < near) (near = far), (half = along(p, q, 0.5))
    }
  }
  return half
}

/** Where the middle of some points is. */
export function middleOf(skin: Skin, world: World, patch: number[]): Vec3 {
  const all = skin.posed(world)
  return [0, 1, 2].map((k) => patch.reduce((s, v) => s + all[v * 3 + k], 0) / patch.length) as Vec3
}

/** How much of the skin of an arm goes with its upper arm there, and which share of the turn of the hand its forearm has. */
export function elbowed(skin: Skin, patch: number[]): [upper: number, turned: number] {
  let upper = 0, fore = 0, turned = 0
  for (const v of patch) for (let k = v * 4; k < v * 4 + 4; k++) {
    const name = BONES[skin.skinIndex[k]], w = skin.skinWeight[k]
    if (name.startsWith('upperarm')) upper += w
    else (fore += w), (turned += w * 0.2 * Number(name.match(/^lowerarm_twist_0(\d)/)?.[1] ?? 0))
  }
  return [upper / (upper + fore), turned / (fore || 1)]
}

/** The bone that each point of a skin follows most. */
export const strongest = ({ skinIndex, skinWeight }: Skin) => Array.from({ length: skinIndex.length / 4 }, (_, v) => {
  let best = 0
  for (let k = 1; k < 4; k++) if (skinWeight[v * 4 + k] > skinWeight[v * 4 + best]) best = k
  return BONES[skinIndex[v * 4 + best]]
})
/** the skin of a forearm next to the elbow */
export const ELBOWS = { l: /^lowerarm(_twist_01)?_l$/, r: /^lowerarm(_twist_01)?_r$/ }
/** the parts of a forearm */
export const FOREARMS = { l: /^lowerarm.*_l$/, r: /^lowerarm.*_r$/ }
const OWN = { l: /^(hand|thumb|index|middle|ring|pinky).*_l$/, r: /^(hand|thumb|index|middle|ring|pinky).*_r$/ }, TRUNK = /^(pelvis|spine|hip_half|thigh)/
/** points of cloth that say together how a place moves */
const NEAREST = 12
/** metres from the knuckles within which a hand looks for the trunk, and the most it can be away from it */
const ROUND_HAND = 0.17
export const AWAY = 0.05
/** the ways from an elbow to the trunk that are asked: straight in, and half a right angle to both sides */
const INWARDS = [-1, 0, 1].map((k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)])

/** How far a hand is from something, its palm and back alone, the four quarters of these (heel and knuckles, each by the index and by the little finger), and of each of `DIGITS` the last piece, the one before it and the first: metres, less than nothing inside. */
export interface Gaps { hand: number; palm: number; quarters: number[]; ends: number[]; middles: number[]; roots: number[] }

/** Answers how far a hand really is in a pose, point by point, from what covers the trunk or from the other arm. */
export function measured(skin: Skin, onto: 'trunk' | 'arm' | 'head' = 'trunk', own = OWN): (world: World, side: 'l' | 'r') => Gaps {
  const names = strongest(skin), indices = Uint32Array.from(skin.indices), seen = [...new Set(indices)], under = (which: RegExp) => seen.filter((v) => which.test(names[v]))
  const to = onto !== 'arm' ? { l: under(onto === 'head' ? /^(head|jaw|neck)/ : TRUNK), r: under(onto === 'head' ? /^(head|jaw|neck)/ : TRUNK) } : { l: under(/^(upperarm|lowerarm|hand).*_r$/), r: under(/^(upperarm|lowerarm|hand).*_l$/) }
  const hands = { l: seen.filter((v) => own.l.test(names[v])), r: seen.filter((v) => own.r.test(names[v])) }, round = new Map<number, number[]>([...to.l, ...to.r].map((v) => [v, []]))
  for (let t = 0; t < indices.length; t += 3) if ([0, 1, 2].every((k) => round.has(indices[t + k]))) for (let k = 0; k < 3; k++) round.get(indices[t + k])!.push(t)
  return (world, side) => {
    const all = skin.posed(world), at = (v: number): Vec3 => [all[v * 3], all[v * 3 + 1], all[v * 3 + 2]]
    const palm = own === OWN ? world.position[bone(`middle_01_${side}`)] : along(world.position[bone(`lowerarm_${side}`)], world.position[bone(`hand_${side}`)], own === ELBOWS ? 0 : 0.5), reach = (v: number, [x, y, z]: Vec3) => (all[v * 3] - x) ** 2 + (all[v * 3 + 1] - y) ** 2 + (all[v * 3 + 2] - z) ** 2, near = to[side].filter((v) => reach(v, palm) < ROUND_HAND ** 2)
    const [wrist, middle, index, little] = ['hand', 'middle_01', 'index_01', 'pinky_01'].map((n) => world.position[bone(`${n}_${side}`)]), ahead = less(middle, wrist), across = less(little, index)
    const quarter = (p: Vec3) => (dot(less(p, wrist), ahead) > dot(ahead, ahead) / 2 ? 2 : 0) + (dot(less(p, middle), across) > 0 ? 1 : 0)
    const least = { hand: AWAY, palm: AWAY, quarters: [AWAY, AWAY, AWAY, AWAY], ends: DIGITS.map(() => AWAY), middles: DIGITS.map(() => AWAY), roots: DIGITS.map(() => AWAY) }
    for (const h of hands[side]) {
      const p = at(h)
      let far = AWAY ** 2, first = -1, second = -1
      for (const v of near) {
        const l = reach(v, p)
        if (l < far) (far = l), (second = first), (first = v)
      }
      let gap = AWAY
      for (const v of [first, second]) for (const t of round.get(v) ?? []) {
        const { away, out } = fromTriangle(p, at(indices[t]), at(indices[t + 1]), at(indices[t + 2]))
        if (away < Math.abs(gap)) gap = out < -away / 2 ? -away : away
      }
      const digit = DIGITS.findIndex((n) => names[h].startsWith(n)), piece = names[h].includes('_03') ? least.ends : names[h].includes('_02') ? least.middles : least.roots
      least.hand = Math.min(least.hand, gap)
      if (digit < 0) {
        const q = quarter(p)
        least.palm = Math.min(least.palm, gap)
        least.quarters[q] = Math.min(least.quarters[q], gap)
      }
      if (digit >= 0) piece[digit] = Math.min(piece[digit], gap)
    }
    return least
  }
}

/** How far a point is from a triangle, and how much of that is ahead of its face. */
function fromTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): { away: number; out: number } {
  const ab = less(b, a), ac = less(c, a), ap = less(p, a), bb = dot(ab, ab), bc = dot(ab, ac), cc = dot(ac, ac), pb = dot(ap, ab), pc = dot(ap, ac), size = bb * cc - bc * bc || 1e-20
  const off = (v: number, w: number): Vec3 => [ap[0] - ab[0] * v - ac[0] * w, ap[1] - ab[1] * v - ac[1] * w, ap[2] - ab[2] * v - ac[2] * w]
  const v = (cc * pb - bc * pc) / size, w = (bb * pc - bc * pb) / size, edge = less(c, b), s = clamp(dot(less(p, b), edge) / dot(edge, edge), 0, 1)
  const way = v >= 0 && w >= 0 && v + w <= 1 ? off(v, w) : [off(clamp(pb / bb, 0, 1), 0), off(0, clamp(pc / cc, 0, 1)), off(1 - s, s)].reduce((x, y) => (long(y) < long(x) ? y : x))
  const face: Vec3 = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]]
  return { away: long(way), out: dot(way, face) / (long(face) || 1) }
}

/** How far cloth and skin of the trunk reach while a hand lies on it, with the leg of that side in and out, or straight in between too: the sine of its lean, and the reach on the left and right each with its own leg. */
export type Reach = [lean: number, reach: Float32Array[]][]

/** metres from the chin that its skin is known point by point, and between two of them */
const JAW = { wide: 0.085, apart: 0.009 }

export function formOf(rest: Vec3[], skin: Skin): Form {
  const at = (n: string) => rest[bone(n)], names = strongest(skin)
  const looks = FISTS.map((fist, i) => {
    const arm = { elbow: BENDS[i], fist }, world = forward(rest, { rotations: learnedRotations({ l: { arm }, r: { arm } }, () => IDENTITY), translation: [0, 0, 0] }), all = skin.posed(world)
    return { world, point: (v: number): Vec3 => [all[v * 3], all[v * 3 + 1], all[v * 3 + 2]] }
  })
  const [hanging] = looks, joint = (n: string) => hanging.world.position[bone(n)]
  const pick = (what: RegExp, point: (v: number) => Vec3) => names.flatMap((n, v) => (what.test(n) ? [point(v)] : []))
  const head = pick(/^(head|jaw)/, hanging.point), ys = head.map((p) => p[1])
  // the chin is where the middle of the face is lowest and still well ahead
  const nose = Math.max(...head.map((p) => p[2])), front = at('head')[2] + (nose - at('head')[2]) * 0.65
  const upper = joint('upperarm_l')[1] - joint('lowerarm_l')[1], fore = joint('lowerarm_l')[1] - joint('hand_l')[1]

  const own = names.flatMap((n, v) => (OWN.l.test(n) ? [v] : []))
  const arms = looks.map(({ world, point }, i) => {
    const elbow = world.position[bone('lowerarm_l')], wrist = world.position[bone('hand_l')], back = rx(BENDS[i])
    /** as it would be with the forearm hanging */
    const down = (p: Vec3, from: Vec3) => rotate(back, less(p, from))
    /** a half of the arm, and round the elbow the skin of the other half too */
    const half = (mine: RegExp, other: RegExp) => [...pick(mine, point), ...pick(other, point).filter((p) => long(less(p, elbow)) < ROUND)]
    const under = half(/^lowerarm.*_l$/, /^upperarm.*_l$/).map((p) => down(p, elbow)), over = half(/^upperarm.*_l$/, /^lowerarm.*_l$/).map((p) => less(p, world.position[SHOULDER]))
    const thick = FORE.map((t) => {
      const near = under.filter((p) => Math.abs(p[1] + t * fore) < 0.02).map((p) => Math.hypot(p[0], p[2])).sort((a, b) => a - b)
      return near[near.length >> 1] ?? 0.03
    })
    // the point of the elbow looks away from both halves of the arm
    const tip: Vec3 = [0, -Math.sin(BENDS[i] / 2), -Math.cos(BENDS[i] / 2)]
    const cone = pick(/^(upperarm|lowerarm).*_l$/, point).map((p) => less(p, elbow)).filter((p) => long(p) < 0.12 && dot(p, tip) > 0.9 * long(p)).map(long)
    return { above: outline(over, -upper - 0.04, -0.1), below: outline(under, -fore + 0.01, 0.04), thick, point: cone.reduce((s, v) => s + v, 0) / cone.length, ...pieces((v) => down(point(v), wrist), (n) => down(world.position[bone(`${n}_l`)], wrist)) }
  })

  function pieces(point: (v: number) => Vec3, b: (n: string) => Vec3): { hand: Ball[]; skin: Vec3[] } {
    const skin = own.map(point), none: Vec3 = [0, 0, 0], first = b('index_01'), last = b('pinky_01')
    const middle = (name: string) => {
      const mine = skin.filter((_, i) => names[own[i]] === `${name}_l`)
      return mine.reduce(plus, none).map((v) => v / mine.length) as unknown as Vec3
    }
    const named = [along(none, along(first, last, 0.5), 0.6), first, middle('index_02'), middle('index_03'), middle('middle_03'), last, middle('pinky_03'), middle('thumb_03')]
    const more = ['thumb_02', 'thumb_01', 'middle_02', 'ring_02', 'ring_03', 'pinky_02', 'index_01', 'middle_01', 'ring_01', 'pinky_01'].map(middle)
    const palm = [none, along(none, along(first, last, 0.5), 0.25), along(none, first, 0.35), along(none, last, 0.35), along(none, first, 0.7), along(none, last, 0.7), along(first, last, 0.5)]
    const hand = [...named, ...more, ...palm].map((at) => ({ at, radius: skin.map((p) => long(less(p, at))).sort((x, y) => x - y).slice(0, 8).reduce((s, v) => s + v, 0) / 8 }))
    return { hand, skin }
  }
  const [open] = arms
  /** One more round piece just under this place of the skin, next to the piece `by`. */
  const cover = (v: number, by: number) => {
    for (const { hand, skin } of arms) {
      const radius = clamp(hand[by].radius, 0.006, 0.014)
      hand.push({ at: along(skin[v], hand[by].at, radius / long(less(hand[by].at, skin[v]))), radius })
    }
  }
  // the very end of every finger
  for (const [name, by] of [['index', HAND.index], ['middle', HAND.middle], ['ring', HAND.ring], ['pinky', HAND.small], ['thumb', HAND.thumb]] as const) {
    const ends = own.flatMap((v, i) => (names[v] === `${name}_03_l` ? [i] : [])), root = open.hand[HAND.palm].at
    cover(ends.reduce((a, i) => (long(less(open.skin[i], root)) > long(less(open.skin[a], root)) ? i : a)), by)
  }
  // where the skin is furthest from all of them, open or half closed
  while (open.hand.length < PIECES) {
    const bare = own.map((_, v) => Math.max(...arms.slice(0, 3).map(({ hand, skin }) => outsideHand(skin[v], hand)))), v = bare.indexOf(Math.max(...bare)), gaps = open.hand.map((b) => long(less(open.skin[v], b.at)) - b.radius)
    cover(v, gaps.indexOf(Math.min(...gaps)))
  }
  const trunk = outline(pick(TRUNK, hanging.point), at('thigh_l')[1] - 0.32, at('upperarm_l')[1] - 0.06)
  const parts = names.flatMap((n, v) => {
    if (!TRUNK.test(n)) return []
    const share = [0, 0, 0, 0, 0]
    for (let k = v * 4; k < v * 4 + 4; k++) {
      const by = BONES[skin.skinIndex[k]], w = skin.skinWeight[k]
      // the bone between pelvis and thigh turns half as far
      if (/^hip_half/.test(by)) (share[0] += w / 2), (share[4] += w / 2)
      else share[/^thigh/.test(by) ? 4 : Math.max(0, SPINE.indexOf(bone(by)))] += /^(pelvis|spine|thigh)/.test(by) ? w : 0
      if (!/^(pelvis|spine|thigh|hip_half)/.test(by)) share[3] += w
    }
    // when the leg bends the folds hold the skin above the joint back
    const held = share[4] * (1 - FOLLOWS) * clamp((hanging.point(v)[1] - at('thigh_l')[1]) / 0.05 + 1, 0, 1)
    share[0] += held
    share[4] -= held
    return [share]
  })
  const chin = head.filter((p) => Math.abs(p[0]) < 0.015 && p[2] > front).reduce((a, b) => (b[1] < a[1] ? b : a))
  const all = Float32Array.from({ length: names.length * 3 }, (_, i) => hanging.point((i / 3) | 0)[i % 3]), normals = vertexNormals(all, Uint32Array.from(skin.indices)), jaw: Form['jaw'] = []
  names.forEach((n, v) => {
    const p = hanging.point(v)
    if (!/^(head|jaw|neck)/.test(n) || long(less(p, chin)) > JAW.wide || jaw.some(({ at }) => long(less(at, p)) < JAW.apart)) return
    const out: Vec3 = [normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]]
    if (long(out) > 0.5) jaw.push({ at: p, out })
  })
  return {
    rest, upper, fore, chin, jaw,
    waist: at('spine_01')[1] - 0.02,
    trunk,
    carry: [0, 1, 2, 3, 4].map((i) => spread(pick(TRUNK, hanging.point), parts.map((share) => share[i]), trunk)),
    head: outline([...head, ...pick(/^neck/, hanging.point)], Math.min(...ys) - 0.05, Math.max(...ys)),
    girdle: Array.from({ length: 33 }, (_, i) => {
      const [, , z, w] = learnedRotations({ l: { arm: { abd: i * LIFT } } }, () => IDENTITY)[CLAVICLE]
      return 2 * Math.atan2(z, w)
    }),
    arms: arms.map(({ above, below, thick, point, hand }) => ({ above, below, thick, point, hand })),
  }
}

/** how much of its weight to the leg the skin above the hip joint really follows, tried on three bodies: with all of it the outline was up to 12 mm off, with this 6 */
const FOLLOWS = 0.3
const THIGHS = ['thigh_l', 'thigh_r'].map(bone)
const SPINE = ['pelvis', 'spine_01', 'spine_02', 'spine_03'].map(bone)
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** What covers the trunk, and the legs and holds that it is for: the sine of each leg's lean. */
export interface Cover { leans: number[]; held: { reach: Reach; share: number; mirrored: boolean }[]; outline: Outline }
/** how far a leg may lean from there, as a sine, with the cloth within a tenth of a millimetre */
const STILL = 5e-4
/** metres from skin to skin from which on `nearArm` and `nearHand` do not look closer */
export const NEARLY = 0.05
/** metres that the outlines of an arm go on beyond its joints */
const BEYOND = 0.04
/** Metres from a point to a straight piece. */
function past(a: Vec3, b: Vec3, p: Vec3): number {
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], u = p[0] - a[0], v = p[1] - a[1], w = p[2] - a[2], t = clamp((u * x + v * y + w * z) / (x * x + y * y + z * z), 0, 1), dx = u - x * t, dy = v - y * t, dz = w - z * t
  return Math.sqrt(dx * dx + dy * dy + dz * dz)
}

export class Shape {
  readonly form: Form
  /** metres from the line between two joints of an arm within which all of its skin is */
  private readonly girth: number
  /** the same round the line up through the head */
  private readonly skull: number
  /** metres from the middle of the palm within which the whole hand is */
  private readonly span: number

  constructor(form: Form) {
    this.form = form
    const wide = ({ middle, most }: Outline) => most + Math.max(...middle.map(Math.abs))
    this.girth = BEYOND + Math.max(...form.arms.flatMap(({ above, below, point }) => [point, wide(above), wide(below)]))
    this.skull = wide(form.head)
    this.span = Math.max(...form.arms.flatMap(({ hand }) => hand.map(({ at, radius }) => long(less(at, hand[HAND.palm].at)) + radius)))
  }

  trunkOf(world: World): Trunk {
    const frame = (b: number) => new Frame(world.position[b], world.rotation[b]), spine = SPINE.map(frame), thighs = THIGHS.map(frame)
    const back = [...SPINE, ...THIGHS].map((b, k) => { const { at, x, y, z } = [...spine, ...thighs][k]; return Float64Array.from([x, y, z].flatMap((way, c) => [...way, this.form.rest[b][c] - dot(way, at)])) })
    return { spine, thighs, head: frame(HEAD), outline: this.form.trunk, back }
  }

  /** How far a leg goes sideways from the pelvis, as a sine. */
  private lean({ spine, thighs }: Trunk, i: number): number {
    const [x] = less(spine[0].local(thighs[i].out([0, -1, 0])), spine[0].local(thighs[i].out([0, 0, 0])))
    return i ? -x : x
  }

  /** How far a leg goes forward from the pelvis, radians. */
  forward({ spine, thighs }: Trunk, i: number): number {
    const [, y, z] = less(spine[0].local(thighs[i].out([0, -1, 0])), spine[0].local(thighs[i].out([0, 0, 0])))
    return Math.atan2(z, -y)
  }

  /** How far a leg is turned inwards about itself in the pelvis, as both are while the pelvis turns over planted feet. */
  private turned({ spine, thighs }: Trunk, i: number): number {
    const [x, , z] = less(spine[0].local(thighs[i].out([1, 0, 0])), spine[0].local(thighs[i].out([0, 0, 0])))
    return (i ? -1 : 1) * Math.atan2(z, x)
  }

  /** What moves cloth over the trunk beside side `i`: each leg out, forward and about itself, its own first, and how the chest turns, leans and bends over the pelvis. */
  posture(trunk: Trunk, i: number): number[] {
    const [pelvis, , , chest] = trunk.spine, sign = i ? -1 : 1, way = (d: Vec3) => less(pelvis.local(chest.out(d)), pelvis.local(chest.out([0, 0, 0]))), up = way([0, 1, 0])
    return [i, 1 - i].flatMap((k) => [this.lean(trunk, k), this.forward(trunk, k), this.turned(trunk, k)]).concat(sign * way([0, 0, 1])[0], sign * up[0], up[2])
  }

  /** What covers the trunk, from poses that lean from one side to the other, as far each way. */
  reachIn(skin: Skin, worlds: World[]): Reach {
    const names = strongest(skin), { trunk } = this.form
    const seen = worlds.map((world) => {
      const at = this.trunkOf(world), all = skin.posed(world)
      const points = names.flatMap((n, v) => (TRUNK.test(n) ? [this.atRest(at, [all[v * 3], all[v * 3 + 1], all[v * 3 + 2]])] : []))
      return { lean: this.lean(at, 0), reach: outline(points, trunk.low, trunk.low + (trunk.reach.length - 1) * LEVEL, trunk).reach }
    })
    return seen.map(({ lean, reach }, i) => [lean, reach.map((row, y) => row.map((v, k) => (k <= TURNS / 2 ? v : seen[seen.length - 1 - i].reach[y][k])))])
  }

  /** What covers the trunk while hands lie on it, or `was` while that still holds: `share` of each reach, `mirrored` when it was measured with the arms the other way round. */
  covered(trunk: Trunk, held: { reach: Reach; share: number; mirrored: boolean }[], was?: Cover): Cover {
    const leans = [this.lean(trunk, 0), this.lean(trunk, 1)], { form } = this
    // legs that hardly moved leave the cloth where it was
    if (was && was.held.length === held.length && held.every((h, i) => h.reach === was.held[i].reach && h.share === was.held[i].share && h.mirrored === was.held[i].mirrored) && leans.every((v, i) => Math.abs(v - was.leans[i]) < STILL)) return was
    const cells = Array.from({ length: TURNS }, (_, k) => {
      const left = clamp(0.5 + 1.5 * Math.sin((2 * Math.PI * k) / TURNS), 0, 1), lean = mix(leans[1], leans[0], left)
      return held.map(({ reach: seen, mirrored }) => {
        const last = seen.length - 2, at = last && (lean - seen[1][0]) * (seen[2][0] - seen[1][0]) > 0 ? 1 : 0, [[a], [b]] = seen.slice(at), over = (last + 1) / 2
        return { from: mirrored ? (TURNS - k) % TURNS : k, at, t: clamp((lean - a) / (b - a), at ? 0 : -over, at === last ? 1 + over : 1) }
      })
    })
    const reach = form.trunk.reach.map((bare, y) => {
      const row = bare.slice()
      held.forEach(({ reach: seen, share }, i) => {
        for (let k = 0; k < TURNS; k++) {
          const { from, at, t } = cells[k][i]
          row[k] += share * (mix(seen[at][1][y][from], seen[at + 1][1][y][from], t) - bare[k])
        }
      })
      return row
    })
    return { leans, held, outline: { ...form.trunk, reach, most: reach.reduce((most, row) => row.reduce((m, v) => Math.max(m, v), most), 0) } }
  }

  /** Where the shoulder is once the arm is raised: the girdle goes up with it. */
  private shoulderOf({ spine }: Trunk, flex: number, abd: number, sign: number): Vec3 {
    const { rest, girdle } = this.form, at = Math.acos(clamp(Math.cos(flex) * Math.cos(abd), -1, 1)) / LIFT, i = Math.min(girdle.length - 2, Math.floor(at))
    const up = girdle[i] + (girdle[i + 1] - girdle[i]) * (at - i), sin = Math.sin(up), cos = Math.cos(up)
    const c = less(rest[CLAVICLE], rest[SPINE[3]]), [x, y, z] = less(rest[SHOULDER], rest[CLAVICLE])
    return spine[3].out([sign * (c[0] + x * cos - y * sin), c[1] + x * sin + y * cos, c[2] + z])
  }

  /** What carries whoever lies on the trunk on side `i`, by how much each bone carries the place there. */
  carrier(trunk: Trunk, share: number[], i: number): Carrier {
    const { rest } = this.form, carry = [...trunk.spine, trunk.thighs[i], trunk.thighs[1 - i]].map((frame, k) => [frame, rest[[...SPINE, THIGHS[i], THIGHS[1 - i]][k]], share[k]] as const).filter(([, , w]) => w)
    return (p) => carry.reduce((sum, [frame, from, w]) => { const at = frame.out(less(p, from)); return [sum[0] + w * at[0], sum[1] + w * at[1], sum[2] + w * at[2]] }, [0, 0, 0] as Vec3)
  }

  /** The bones of an arm: `q` holds its angles from `at` on, in the order of `PARTS`. */
  bones(trunk: Trunk, chest: Quat, q: number[], at: number, sign: number) {
    const shoulder = this.shoulderOf(trunk, q[at], q[at + 1], sign)
    const upper = mul(chest, rx(-q[at]), rz(sign * q[at + 1]), ry(-sign * q[at + 2])), fore = mul(upper, rx(-q[at + 3])), pronation = q[at + 4]
    const elbow = plus(shoulder, rotate(upper, [0, -this.form.upper, 0])), wrist = plus(elbow, rotate(fore, [0, -this.form.fore, 0]))
    const hand = new Frame(wrist, mul(fore, ry(-sign * pronation), rz(-sign * q[at + 5]), rx(-q[at + 6])))
    return { shoulder, elbow, wrist, upper, fore, hand, pronation }
  }

  /** The same with everything round them. */
  limb(trunk: Trunk, chest: Quat, q: number[], at: number, sign: number): Limb {
    const bones = this.bones(trunk, chest, q, at, sign), bend = q[at + 3], fist = q[at + 7], { arms } = this.form
    const k = BENDS.findLastIndex((b, i) => i < BENDS.length - 1 && (!i || bend >= b)), share = clamp((bend - BENDS[k]) / (BENDS[k + 1] - BENDS[k]), 0, 1)
    const closed = clamp(fist / QUARTER / FISTS[1], 0, FISTS.length - 1.001), i = Math.floor(closed), f = closed - i, { hand: open } = arms[i], { hand: shut } = arms[i + 1]
    return new Limb(bones, sign, [arms[k], arms[k + 1]], share, (n) => {
      const from = open[n], to = shut[n], p = along(from.at, to.at, f)
      p[0] *= sign
      return { at: bones.hand.out(p), radius: from.radius + (to.radius - from.radius) * f }
    })
  }

  /** Metres from a point to the skin of the trunk, of the head, and of the parts of an arm. */
  fromTrunk(trunk: Trunk, p: Vec3): number {
    const [x, y, z] = this.atRest(trunk, p)
    return outside(trunk.outline, x, y, z)
  }
  /** Metres from the skin round the elbow, wherever it is nearest, to that of the trunk. */
  elbow(trunk: Trunk, limb: Limb): number {
    const elbow = limb.along[0].at, frame = trunk.spine[1], middle = frame.out([0, 0, 0]), [x, , z] = frame.local(elbow), far = Math.hypot(x, z) || 1e-6
    if (far > trunk.outline.most + 2 * AWAY || this.fromTrunk(trunk, elbow) > 2 * AWAY) return AWAY
    return Math.min(...INWARDS.map(([cos, sin]) => {
      const way = less(frame.out([(sin * z - cos * x) / far, 0, (-sin * x - cos * z) / far]), middle), wide = 0.01 - this.fromFore(limb, plus(elbow, way.map((v) => v * 0.01) as Vec3))
      return this.fromTrunk(trunk, plus(elbow, way.map((v) => v * wide) as Vec3))
    }))
  }
  fromHead(trunk: Trunk, p: Vec3): number {
    const { head, jaw, rest, chin } = this.form, q = plus(trunk.head.local(p), rest[HEAD]), [x, y, z] = q
    if (long(less(q, chin)) > JAW.wide - 0.015) return outside(head, x, y, z)
    let far = Infinity, nearest = jaw[0]
    for (const point of jaw) {
      const { at } = point, u = x - at[0], v = y - at[1], w = z - at[2], l = u * u + v * v + w * w
      if (l < far) (far = l), (nearest = point)
    }
    return dot(less(q, nearest.at), nearest.out)
  }
  /** No piece of the hand is near enough to head and chin to touch them. */
  clearOfHead(trunk: Trunk, limb: Limb): boolean {
    const { head, rest, chin } = this.form, q = plus(trunk.head.local(limb.of(HAND.palm).at), rest[HEAD]), up = head.low + head.reach.length * LEVEL
    return long(less(q, chin)) > this.span + JAW.wide && past([0, head.low, 0], [0, up, 0], q) - this.skull > this.span + NEARLY
  }
  fromUpper(limb: Limb, p: Vec3): number {
    const [x, y, z] = limb.upper.local(p)
    return this.bent(limb, 'above', limb.sign * x, y, z)
  }
  private bent({ bend: { looks, share } }: Limb, part: 'above' | 'below', x: number, y: number, z: number): number {
    return mix(outside(looks[0][part], x, y, z, true), outside(looks[1][part], x, y, z, true), share)
  }
  fromFore(limb: Limb, p: Vec3): number {
    const q = limb.fore.local(p), x = limb.sign * q[0]
    // the skin of the forearm goes round with the hand, more and more towards the wrist
    const a = limb.pronation * clamp(-q[1] / this.form.fore, 0, 1), sin = Math.sin(a), cos = Math.cos(a)
    return this.bent(limb, 'below', x * cos + q[2] * sin, q[1], q[2] * cos - x * sin)
  }
  /** The whole arm above the hand, with the elbow that no straight piece knows of. */
  fromArm(limb: Limb, p: Vec3): number {
    return Math.min(this.fromUpper(limb, p), this.fromFore(limb, p), long(less(p, limb.elbow)) - limb.point)
  }
  /** Metres from a point to the skin of the hand. */
  fromHand({ balls }: Limb, p: Vec3): number {
    return outsideHand(p, balls, FORE.length)
  }
  /** The same two for what only matters where they touch: further off than `NEARLY` they say no more than that it is at least as far. */
  nearArm(limb: Limb, p: Vec3): number {
    const far = Math.min(past(limb.shoulder, limb.elbow, p), past(limb.elbow, limb.wrist, p)) - this.girth
    return far > NEARLY ? far : this.fromArm(limb, p)
  }
  nearHand(limb: Limb, p: Vec3): number {
    const far = long(less(p, limb.of(HAND.palm).at)) - this.span
    return far > NEARLY ? far : this.fromHand(limb, p)
  }
  /** No piece of the hand of `a` is as near as that to the arm of `b`, or to its hand. */
  farFrom(a: Limb, b: Limb): { arm: boolean; hand: boolean } {
    const { at } = a.of(HAND.palm), most = this.span + NEARLY
    return { arm: Math.min(past(b.shoulder, b.elbow, at), past(b.elbow, b.wrist, at)) - this.girth > most, hand: long(less(at, b.of(HAND.palm).at)) - this.span > most }
  }
  /** Metres between the skin of one forearm and that of the other upper arm and forearm, where they come nearest. */
  forearms(a: Limb, b: Limb): [upper: number, fore: number] {
    const gap = (c: Vec3, d: Vec3, from: (p: Vec3) => number) => {
      const [p, q] = nearest(a.elbow, a.wrist, c, d), far = long(less(q, p)) || 1e-6
      // as wide as the forearm is towards the other
      return far > 0.2 ? far - 0.1 : from(p) - 0.01 + this.fromFore(a, along(p, q, 0.01 / far))
    }
    return [gap(b.shoulder, b.elbow, (p) => this.fromUpper(b, p)), gap(b.elbow, b.wrist, (p) => this.fromFore(b, p))]
  }
  /** Metres that a point is higher than the chin, as the head is held. */
  overChin(trunk: Trunk, p: Vec3): number {
    return trunk.head.local(p)[1] + this.form.rest[HEAD][1] - this.form.chin[1]
  }
  /** The middle of something round of this radius that touches the chin from below and ahead. */
  chinAt(trunk: Trunk, radius: number): Vec3 {
    return trunk.head.out(less(plus(this.form.chin, [0, -0.8 * radius, 0.6 * radius]), this.form.rest[HEAD]))
  }

  /** From the world to where the point was on the trunk at rest. */
  atRest({ back }: Trunk, p: Vec3): Vec3 {
    const { trunk: { low, middle }, carry } = this.form, px = p[0], py = p[1], pz = p[2], first = back[1]
    let x = first[0] * px + first[1] * py + first[2] * pz + first[3], y = first[4] * px + first[5] * py + first[6] * pz + first[7], z = first[8] * px + first[9] * py + first[10] * pz + first[11]
    for (let round = 0; round < 3; round++) {
      const side = x < 0 ? 1 : 0, at = clamp((y - low) / LEVEL, 0, middle.length - 1.001), i = Math.floor(at), f = at - i
      const turn = (Math.atan2(x, z - middle[i]) / (2 * Math.PI)) * TURNS + TURNS, k = Math.floor(turn), g = turn - k, a = k % TURNS, b = (k + 1) % TURNS
      x = y = z = 0
      for (let part = 0; part < carry.length; part++) {
        const under = carry[part][i], above = carry[part][i + 1], w = (under[a] * (1 - g) + under[b] * g) * (1 - f) + (above[a] * (1 - g) + above[b] * g) * f
        if (w < 0.005) continue
        const m = back[part < 4 ? part : 4 + side], across = m[0] * px + m[1] * py + m[2] * pz + m[3]
        // between two legs apart, the other half of the body is no part of this leg
        if (part < 4 || (across < 0 ? 1 : 0) === side) x += w * across
        y += w * (m[4] * px + m[5] * py + m[6] * pz + m[7])
        z += w * (m[8] * px + m[9] * py + m[10] * pz + m[11])
      }
    }
    return [x, y, z]
  }
}
