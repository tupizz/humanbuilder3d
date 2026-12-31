/** The hand of the learned body as its own bones lie: which way its fingers and its palm look, and the angles that turn it as asked. */
import { axisAngle, between, inverse, mul, rotate, type Quat } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import type { Rig } from '../solver.ts'
import { BODY_TABLE } from '../../person/bodyTable.ts'
import { clamp, mix } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { deg, type Side } from './legs.ts'
import type { Lap } from './piece.ts'

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vec3): Vec3 => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n] }

/** the palm in wrist-to-knuckle lengths, as the places of `PALM` and `PINCH` on it were found */
const LONG = 1.38

/** the skin of the palm from the bones of the hand, share of the palm's length */
export const PALM = 0.36

/** At rest: along the fingers, out of the back of the hand, and the length of the palm. */
export function handFrame(rig: Rig, side: 'l' | 'r'): { d: Vec3; u: Vec3; palm: number } {
  const at = (n: string) => rig.rest[bone(`${n}_${side}`)], less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const fingers = less(at('middle_01'), at('hand')), d = unit(fingers), u = unit(cross(d, less(at('pinky_01'), at('index_01'))))
  return { d, u: side === 'l' ? u : (u.map((v) => -v) as Vec3), palm: Math.hypot(...fingers) * LONG }
}

/** How a hand that is `h` at rest is turned for its fingers to point `along` and its back to look `out`. */
export function turnOf(h: { d: Vec3; u: Vec3 }, along: Vec3, out: Vec3): Quat {
  // from the frame of the resting hand to the asked one, by way of the upright frame of a hand that points down
  const first = between(h.d, along), back = rotate(first, h.u), sin = cross(back, out).reduce((a, v, k) => a + v * along[k], 0), cos = back.reduce((a, v, k) => a + v * out[k], 0)
  return mul(axisAngle(along, Math.atan2(sin, cos)), first)
}

/** Forearm and wrist for a hand turned to `hand` on a forearm turned to `fore`, both in the world: the way src/body/learnedJoints.ts composes them, undone. */
export function wristAngles(side: 'l' | 'r', fore: Quat, hand: Quat): { pronation: number; wrist: number; deviation: number } {
  const t = BODY_TABLE.limbs[side], q = (v: readonly number[]) => v as unknown as Quat, sign = side === 'l' ? 1 : -1
  const [x, y, z, w] = mul(q(t.lowerarm), mul(inverse(fore), hand), inverse(q(t.hand)))
  const b = Math.asin(clamp(2 * (x * y + z * w), -1, 1)), c = Math.atan2(-2 * (y * z - x * w), 1 - 2 * (x * x + z * z)), a = Math.atan2(-2 * (x * z - y * w), 1 - 2 * (y * y + z * z))
  return { pronation: -sign * a, wrist: -sign * b, deviation: -c }
}

/** Fingers of a hand that lies on something without holding it: degrees each joint is bent at least and at most, from the forefinger to the little one, which
 *  bends more. Our choice, inside the 90, 100 and 70 a finger can do. */
const EASE = { index: [[-4, 24], [10, 34], [7, 18]], middle: [[-4, 27], [12, 38], [8, 20]], ring: [[-4, 30], [14, 41], [9, 22]], pinky: [[-4, 33], [16, 44], [10, 24]] } as const
/** half a finger, and the last bone of one of the bone before, in palms and in lengths of it; how much more one finger bends than another, degrees; how much higher than the lowest finger another may lie, metres,
 *  and how much higher a thigh is on the outside, where the last two lie */
const FLESH = 0.08, LAST = 0.8, OWN = 3, LIFTS = 0.0015, OUTER = 0.004

/** how much thicker the ball of the thumb is than a finger, metres, and how far a thumb comes away from what lies under it at most, degrees */
const THENAR = 0.008, RISES = 35
/** how much further back the knuckles of a hand on a knee go, degrees: ten in all, of the 20 to 30 a knuckle has */
const OPENS = 6

