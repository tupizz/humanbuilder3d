/**
 * How somebody carries themselves: the round of the upper back, the tilt of the pelvis and how far ahead the head is.
 * It is part of the body, not of a pose: the skin and the joints at rest are bent, limbs and head only move along,
 * so arms hang plumb and the eyes stay level whatever the back does.
 */
import { BONES, PARENTS } from '../body/skeleton.ts'
import type { Person } from './person.ts'
import type { Vec3 } from './vec.ts'
import { byAge } from './years.ts'

const deg = Math.PI / 180
/** one standard deviation of people of one age, degrees: Wakayama Spine Study up to 49 years; for the head, doi 10.3390/app14198639 */
const SPREAD = { back: 8, pelvis: 6, head: 6 }
/** by age, women and men: degrees the back gets rounder (between the Wakayama study and the review PMC8268398), degrees the pelvis tips back, metres the neck goes ahead of the sacrum (both Wakayama) */
const AGES = [40, 55, 65, 75, 85], BACK = [0, 4, 8, 12, 16]
const PELVIS = [[0, 1.3, 3.6, 8.5, 10.7], [0, 2.9, 4, 4.5, 8.2]], AHEAD = [[0, 0.011, 0.021, 0.043, 0.07], [0, 0.016, 0.019, 0.025, 0.05]]
/** degrees a year that the line from neck to ear falls forward */
const HEAD = 0.16, HEAD_FROM = 31

export interface Bend {
  /** heights from the hips to the head, evenly apart; the line that keeps its length, and where it goes */
  from: number
  step: number
  line: Float64Array
  y: Float64Array
  z: Float64Array
  turn: Float64Array
  arm: Vec3
  head: Vec3
}

const STEPS = 96, ROUND = 5, RISES = 0.55
/** what carries each bone: the trunk, or a part that only moves along */
const PART = BONES.map((_, b) => {
  for (let i = b; i >= 0; i = PARENTS[i]) {
    if (/^(upperarm|shoulder_half)/.test(BONES[i])) return 'arm'
    if (/^thigh/.test(BONES[i])) return 'leg'
    if (BONES[i] === 'head') return 'head'
  }
  return 'trunk'
})

/** `place` gives the bones of the straight body, `size` how many of its units a metre has. */
export function bendOf(p: Person, place: (name: string) => Vec3, size: number): Bend | undefined {
  const own = p.posture, back = (byAge(p, BACK, BACK, AGES) + own.back * SPREAD.back) * deg, pelvis = (own.pelvis * SPREAD.pelvis - byAge(p, PELVIS[0], PELVIS[1], AGES)) * deg
  const ahead = byAge(p, AHEAD[0], AHEAD[1], AGES) * size, neck = (Math.max(0, p.age - HEAD_FROM) * HEAD + own.head * SPREAD.head) * deg
  if (!back && !pelvis && !ahead && !neck) return
  const [hip, low, mid, high, base, head] = ['thigh_l', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head'].map(place)
  const at = (a: Vec3, b: Vec3, t: number) => a[1] + (b[1] - a[1]) * t
  // sacrum, twelfth and fourth vertebra of the chest, seventh of the neck
  const S1 = at(hip, low, 0.7), T12 = mid[1], T4 = at(high, base, 0.4), C7 = at(base, head, 0.4), top = head[1]
  // the turn of the lowest ribs that leaves the neck where it should be over the sacrum; by the seventh vertebra of the neck the back has begun to rise again
  const loin = (T12 - S1) / 2, chest = (T4 - T12) / 2, upper = ((C7 - T4) * (1 + RISES)) / 2
  const ribs = (ahead - pelvis * loin - back * (chest + upper)) / (loin + 2 * chest + upper), over = ribs + back
  // the neck goes from the slope of the back to an upright head, and by the way turns as a whole as far as asked
  const bow = 2 * neck - (over * RISES) / 2
  const knots: [number, number][] = [[hip[1], pelvis], [S1, pelvis], [T12, ribs], [T4, over], [C7, over * RISES], [(C7 + top) / 2, bow], [top, 0]]
  // the line lies in the middle of the trunk, so what the front loses the back gains
  const middle: [number, number][] = [[hip[1], hip[2]], [low[1], low[2] + 0.05 * size], [mid[1], mid[2] + 0.075 * size], [high[1], high[2] + 0.075 * size], [base[1], base[2]], [head[1], head[2]]]
  const on = (list: [number, number][], y: number) => {
    let i = 1
    while (i < list.length - 1 && list[i][0] < y) i++
    const [a, b] = [list[i - 1], list[i]]
    return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])))
  }
  const from = hip[1], step = (top - from) / STEPS, line = new Float64Array(STEPS + 1), y = new Float64Array(STEPS + 1), z = new Float64Array(STEPS + 1), turn = new Float64Array(STEPS + 1)
  for (let i = 0; i <= STEPS; i++) turn[i] = on(knots, from + i * step)
  // no vertebra turns much more than the next one
  for (let pass = 0; pass < 3; pass++) {
    const sharp = turn.slice()
    for (let i = 0; i <= STEPS; i++) {
      let sum = 0
      for (let k = i - ROUND; k <= i + ROUND; k++) sum += k > STEPS ? 0 : sharp[Math.max(0, k)]
      turn[i] = sum / (2 * ROUND + 1)
    }
  }
  for (let i = 0; i <= STEPS; i++) {
    line[i] = on(middle, from + i * step)
    if (!i) {
      y[0] = from
      z[0] = line[0]
      continue
    }
    const t = (turn[i] + turn[i - 1]) / 2, c = Math.cos(t), s = Math.sin(t), dz = line[i] - line[i - 1]
    y[i] = y[i - 1] + c * step - s * dz
    z[i] = z[i - 1] + s * step + c * dz
  }
  const bend: Bend = { from, step, line, y, z, turn, arm: [0, 0, 0], head: [0, 0, 0] }
  const shift = (a: Vec3) => trunk(bend, a).map((v, k) => v - a[k]) as Vec3
  bend.arm = shift(place('upperarm_l'))
  bend.head = shift(head)
  bend.arm[0] = 0
  return bend
}

