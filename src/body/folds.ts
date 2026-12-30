/**
 * The folds of a pose: a small net hears how the joints turn and says how strongly each of 3000 learned shapes acts.
 * Based on MHR, Copyright (c) Meta Platforms, Inc. and affiliates, Apache 2.0 (docs/licences/mhr.txt).
 */
import type { World } from './pose.ts'
import type { Quat } from './quat.ts'
import { BONES } from './skeleton.ts'
import { unpack } from './packed.ts'

type M3 = Float64Array

/** What the net knows of each shape: `first` tells where its weights begin. */
interface Net {
  /** the weights of each shape, one shape after the other, and which number of the joints each one hears */
  first: Uint32Array
  heard: Uint16Array
  weight: Float32Array
  unit: Float32Array
  /** what the net says at rest */
  still: Float64Array
}

export interface FoldData extends Net {
  /** for each joint of the model: its parent, the bone of ours that carries it, its fixed turn and its turn at rest */
  parent: Uint8Array
  bone: Uint8Array
  fixed: Float32Array
  rest: Float32Array
  /** joints that take the place of two or that share a turn: see `turns` */
  special: Map<number, 'hinge' | 'untwist'>
  start: Uint32Array
  vertex: Uint16Array
  /** 1 for each vertex that any shape moves */
  moved: Uint8Array
  delta: Int8Array
  /** `refold` brings about only what happens to the vertices that are marked so */
  only?: { keep: Uint8Array; as: 0 | 1 }
}

const SHAPES = 3000
/** numbers that each joint tells the net */
const SIX = 6

export async function readFolds(bytes: Uint8Array): Promise<FoldData> {
  const file = await unpack(bytes), names = file.index.joints!
  const counts = file.array('counts'), start = new Uint32Array(SHAPES + 1), first = new Uint32Array(SHAPES + 1)
  counts.forEach((n, c) => (start[c + 1] = start[c] + n))
  // the shapes come in order, each as its distance from the one before
  let shape = 0
  for (const step of file.array('out')) first[(shape += step) + 1]++
  for (let c = 0; c < SHAPES; c++) first[c + 1] += first[c]
  const vertex = Uint16Array.from(file.array('vertex')), unitOf = file.index.arrays.weight.units![0]
  for (let c = 0; c < SHAPES; c++) for (let i = start[c] + 1; i < start[c + 1]; i++) vertex[i] += vertex[i - 1]
  const planes = file.array('delta'), n = vertex.length, delta = new Int8Array(n * 3), moved = new Uint8Array(1 << 16)
  for (let i = 0; i < n; i++) {
    moved[vertex[i]] = 1
    for (let k = 0; k < 3; k++) delta[i * 3 + k] = planes[k * n + i]
  }
  const data: FoldData = {
    parent: file.array('parent') as Uint8Array,
    bone: file.array('bone') as Uint8Array,
    fixed: file.array('fixed') as Float32Array,
    rest: file.array('rest') as Float32Array,
    special: new Map(names.flatMap((name, j): [number, 'hinge' | 'untwist'][] => (/_talocrural$/.test(name) ? [[j, 'hinge']] : name === 'c_neck_twist0_proc' ? [[j, 'untwist']] : []))),
    first,
    heard: file.array('heard') as Uint16Array,
    weight: Float32Array.from(file.array('weight'), (w) => w * unitOf),
    start, vertex, moved, delta,
    unit: file.array('unit') as Float32Array,
    still: new Float64Array(SHAPES),
  }
  if (data.heard.some((from, i) => i % SIX && from !== data.heard[i - 1] + 1) || first.some((i) => i % SIX)) throw new Error('A shape of the folds hears a part of a joint: tools/mhr writes whole ones.')
  hear(data, BONES.map((): Quat => [0, 0, 0, 1]), heard)
  say(data, heard, data.still)
  return data
}