/** The way each finger is turned at its joints beyond how it lies at rest, for a hand at `wrist` turned to `hand` whose fingers sink until they touch `over`: first
 *  the knuckle, then what is beyond it, as far as fingers at ease go. */
export function draped(rig: Rig, side: Side, wrist: Vec3, hand: Quat, over: Lap): [name: string, turn: (share: number) => Quat][] {
  const at = (n: string) => rig.rest[bone(`${n}_${side}`)], less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], half = FLESH * handFrame(rig, side).palm, last = over.at.length - 1
  const above = (p: Vec3) => {
    const q = less(p, over.from), u = q[0] * over.line[0] + q[1] * over.line[1] + q[2] * over.line[2]
    if (over.knee && u > over.knee.at) {
      const ahead = u - over.knee.at, off = Math.sqrt(Math.max(0, q[0] ** 2 + q[1] ** 2 + q[2] ** 2 - u * u))
      return Math.max(...over.knee.sides.map(([sin, cos, far]) => ahead * sin + off * cos - far)) - half
    }
    let i = 1
    while (i < last && u > over.at[i]) i++
    // towards the knee it falls late, over the hem of a pair of shorts all at once; past what is known it falls away as a knee does, twice as steeply
    const t = (u - over.at[i - 1]) / (over.at[i] - over.at[i - 1]), high = mix(over.high[i - 1], over.high[i], Math.max(0, i > 1 ? t * Math.abs(t) : t)) + (t > 1 ? (t - 1) * Math.min(0, over.high[i] - over.high[i - 1]) : 0)
    return Math.sqrt(Math.max(0, q[0] ** 2 + q[1] ** 2 + q[2] ** 2 - u * u)) - Math.max(0, high) - half
  }
  // the thumb lies beside them: it comes away from a knee as far as it would go into it
  const away = (): [name: string, turn: (share: number) => Quat][] => {
    const joints = [1, 2, 3].map((k) => at(`thumb_0${k}`)), first = wrist.map((v, k) => v + rotate(hand, less(joints[0], at('hand')))[k]) as Vec3, last = less(joints[2], joints[1])
    const flesh = [joints[1], joints[2], joints[2].map((v, k) => v + last[k] * LAST) as Vec3].map((v) => less(v, joints[0])), axis = unit(cross(flesh[0], handFrame(rig, side).u))
    const lowest = (angle: number) => { const q = mul(hand, axisAngle(axis, angle)), on = (v: Vec3, share: number) => above(first.map((c, k) => c + rotate(q, v)[k] * share) as Vec3); return Math.min(on(flesh[0], 0.5) - THENAR, on(flesh[0], 1) - THENAR / 2, on(flesh[1], 1), on(flesh[2], 1)) }
    let from = 0, to = RISES * deg
    if (lowest(0) > 0) to = 0
    else for (let i = 0; i < 8; i++) { const mid = (from + to) / 2; if (lowest(mid) > 0) to = mid; else from = mid }
    return [[`thumb_01_${side}`, (share) => axisAngle(axis, share * to)]]
  }
  const fingers = (Object.keys(EASE) as (keyof typeof EASE)[]).flatMap((digit, f) => {
    const joints = [1, 2, 3].map((k) => at(`${digit}_0${k}`)), long = [less(joints[1], joints[0]), less(joints[2], joints[1])], bones = [...long, long[1].map((v) => v * LAST) as Vec3], lift = LIFTS * (1 + Math.sin(2.4 * f + 3 * over.loose)) + (f > 1 ? (over.knee ? 1.6 : 1) * OUTER : 0), own = OWN * Math.sin(1.7 * f + 2 * over.loose)
    const ways = EASE[digit].map(([from, to], k) => [(from + (k ? own : over.knee ? -OPENS : 0)) * deg, (to + (k ? own : 0)) * deg])
    let p = wrist.map((v, k) => v + rotate(hand, less(joints[0], at('hand')))[k]) as Vec3, q = hand
    const limb = BODY_TABLE.limbs[side].fingers[digit]
    return limb.map(({ axis, bend }, k): [string, (share: number) => Quat] => {
      const bent = (by: number, to: Quat, j = k) => mul(to, axisAngle(limb[j].axis as unknown as Vec3, by - limb[j].bend)), end = (to: Quat, from: Vec3, j = k) => { const o = rotate(to, bones[j]); return from.map((v, i) => v + o[i]) as Vec3 }
      // as low as this bone comes, and those beyond it if they bent no more than they must
      const lowest = (angle: number) => { let to = bent(angle, q), at = end(to, p), low = above(at); for (let j = k + 1; j < 3; j++) (to = bent(ways[j][0], to, j)), (at = end(to, at, j)), (low = Math.min(low, above(at))); return low }
      let [from, to] = ways[k]
      if (lowest(to) > lift) from = to
      else if (lowest(from) > lift) for (let i = 0; i < 10; i++) { const mid = (from + to) / 2; if (lowest(mid) > lift) from = mid; else to = mid }
      const angle = from
      q = bent(angle, q)
      p = end(q, p)
      return [`${digit}_0${k + 1}_${side}`, (share) => axisAngle(axis as unknown as Vec3, share * (angle - bend))]
    })
  })
  return over.knee ? [...fingers, ...away()] : fingers
}

