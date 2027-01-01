/**
 * A palm laid on the side of the hip: found on skin and cloth themselves, since the round forms do not know how a flat hand lies on a curved side.
 * The hand moves as its bones do, over cloth that stands still and is asked again once in a while.
 */
import { LIMITS, type Arm } from '../body/joints.ts'
import { DIGITS } from '../body/learnedJoints.ts'
import { skinMatrices, type World } from '../body/pose.ts'
import { bone } from '../body/skeleton.ts'
import { vertexNormals } from '../person/part.ts'
import type { Vec3 } from '../person/vec.ts'
import { deg } from './chance.ts'
import { clamp, dot, less, long, strongest, type Gaps } from './shape.ts'
import type { Skin } from './skin.ts'

/** flex, abd, rot, elbow, pronation, wrist, deviation, how closed each finger is: degrees, a fist being ninety */
const START = [-33, 36, 29, 103, -10, -18, 6, 8, 8, 8, 8]
/** where the fingers begin in that */
const FINGERS = 7
/** degrees that fingers go straighter than a hand hangs, and the thumb from open to closed on the hip, of a fist: it closes until it touches */
const STRAIGHT = 20, THUMB = [-0.35, 0.45]
/** and how much more than the search says a finger closes at most, of a fist */
const CLOSER = 0.1
/** short of what the joints can, for the hand to stay where it lies while the trunk moves over the arm */
const LIMIT = [[-42, LIMITS.arm.flex[1]], LIMITS.arm.abd, LIMITS.arm.rot, LIMITS.arm.elbow, LIMITS.arm.pronation, LIMITS.arm.wrist, [-10, 6], ...DIGITS.slice(1).map(() => [-STRAIGHT, 90])]
/** how much each holds on to where it was, a millimetre for a degree */
const KEEP = [0.06, 0.06, 0.06, 0.06, 0.06, 0.15, 0.15, 0.03, 0.03, 0.03, 0.03]
/** and how much a finger asks to be as closed as the next one */
const EVEN = 0.12
/** where the knuckles go: degrees round the side from straight ahead, how far the hand points down, and metres of the fork of the thumb above the waist */
const ROUND = 75, DOWN = 20, FORK = 0.02
/** metres from the middle of wrist, index and little finger to the cloth when the hand is flat on it */
const THICK = [0.032, 0.026, 0.016]
/** metres of cloth that smooth its surface, and that a hand sinks into it unseen */
const SMOOTH = 0.009, GIVE = 0
/** metres that a palm laid really weighs into the cloth, and that a digit may be in it */
const WEIGHS = 0.002, DEEP = 0.0015
/** steps for the bones alone, then for the skin, and after how many the cloth is asked again */
const BONES_ONLY = 8, STEPS = 28, AGAIN = 8
/** times that the hand is asked how it really lies, and the part of what is wrong that it then moves */
const ROUNDS = 6, PART = 0.9
/** one in so many points of a hand is asked */
const SPARSE = 3

export interface Laid { arm: number[]; digits: Arm }