/** Two 3x3 turns one after the other, from these places on; `out` may be one of the two. */
function product(a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number, out: M3, o: number): void {
  const a0 = a[i], a1 = a[i + 1], a2 = a[i + 2], a3 = a[i + 3], a4 = a[i + 4], a5 = a[i + 5], a6 = a[i + 6], a7 = a[i + 7], a8 = a[i + 8]
  const b0 = b[j], b1 = b[j + 1], b2 = b[j + 2], b3 = b[j + 3], b4 = b[j + 4], b5 = b[j + 5], b6 = b[j + 6], b7 = b[j + 7], b8 = b[j + 8]
  out[o] = a0 * b0 + a1 * b3 + a2 * b6
  out[o + 1] = a0 * b1 + a1 * b4 + a2 * b7
  out[o + 2] = a0 * b2 + a1 * b5 + a2 * b8
  out[o + 3] = a3 * b0 + a4 * b3 + a5 * b6
  out[o + 4] = a3 * b1 + a4 * b4 + a5 * b7
  out[o + 5] = a3 * b2 + a4 * b5 + a5 * b8
  out[o + 6] = a6 * b0 + a7 * b3 + a8 * b6
  out[o + 7] = a6 * b1 + a7 * b4 + a8 * b7
  out[o + 8] = a6 * b2 + a7 * b5 + a8 * b8
}
/** The first turned back, then the one at `j` in the second. */
function between(a: M3, b: M3, j: number, out: M3): void {
  const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8]
  const b0 = b[j], b1 = b[j + 1], b2 = b[j + 2], b3 = b[j + 3], b4 = b[j + 4], b5 = b[j + 5], b6 = b[j + 6], b7 = b[j + 7], b8 = b[j + 8]
  out[0] = a0 * b0 + a3 * b3 + a6 * b6
  out[1] = a0 * b1 + a3 * b4 + a6 * b7
  out[2] = a0 * b2 + a3 * b5 + a6 * b8
  out[3] = a1 * b0 + a4 * b3 + a7 * b6
  out[4] = a1 * b1 + a4 * b4 + a7 * b7
  out[5] = a1 * b2 + a4 * b5 + a7 * b8
  out[6] = a2 * b0 + a5 * b3 + a8 * b6
  out[7] = a2 * b1 + a5 * b4 + a8 * b7
  out[8] = a2 * b2 + a5 * b5 + a8 * b8
}

/** where every joint is turned to, and room for the turns on the way: nothing is made anew for a picture */
let placed: M3 = new Float64Array(0)
const base: M3 = new Float64Array(9), local: M3 = new Float64Array(9), about: M3 = Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1)

/** The first two columns of every joint's own turn, less those of no turn: SIX numbers per joint, from the third joint on. */
function hear({ parent, bone, fixed, rest, special }: FoldData, turns: Quat[], out: Float32Array): void {
  const joints = parent.length
  if (placed.length < joints * 9) placed = new Float64Array(joints * 9)
  for (let j = 0; j < joints; j++) {
    // taken out one by one: four at a time makes an object of each
    const turn = turns[bone[j]], x = turn[0], y = turn[1], z = turn[2], w = turn[3]
    local[0] = 1 - 2 * (y * y + z * z)
    local[1] = 2 * (x * y - z * w)
    local[2] = 2 * (x * z + y * w)
    local[3] = 2 * (x * y + z * w)
    local[4] = 1 - 2 * (x * x + z * z)
    local[5] = 2 * (y * z - x * w)
    local[6] = 2 * (x * z - y * w)
    local[7] = 2 * (y * z + x * w)
    local[8] = 1 - 2 * (x * x + y * y)
    product(local, 0, rest, j * 9, placed, j * 9)
  }
  for (let j = 2, o = 0; j < joints; j++, o += SIX) {
    const how = special.get(j)
    product(placed, parent[j] * 9, fixed, j * 9, base, 0)
    if (how === 'hinge') {
      // the ankle first bends about one axis alone; the joint under it takes the rest
      const f = (j + 1) * 9
      between(base, placed, f, local)
      const a = Math.atan2(local[3] * fixed[f] + local[4] * fixed[f + 1] + local[5] * fixed[f + 2], local[0] * fixed[f] + local[1] * fixed[f + 1] + local[2] * fixed[f + 2])
      about[0] = about[4] = Math.cos(a)
      about[3] = Math.sin(a)
      about[1] = -about[3]
      product(base, 0, about, 0, placed, j * 9)
    }
    between(base, placed, j * 9, local)
    // this one gives back the whole turn of the neck about itself, its neighbour half of it
    if (how === 'untwist') product(local, 0, local, 0, local, 0)
    out[o] = local[0] - 1
    out[o + 1] = local[3]
    out[o + 2] = local[6]
    out[o + 3] = local[1]
    out[o + 4] = local[4] - 1
    out[o + 5] = local[7]
  }
}