/** What a hand closes round: a box, its middle and its turns about the vertical and forward. */
export interface Block { size: Vec3; at: Vec3; yaw: number; roll: number }
/** How far fingers bend that close round an edge, degrees, from straight on; and how far where they meet nothing. Our choice, inside the 90, 100 and 70 a finger can do. */
const CLOSES = { finger: [[-6, 78], [0, 80], [0, 50]], thumb: [[-30, 30], [-10, 40], [-10, 50]] } as const, LOOSE = { finger: [16, 24, 14], thumb: [4, 8, 8] } as const
/** half a finger that is pressed on something, in palms, and how finely its way is searched, degrees */
const PAD = 0.062, STEP = 6
/** How much thicker each bone of a finger is than that for a hand that takes a small thing by its sides, and all of them on somebody heavy, metres: found on the skin of five people of ours. */
const THICKER = { thumb: [0, 0, 3], index: [2.4, 0.8, 0.6], middle: [1.6, 1.2, 1.2], ring: [1.6, 0.8, 2.6], pinky: [1.2, 0.2, 1.8], heavy: 1.8 } as const
const thicker = (rig: Rig, digit: 'thumb' | 'index' | 'middle' | 'ring' | 'pinky', k: number) => (THICKER[digit][k] + THICKER.heavy * clamp((rig.measures.bmi - 24) / 11, 0, 1)) / 1000

/** Open on the reach, close on the sides, then curl round the edge as the wrist turns. */
export interface Preshape { open: number; close: number; wide: number; wrap: number; press: number }
// Degrees against a flat side. The last two joints stay long. The shorter
// fingers bend further at the knuckle while the wrists are turned down.
const FLAT = { thumb: [12, 2, -10], index: 8, middle: 8, ring: 10, pinky: 10 } as const
interface Grip {
  small?: boolean
  shape?: Preshape
  thumb?: { last?: number; dt: number }
}

/** The way each finger is turned at its joints beyond how it lies at rest, for a hand at `wrist` turned to `hand` that closes round a box: each bone bends until it
 *  meets it, first the knuckle, then what is beyond. */