/** `gap`: metres that a hand is from what it lies on. */
export function laid(skin: Skin, rest: Vec3[], waist: number, pose: (arm: number[], digits: Arm) => World, gap: (world: World, side: 'l') => Gaps): Laid {
  const names = strongest(skin), used = [...new Set(Uint32Array.from(skin.indices))], bare = used.filter((v) => /^(hand|thumb|index|middle|ring|pinky).*_l$/.test(names[v])).filter((_, i) => i % SPARSE === 0)
  const digit = bare.map((v) => DIGITS.findIndex((n) => names[v].startsWith(n))), joint = bare.map((v) => Number(names[v].match(/_0(\d)/)?.[1] ?? 0))
  const over = used.filter((v) => /^(pelvis|spine|hip_half|thigh)/.test(names[v]))
  const posed = (q: number[]) => {
    const closed = q.slice(FINGERS), fist = Math.max(0, closed.reduce((a, b) => a + b) / closed.length)
    const digits: Arm = { ...Object.fromEntries(DIGITS.map((d, i) => [d, i ? (closed[i - 1] - fist) / 90 : THUMB[0]])), stretch: 1 }
    return { arm: [...q.slice(0, FINGERS), fist].map((v) => v * deg), digits }
  }
  const worldOf = (q: number[]) => { const { arm, digits } = posed(q); return pose(arm, digits) }
  const still = new Float64Array(bare.length * 3)
  let cloth = new Float64Array(), out = new Float64Array(), far = new Float64Array()

  /** The cloth as it lies in this pose, and the hand as its bones carry it. */
  const ask = (q: number[]) => {
    const world = worldOf(q), all = skin.posed(world), normals = vertexNormals(all, Uint32Array.from(skin.indices)), matrices = skinMatrices(rest, world)
    bare.forEach((v, i) => still.set(unblended(skin, matrices, v, [all[v * 3], all[v * 3 + 1], all[v * 3 + 2]]), i * 3))
    const near = outermost(over.filter((v) => all[v * 3] > 0.03 && Math.abs(all[v * 3 + 1] - waist) < 0.24), all)
    cloth = Float64Array.from(near.flatMap((v) => [...all.subarray(v * 3, v * 3 + 3)]))
    out = Float64Array.from(near.flatMap((v) => [...normals.subarray(v * 3, v * 3 + 3)]))
    far = new Float64Array(near.length)
  }
  /** Metres outside the cloth, smooth from one place to the next. */
  const off = (x: number, y: number, z: number) => {
    let least = Infinity, sum = 0, all = 0
    for (let c = 0; c < cloth.length; c += 3) {
      const l = (cloth[c] - x) ** 2 + (cloth[c + 1] - y) ** 2 + (cloth[c + 2] - z) ** 2
      far[c / 3] = l
      if (l < least) least = l
    }
    for (let c = 0; c < cloth.length; c += 3) {
      const d = (far[c / 3] - least) / (2 * SMOOTH ** 2)
      if (d > 8) continue
      const w = Math.exp(-d)
      all += w
      sum += w * ((x - cloth[c]) * out[c] + (y - cloth[c + 1]) * out[c + 1] + (z - cloth[c + 2]) * out[c + 2])
    }
    return sum / all
  }
  const at = (world: World, name: string) => world.position[bone(`${name}_l`)]
  const placed = (world: World) => {
    const wrist = at(world, 'hand'), middle = at(world, 'middle_01'), way = less(middle, wrist)
    return { down: way[1] / long(way) + Math.sin(DOWN * deg), round: Math.atan2(middle[0], middle[2]) - ROUND * deg, fork: (at(world, 'thumb_02')[1] + at(world, 'index_01')[1]) / 2 - waist - FORK }
  }
  const kept = (q: number[], from: number[]) => [...q.map((v, k) => (v - from[k]) * KEEP[k]), ...q.slice(FINGERS + 1).map((v, i) => (v - q[FINGERS + i]) * EVEN)]
  /** a flat hand of nothing but bones */
  const flat = (q: number[], from: number[]) => {
    const world = worldOf(q), { down, round, fork } = placed(world)
    return [...['hand', 'index_01', 'pinky_01'].map((n, i) => (off(...at(world, n)) - THICK[i]) * 800), fork * 600, down * 60, round * 40, ...kept(q, from)]
  }
  /** metres that the smoothed cloth has each quarter of the palm and each digit further out than it is */
  let firm = 300, wrong = new Array<number>(4 + DIGITS.length).fill(0)
  /** and one of skin: heel and knuckles, each by the index and by the little finger, then the three pieces of every digit, all as near as can be and none inside */
  const lying = (q: number[], from: number[]) => {
    const world = worldOf(q), matrices = skinMatrices(rest, world), { down, round, fork } = placed(world), wrist = at(world, 'hand'), middle = at(world, 'middle_01'), ahead = less(middle, wrist), across = less(at(world, 'pinky_01'), at(world, 'index_01'))
    const near = new Array<number>(19).fill(1e-12), deep = new Array<number>(19).fill(0)
    bare.forEach((v, i) => {
      const p = blended(skin, matrices, v, still, i), away = off(...p)
      const piece = digit[i] < 0 ? (dot(less(p, wrist), ahead) > dot(ahead, ahead) / 2 ? 2 : 0) + (dot(less(p, middle), across) > 0 ? 1 : 0) : 4 + 5 * (3 - joint[i]) + digit[i], gap = away - wrong[piece < 4 ? piece : 4 + digit[i]]
      near[piece] += Math.exp(-gap / 0.002)
      deep[piece] += Math.min(0, gap + GIVE) ** 2
    })
    // the thumb is closed last, and must only not be inside while it is open
    const weight = (i: number) => (i === 4 || i === 9 ? 0 : i < 4 ? 1 : i === 14 ? 0.4 : i < 9 ? 0.5 : 0.35)
    return [...near.map((v, i) => (0.002 - 0.002 * Math.log(v)) * 1000 * weight(i)), ...deep.map((v) => Math.sqrt(v) * firm), fork * 250, down * 30, round * 10, ...kept(q, from)]
  }

  const closing = (q: number[]): { laid: Laid; gaps: Gaps } => {
    const { arm, digits } = posed(q)
    const fist = arm[FINGERS] / deg / 90
    let open = DIGITS.map((_, i) => (i ? -STRAIGHT / 90 - fist : THUMB[0])), shut = DIGITS.map((d, i) => (i ? (digits[d] ?? 0) + CLOSER : THUMB[1]))
    const closed = (by: number[]): Arm => ({ ...digits, ...Object.fromEntries(DIGITS.map((d, i) => [d, by[i]])) })
    for (let round = 0; round < 6; round++) {
      const half = open.map((v, i) => (v + shut[i]) / 2), { ends, middles } = gap(pose(arm, closed(half)), 'l'), meets = half.map((_, i) => Math.min(ends[i], middles[i]) < 0)
      open = open.map((v, i) => (meets[i] ? v : half[i]))
      shut = shut.map((v, i) => (meets[i] ? half[i] : v))
    }
    const laid = { arm, digits: closed(open) }
    return { laid, gaps: gap(pose(arm, laid.digits), 'l') }
  }

  let q = START
  const settle = (errors: typeof lying, steps: number) => {
    const from = q
    let e = errors(q, from), cost = dots(e, e), damp = 0.5
    for (let step = 1; step <= steps; step++) {
      const slope = q.map((_, k) => errors(q.map((v, i) => (i === k ? v + 0.3 : v)), from).map((v, i) => (v - e[i]) / 0.3)), way = slope.map((row) => dots(row, e))
      let better = false
      for (let tries = 0; tries < 9 && !better; tries++, damp *= better ? 0.2 : 8) {
        const by = linear(slope.map((a, i) => slope.map((b, j) => dots(a, b) + (i === j ? damp : 0))), way), next = q.map((v, k) => clamp(v - clamp(by[k], -8, 8), LIMIT[k][0], LIMIT[k][1])), then = errors(next, from), c = dots(then, then)
        if (c < cost) (better = true), (q = next), (e = then), (cost = c)
      }
      if (better && step % AGAIN && step < steps) continue
      firm = Math.min(1500, firm * 1.7)
      ask(q)
      e = errors(q, from)
      cost = dots(e, e)
      damp = 0.5
    }
  }
  ask(q)
  settle(flat, BONES_ONLY)
  settle(lying, STEPS)
  // the search knows the cloth only smoothed: the heel, the knuckles on both sides, and each digit that is deeper than skin gives way, move by what they really are off
  const parts = ({ quarters: [a, b, c, d] }: Gaps) => [Math.min(a, b), Math.min(a, b), c, d]
  const bad = ({ gaps }: ReturnType<typeof closing>) => 8 * Math.max(0, -DEEP - gaps.hand) + parts(gaps).slice(1).reduce((s, v) => s + Math.abs(v + WEIGHS), 0)
  let best = closing(q)
  for (let i = 0, last = best; i < ROUNDS; i++) {
    const { ends, middles, roots } = last.gaps, quarters = parts(last.gaps)
    wrong = wrong.map((v, k) => (k < 4 ? v - (quarters[k] + WEIGHS) * PART : Math.max(0, v - (Math.min(ends[k - 4], middles[k - 4], roots[k - 4]) + DEEP) * PART)))
    settle(lying, AGAIN)
    last = closing(q)
    if (bad(last) < bad(best)) best = last
  }
  return best.laid
}