/** What the net makes of what it hears, one number per shape. */
function say({ first, heard: from, weight }: Net, heard: Float32Array, out: Float64Array): void {
  for (let c = 0, i = 0; c + 1 < first.length; c++) {
    const end = first[c + 1]
    // four sums side by side: the machine does not wait for one to add to the next
    let p = 0, q = 0, r = 0, s = 0
    // a shape hears all of a joint, so where the numbers of two joints begin is all there is to look up
    for (; i + SIX < end; i += 2 * SIX) {
      const a = from[i], b = from[i + SIX]
      p = p + weight[i] * heard[a] + weight[i + 4] * heard[a + 4] + weight[i + 8] * heard[b + 2]
      q = q + weight[i + 1] * heard[a + 1] + weight[i + 5] * heard[a + 5] + weight[i + 9] * heard[b + 3]
      r = r + weight[i + 2] * heard[a + 2] + weight[i + 6] * heard[b] + weight[i + 10] * heard[b + 4]
      s = s + weight[i + 3] * heard[a + 3] + weight[i + 7] * heard[b + 1] + weight[i + 11] * heard[b + 5]
    }
    if (i < end) {
      const a = from[i]
      p = p + weight[i] * heard[a] + weight[i + 4] * heard[a + 4] + weight[i + 5] * heard[a + 5]
      q += weight[i + 1] * heard[a + 1]
      r += weight[i + 2] * heard[a + 2]
      s += weight[i + 3] * heard[a + 3]
      i = end
    }
    out[c] = p + q + r + s
  }
}

/** How strongly each shape acts in a pose, less how it acts at rest, in metres per unit of `delta`. */
function shares(data: FoldData, net: Net, world: World, scale: number, out: Float64Array): void {
  const { still, unit } = net
  hear(data, world.rotation, heard)
  say(net, heard, out)
  for (let c = 0; c < unit.length; c++) out[c] = (Math.max(0, out[c]) - Math.max(0, still[c])) * unit[c] * scale
}

const now = new Float64Array(SHAPES), heard = new Float32Array(125 * SIX)

/** Metres that each vertex moves before the bones turn it, 3 per vertex: exactly zero at rest. */
export function fold(data: FoldData, world: World, scale: number, out: Float32Array): Float32Array {
  const { start, vertex, delta } = data
  shares(data, data, world, scale, now)
  out.fill(0)
  for (let c = 0; c < SHAPES; c++) {
    const share = now[c]
    if (!share) continue
    for (let i = start[c]; i < start[c + 1]; i++) {
      const v = vertex[i] * 3
      out[v] += share * delta[i * 3]
      out[v + 1] += share * delta[i * 3 + 1]
      out[v + 2] += share * delta[i * 3 + 2]
    }
  }
  return out
}

/** The same shapes in two parts: what they do to the vertices to keep, and what they do to all others. */
export const parted = (data: FoldData, keep: Uint8Array): [FoldData, FoldData] => [{ ...data, only: { keep, as: 1 } }, { ...data, only: { keep, as: 0 } }]

/**
 * What `refold` goes by. The shapes that hear the same joints stand side by side and move nearly the same points, so each such block names its points once.
 * Shapes that move none of the points wanted are left out, and the net says nothing about them.
 */