export function clasped(rig: Rig, side: Side, wrist: Vec3, hand: Quat, box: Block, { small, shape, thumb }: Grip = {}): [name: string, turn: (share: number) => Quat][] {
  const at = (n: string) => rig.rest[bone(`${n}_${side}`)], less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], half = PAD * handFrame(rig, side).palm, c = Math.cos(box.yaw), s = Math.sin(box.yaw), rc = Math.cos(box.roll), rs = Math.sin(box.roll)
  /** air between a point and the box, less than nothing inside it */
  const air = (p: Vec3) => {
    const [x, y, z] = less(p, box.at), u = x * c - z * s, out = [Math.abs(u * rc + y * rs) - box.size[0] / 2, Math.abs(y * rc - u * rs) - box.size[1] / 2, Math.abs(x * s + z * c) - box.size[2] / 2]
    return Math.hypot(Math.max(0, out[0]), Math.max(0, out[1]), Math.max(0, out[2])) + Math.min(0, Math.max(...out)) - half
  }
  return (['thumb', 'index', 'middle', 'ring', 'pinky'] as const).flatMap((digit) => {
    const kind = digit === 'thumb' ? 'thumb' : 'finger', joints = [1, 2, 3].map((k) => at(`${digit}_0${k}`)), long = [less(joints[1], joints[0]), less(joints[2], joints[1])], bones = [...long, long[1].map((v) => v * LAST) as Vec3]
    let p = wrist.map((v, k) => v + rotate(hand, less(joints[0], at('hand')))[k]) as Vec3, q = hand
    const limb = BODY_TABLE.limbs[side].fingers[digit]
    return limb.map(({ axis, bend }, k): [string, (share: number) => Quat] => {
      const turn = (angle: number): [string, (share: number) => Quat] =>
        [`${digit}_0${k + 1}_${side}`, share => axisAngle(axis as unknown as Vec3, share * (angle * deg - bend))]
      const [from, most] = CLOSES[kind][k]
      let target = 0
      if (shape) {
        const straight = k ? from : digit === 'thumb' ? -8 : mix(2, from, shape.wide)
        const flat = digit === 'thumb' ? FLAT.thumb[k] : k ? 0 : 21 + FLAT[digit] * shape.press
        target = mix(straight, flat, shape.close)
        // In the air there is no contact to search for. Against a side
        // only the knuckles need a stop. The thumb clears the corner.
        if (!shape.wrap && (!shape.close || k || digit === 'thumb')) return turn(mix(bend / deg, target, shape.open))
      }
      const bent = (by: number, to: Quat, j = k) => mul(to, axisAngle(limb[j].axis as unknown as Vec3, by * deg - limb[j].bend)), end = (to: Quat, o: Vec3, share = 1, j = k) => { const on = rotate(to, bones[j]); return o.map((v, i) => v + on[i] * share) as Vec3 }
      // this bone, and those beyond it as straight as they go
      const meets = (by: number) => {
        let to = bent(by, q), o = p, least = Infinity
        for (let j = k; j < 3; j++) {
          if (j > k) to = bent(CLOSES[kind][j][0], to, j)
          least = Math.min(least, Math.min(air(end(to, o, 0.5, j)), air((o = end(to, o, 1, j)))) - (small ? thicker(rig, digit, j) : 0))
        }
        return least
      }
      let angle: number = from, free: number = from, least = Infinity, met = false
      for (let by: number = from; by <= most; by += STEP) {
        const gap = meets(by)
        if (gap > 0) {
          free = by
          if (gap < least) (least = gap), (angle = by)
          continue
        }
        let no = by
        if (by > from) for (let i = 0; i < 6; i++) { const mid = (free + no) / 2; if (meets(mid) > 0) free = mid; else no = mid }
        angle = free
        met = true
        break
      }
      // what passes it by comes as near as it can, and hangs loose where there is nothing
      if (!met) angle = mix(angle, LOOSE[kind][k], clamp((least - 0.02) / 0.04, 0, 1))
      q = bent(angle, q)
      p = end(q, p)
      if (shape) {
        // Follow the side only as far as the knuckle can safely go.
        // Keep q and p on the full contact solution for the eventual wrap.
        if (met && digit !== 'thumb') target = Math.min(target, angle)
        angle = mix(bend / deg, mix(target, angle, shape.wrap), shape.open)
      } else if (thumb && thumb.dt > 0 && digit === 'thumb' && k === 1) {
        // A wide load can crowd the thumb as the arms straighten on a stop.
        // Extrapolate the opening by 0.12 s, ignoring small changes in contact.
        const speed = ((thumb.last ?? angle) - angle) / thumb.dt
        thumb.last = angle
        angle = Math.max(from, angle - clamp((speed - 18) * 0.12, 0, 5))
      }
      return turn(angle)
    })
  })
}