const dots = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0)

/** Without what lies under other cloth: trousers under a shirt. */
function outermost(points: number[], all: Float32Array): number[] {
  const cell = (v: number) => `${Math.round(all[v * 3 + 1] / 0.03)} ${Math.round(Math.atan2(all[v * 3], all[v * 3 + 2]) / 0.2)}`, reach = (v: number) => Math.hypot(all[v * 3], all[v * 3 + 2]), most = new Map<string, number>()
  for (const v of points) most.set(cell(v), Math.max(most.get(cell(v)) ?? 0, reach(v)))
  return points.filter((v) => reach(v) > most.get(cell(v))! - 0.012)
}

/** Where a point of a hand is, from where its bones have it at rest, and back. */
function blended({ skinIndex, skinWeight }: Skin, m: Float64Array, v: number, still: Float64Array, i: number): Vec3 {
  const p: Vec3 = [0, 0, 0], x = still[i * 3], y = still[i * 3 + 1], z = still[i * 3 + 2]
  for (let k = v * 4; k < v * 4 + 4; k++) for (let c = 0, b = skinIndex[k] * 12; skinWeight[k] && c < 3; c++, b += 4) p[c] += skinWeight[k] * (m[b] * x + m[b + 1] * y + m[b + 2] * z + m[b + 3])
  return p
}
function unblended({ skinIndex, skinWeight }: Skin, m: Float64Array, v: number, p: Vec3): Vec3 {
  const all = new Array<number>(12).fill(0)
  for (let k = v * 4; k < v * 4 + 4; k++) for (let c = 0; c < 12; c++) all[c] += skinWeight[k] * m[skinIndex[k] * 12 + c]
  return linear([0, 4, 8].map((r) => all.slice(r, r + 3)), p.map((x, c) => x - all[c * 4 + 3])) as Vec3
}

/** Solves a small system of equations. */
export function linear(A: number[][], b: number[]): number[] {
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