interface Blocks extends Net {
  /** where the shapes and the points of each block end, and where its words begin */
  shapes: Uint32Array
  points: Uint32Array
  begin: Uint32Array
  /** three times the vertex of each point; an even number of points in every block */
  place: Uint32Array
  /** For each shape all points of its block, two in three words: x and y of the first, z of both, x and y of the second. The one number is the low half of its word, and the other counts 65536 times. */
  words: Int32Array
}
/** Writes the points that a shape moves, and that nobody has marked with `mark` yet, into `list` from `to` on. */
function gather({ start, vertex }: FoldData, shape: number, keep: Uint8Array, as: number, seat: Int32Array, mark: number, list: Uint32Array, to: number): { moves: boolean; to: number } {
  let moves = false
  for (let i = start[shape], end = start[shape + 1]; i < end; i++) {
    const v = vertex[i]
    if (keep[v] !== as) continue
    moves = true
    if (seat[v] !== mark) (seat[v] = mark), (list[to++] = v)
  }
  return { moves, to }
}
/** Writes what a shape does to its points into the words from `at` on; `seat` says which point of the block a vertex is. */
function pack({ start, vertex, delta }: FoldData, shape: number, keep: Uint8Array, as: number, seat: Int32Array, words: Int32Array, at: number): void {
  for (let i = start[shape], k = i * 3, end = start[shape + 1]; i < end; i++, k += 3) {
    const v = vertex[i]
    if (keep[v] !== as) continue
    const p = seat[v], j = at + (p >> 1) * 3
    words[p & 1 ? j + 2 : j] = delta[k] + delta[k + 1] * 65536
    words[j + 1] += p & 1 ? delta[k + 2] * 65536 : delta[k + 2]
  }
}
const blocks = new WeakMap<FoldData, Blocks>()
function blocked(data: FoldData): Blocks {
  const known = blocks.get(data)
  if (known) return known
  const { vertex, first, heard, weight, unit, still, only } = data, { keep, as } = only ?? { keep: new Uint8Array(1 << 16).fill(1), as: 1 }, count = unit.length
  // the shapes from one entry to the next hear the same
  const alike = new Uint32Array(count + 1)
  let n = 0
  for (let c = 1; c <= count; c++) {
    let same = c < count && first[c + 1] - first[c] === first[c] - first[c - 1]
    for (let i = first[c], k = first[c - 1]; same && k < first[c]; i++, k++) same = heard[i] === heard[k]
    if (!same) alike[++n] = c
  }
  // first which shapes and points each block has, the points in the order of the skin: that tells how much room the words take
  const shapes = new Uint32Array(n), points = new Uint32Array(n), begin = new Uint32Array(n), own = new Uint32Array(count), seat = new Int32Array(1 << 16).fill(-1), list = new Uint32Array(vertex.length + n)
  let kept = 0, used = 0, size = 0, weights = 0
  for (let b = 0; b < n; b++) {
    const from = used, before = kept
    for (let c = alike[b]; c < alike[b + 1]; c++) {
      const { moves, to } = gather(data, c, keep, as, seat, b, list, used)
      if (moves) (own[kept++] = c), (weights += first[c + 1] - first[c])
      used = to
    }
    list.subarray(from, used).sort()
    // an odd one out stands beside itself, and is moved by nothing there
    if ((used - from) & 1) (list[used] = list[used - 1]), used++
    shapes[b] = kept
    points[b] = used
    begin[b] = size
    size += (kept - before) * ((used - from) >> 1) * 3
  }
  const words = new Int32Array(size)
  for (let b = 0, s = 0, from = 0, at = 0; b < n; from = points[b++]) {
    const end = points[b], long = ((end - from) >> 1) * 3
    for (let p = end - 1; p >= from; p--) seat[list[p]] = p - from
    for (; s < shapes[b]; s++, at += long) pack(data, own[s], keep, as, seat, words, at)
  }
  const net: Net = { first: new Uint32Array(kept + 1), heard: new Uint16Array(weights), weight: new Float32Array(weights), unit: new Float32Array(kept), still: new Float64Array(kept) }
  for (let i = 0; i < kept; i++) {
    const c = own[i], at = net.first[i]
    net.heard.set(heard.subarray(first[c], first[c + 1]), at)
    net.weight.set(weight.subarray(first[c], first[c + 1]), at)
    net.unit[i] = unit[c]
    net.still[i] = still[c]
    net.first[i + 1] = at + first[c + 1] - first[c]
  }
  const made = { ...net, shapes, points, begin, place: list.slice(0, used).map((v) => v * 3), words }
  blocks.set(data, made)
  return made
}