/** How far the thumb goes from where it lies at rest to stand against the fingers, degrees, and how it is searched: turns of its first bone, and bends of the other two. */
const AGAINST = { most: 62, steps: [12, 24, 36, 48, 62], ways: 16, bends: [-8, 8, 24, 40] }
/** The way the thumb is turned that stands against the fingers of a hand which takes a box between them: its last bone lies on the side that looks at `face`, about `high` over the middle. */
export function opposed(rig: Rig, side: Side, wrist: Vec3, hand: Quat, box: Block, face: Vec3, high: number): [name: string, turn: (share: number) => Quat][] {
  const at = (n: string) => rig.rest[bone(`${n}_${side}`)], less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], half = PAD * handFrame(rig, side).palm * 1.15, limb = BODY_TABLE.limbs[side].fingers.thumb, c = Math.cos(box.yaw), s = Math.sin(box.yaw)
  const joints = [1, 2, 3].map((k) => at(`thumb_0${k}`)), long = [less(joints[1], joints[0]), less(joints[2], joints[1])], bones = [...long, long[1].map((v) => v * LAST) as Vec3], from = wrist.map((v, k) => v + rotate(hand, less(joints[0], at('hand')))[k]) as Vec3
  const seen = (p: Vec3): Vec3 => { const [x, y, z] = less(p, box.at); return [x * c - z * s, y, x * s + z * c] }
  const more = [0, 1, 2].map((k) => thicker(rig, 'thumb', k)), air = (p: Vec3) => { const o = seen(p).map((v, k) => Math.abs(v) - box.size[k] / 2); return Math.hypot(...o.map((v) => Math.max(0, v))) + Math.min(0, Math.max(...o)) - half }
  // how far a point is before the side it is to lie on
  const before = (p: Vec3) => { const q = less(p, box.at), on = q[0] * face[0] + q[1] * face[1] + q[2] * face[2]; return on - (Math.abs(face[0] * c - face[2] * s) > 0.5 ? box.size[0] : box.size[2]) / 2 - half - more[2] }
  const way = unit(bones[0]), aside = unit(cross(way, Math.abs(way[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), third = cross(way, aside)
  let best = Infinity, found: Quat[] = []
  for (const by of AGAINST.steps) for (let i = 0; i < AGAINST.ways; i++) {
    const a = (i / AGAINST.ways) * 2 * Math.PI, first = axisAngle(aside.map((v, k) => v * Math.cos(a) + third[k] * Math.sin(a)) as Vec3, by * deg)
    for (const two of AGAINST.bends) for (const three of AGAINST.bends) {
      const turns = [first, axisAngle(limb[1].axis as unknown as Vec3, two * deg - limb[1].bend), axisAngle(limb[2].axis as unknown as Vec3, three * deg - limb[2].bend)]
      let q = hand, p = from, cost = by * 0.00012 + (Math.abs(two - 8) + Math.abs(three - 8)) * 0.00004
      const on: Vec3[] = []
      turns.forEach((turn, k) => { q = mul(q, turn); const o = rotate(q, bones[k]), was = p; p = p.map((v, i) => v + o[i]) as Vec3; on.push(was.map((v, i) => (v + p[i]) / 2) as Vec3, p) })
      on.forEach((r, i) => (cost += 6 * Math.max(0, more[i >> 1] - air(r))))
      // the last bone lies on it, over its middle, and not over its edge
      for (const r of on.slice(-2)) cost += Math.abs(before(r))
      const tip = less(on.at(-1)!, box.at), along = tip[0] * -face[2] + tip[2] * face[0]
      cost += 0.35 * Math.abs(along) + 0.25 * Math.abs(tip[1] - high)
      if (cost < best) (best = cost), (found = turns)
    }
  }
  const none: Quat = [0, 0, 0, 1], part = (q: Quat, k: number): Quat => { const v = none.map((n, i) => n + (q[i] * Math.sign(q[3] || 1) - n) * k), n = Math.hypot(...v); return v.map((x) => x / n) as Quat }
  return found.map((turn, k) => [`thumb_0${k + 1}_${side}`, (share: number) => part(turn, share)])
}