function trunk({ from, step, line, y, z, turn }: Bend, p: Vec3): Vec3 {
  const t = Math.min(STEPS, Math.max(0, (p[1] - from) / step)), i = Math.min(STEPS - 1, Math.floor(t)), f = t - i
  const mid = (a: Float64Array) => a[i] + (a[i + 1] - a[i]) * f, angle = mid(turn), c = Math.cos(angle), s = Math.sin(angle), over = p[1] - from - t * step, ahead = p[2] - mid(line)
  return [p[0], mid(y) + c * over - s * ahead, mid(z) + s * over + c * ahead]
}

/** Where a place that goes with this bone comes to lie. */
export function carried(bend: Bend, b: number, p: Vec3): Vec3 {
  const part = PART[b]
  if (part === 'leg') return p
  if (part === 'trunk') return trunk(bend, p)
  const by = bend[part]
  return [p[0], p[1] + by[1], p[2] + by[2]]
}

/** The same for a skin that hangs on several bones. */
export function carry(bend: Bend, positions: Float32Array, skinIndex: ArrayLike<number>, skinWeight: ArrayLike<number>, count: number): void {
  for (let v = 0; v < count; v++) {
    let trunkShare = 0, legShare = 0, armShare = 0, headShare = 0
    for (let k = v * 4; k < v * 4 + 4; k++) {
      const part = PART[skinIndex[k]]
      if (part === 'trunk') trunkShare += skinWeight[k]
      else if (part === 'leg') legShare += skinWeight[k]
      else if (part === 'arm') armShare += skinWeight[k]
      else headShare += skinWeight[k]
    }
    if (legShare === 1) continue
    const o = v * 3, rest = legShare + armShare + headShare
    let x = positions[o] * rest, y = positions[o + 1] * rest + armShare * bend.arm[1] + headShare * bend.head[1], z = positions[o + 2] * rest + armShare * bend.arm[2] + headShare * bend.head[2]
    if (trunkShare) {
      const q = trunk(bend, [positions[o], positions[o + 1], positions[o + 2]])
      x += trunkShare * q[0]
      y += trunkShare * q[1]
      z += trunkShare * q[2]
    }
    positions[o] = x
    positions[o + 1] = y
    positions[o + 2] = z
  }
}