/** One step of a shape moves no vertex by more than 0.01 mm: `delta` ends at 127 on each axis. */
export const STEP = 8e-8

/** The folds of one person from picture to picture, in whole steps: they add up without a rest, so only what changed is added and the same pose always gives the same skin. */
export interface Folding { steps: Int32Array; sum: Int32Array }

export const folding = (count: number): Folding => ({ steps: new Int32Array(SHAPES), sum: new Int32Array(count * 3) })

/** So many steps in all may be added up in words: `delta` ends at 127, and half a word at 32767. In a picture a joint seldom goes a hundred. */
const ROOM = 257
let adds = new Int32Array(0)
const which = new Uint32Array(SHAPES), much = new Int32Array(SHAPES)

/** Takes the numbers out of the words from `j` on and adds them, so many `times`, to the points from `p` to `end`. */
function spread(words: Int32Array, j: number, times: number, place: Uint32Array, p: number, end: number, sum: Int32Array): void {
  for (; p < end; p += 2, j += 3) {
    const a = place[p], b = place[p + 1], u = words[j], v = words[j + 1], w = words[j + 2], ax = (u << 16) >> 16, az = (v << 16) >> 16, bx = (w << 16) >> 16
    sum[a] += Math.imul(times, ax)
    sum[a + 1] += Math.imul(times, (u - ax) >> 16)
    sum[a + 2] += Math.imul(times, az)
    sum[b] += Math.imul(times, bx)
    sum[b + 1] += Math.imul(times, (w - bx) >> 16)
    sum[b + 2] += Math.imul(times, (v - az) >> 16)
  }
}

/** Brings `sum`, 3 per vertex and in steps, to this pose. With a larger `grain` each shape goes by that many steps at once, so fewer of them change from picture to picture. */
export function refold(data: FoldData, world: World, scale: number, { steps, sum }: Folding, grain = 1): void {
  const net = blocked(data), { shapes, points, begin, place, words } = net
  shares(data, net, world, scale, now)
  for (let b = 0, c = 0, p = 0; b < shapes.length; p = points[b++]) {
    const end = points[b], long = ((end - p) >> 1) * 3
    let n = 0
    for (let at = begin[b]; c < shapes[b]; c++, at += long) {
      const step = Math.round(now[c] / (STEP * grain)) * grain, more = step - steps[c]
      if (!more) continue
      steps[c] = step
      which[n] = at
      much[n++] = more
    }
    if (adds.length < long) adds = new Int32Array(long)
    for (let i = 0; i < n; ) {
      const from = i
      for (let all = Math.abs(much[i]); i < n && all <= ROOM; all += Math.abs(much[i])) i++
      if (i < from + 2) {
        spread(words, which[from], much[from], place, p, end, sum)
        i = from + 1
        continue
      }
      let k = from
      adds.fill(0, 0, long)
      for (; k + 3 < i; k += 4) {
        const q = which[k], r = which[k + 1], s = which[k + 2], t = which[k + 3], x = much[k], y = much[k + 1], z = much[k + 2], w = much[k + 3]
        for (let j = 0; j < long; j++) adds[j] += Math.imul(x, words[q + j]) + Math.imul(y, words[r + j]) + Math.imul(z, words[s + j]) + Math.imul(w, words[t + j])
      }
      for (; k < i; k++) for (let j = 0, q = which[k], x = much[k]; j < long; j++) adds[j] += Math.imul(x, words[q + j])
      spread(adds, 0, 1, place, p, end, sum)
    }
  }
}
