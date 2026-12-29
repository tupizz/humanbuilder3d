/**
 * The folds of a pose: a small net hears how the joints turn and says how strongly each of 3000 learned shapes acts.
 * Based on MHR, Copyright (c) Meta Platforms, Inc. and affiliates, Apache 2.0 (docs/licences/mhr.txt).
 */
import type { World } from './pose.ts'
import type { Quat } from './quat.ts'
import { BONES } from './skeleton.ts'
import { unpack } from './packed.ts'

type M3 = Float64Array

export interface FoldData {
  /** for each joint of the model: its parent, the bone of ours that carries it, its fixed turn and its turn at rest */
  parent: Uint8Array
  bone: Uint8Array
  fixed: Float32Array
  rest: Float32Array
  /** joints that take the place of two or that share a turn: see `turns` */
  special: Map<number, 'hinge' | 'untwist'>
  /** the weights of each shape, one shape after the other, and which number of the joints each one hears */
  first: Uint32Array
  heard: Uint16Array
  weight: Float32Array
  start: Uint32Array
  vertex: Uint16Array
  /** 1 for each vertex that any shape moves */
  moved: Uint8Array
  delta: Int8Array
  unit: Float32Array
  /** what the net says at rest, and what it hears there */
  still: { heard: Float32Array; acts: Float64Array }
}

const SHAPES = 3000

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
    still: { heard: new Float32Array(0), acts: new Float64Array(SHAPES) },
  }
  data.still.heard = hear(data, BONES.map((): Quat => [0, 0, 0, 1]))
  say(data, data.still.heard, data.still.acts)
  return data
}

const product = (a: ArrayLike<number>, ai: number, b: ArrayLike<number>, bi: number, out: M3) => {
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[r * 3 + c] = a[ai + r * 3] * b[bi + c] + a[ai + r * 3 + 1] * b[bi + 3 + c] + a[ai + r * 3 + 2] * b[bi + 6 + c]
  return out
}
/** the first turned back, then the second */
const between = (a: ArrayLike<number>, b: ArrayLike<number>, out: M3) => {
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[r * 3 + c] = a[r] * b[c] + a[3 + r] * b[3 + c] + a[6 + r] * b[6 + c]
  return out
}

/** The first two columns of every joint's own turn, less those of no turn: 6 numbers per joint, from the third joint on. */
function hear(data: FoldData, turns: Quat[]): Float32Array {
  const joints = data.parent.length, out = new Float32Array(750), placed: M3[] = [], bone = new Float64Array(9), base = new Float64Array(9), local = new Float64Array(9)
  for (let j = 0; j < joints; j++) {
    const [x, y, z, w] = turns[data.bone[j]]
    bone.set([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)])
    placed.push(product(bone, 0, data.rest, j * 9, new Float64Array(9)))
  }
  for (let j = 2; j < joints; j++) {
    const special = data.special.get(j), p = data.parent[j]
    if (special === 'hinge') {
      // the ankle first bends about one axis alone; the joint under it takes the rest
      const next = j + 1
      product(placed[p], 0, data.fixed, j * 9, base)
      const whole = product(between(base, placed[next], new Float64Array(9)), 0, transposed(data.fixed, next * 9), 0, new Float64Array(9))
      const a = Math.atan2(whole[3], whole[0]), turn = [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1]
      placed[j] = product(base, 0, turn, 0, new Float64Array(9))
    }
    product(placed[p], 0, data.fixed, j * 9, base)
    between(base, placed[j], local)
    // this one gives back the whole turn of the neck about itself, its neighbour half of it
    if (special === 'untwist') local.set(product(local, 0, local, 0, new Float64Array(9)))
    const o = (j - 2) * 6
    out[o] = local[0] - 1
    out[o + 1] = local[3]
    out[o + 2] = local[6]
    out[o + 3] = local[1]
    out[o + 4] = local[4] - 1
    out[o + 5] = local[7]
  }
  return out
}

const transposed = (m: ArrayLike<number>, at: number) => [m[at], m[at + 3], m[at + 6], m[at + 1], m[at + 4], m[at + 7], m[at + 2], m[at + 5], m[at + 8]]

/** What the net makes of what it hears, one number per shape. */
function say({ first, heard: from, weight }: FoldData, heard: Float32Array, out: Float64Array): void {
  for (let c = 0, i = 0; c < SHAPES; c++) {
    const end = first[c + 1]
    // four sums side by side: the machine does not wait for one to add to the next
    let p = 0, q = 0, r = 0, s = 0
    for (; i + 3 < end; i += 4) {
      p += weight[i] * heard[from[i]]
      q += weight[i + 1] * heard[from[i + 1]]
      r += weight[i + 2] * heard[from[i + 2]]
      s += weight[i + 3] * heard[from[i + 3]]
    }
    for (; i < end; i++) p += weight[i] * heard[from[i]]
    out[c] = p + q + r + s
  }
}

/** How strongly each shape acts in a pose, less how it acts at rest, in metres per unit of `delta`. */
function shares(data: FoldData, world: World, scale: number, out: Float64Array): Float64Array {
  const { still: { acts }, unit } = data
  say(data, hear(data, world.rotation), out)
  for (let c = 0; c < SHAPES; c++) out[c] = (Math.max(0, out[c]) - Math.max(0, acts[c])) * unit[c] * scale
  return out
}

const now = new Float64Array(SHAPES)

/** Metres that each vertex moves before the bones turn it, 3 per vertex: exactly zero at rest. */
export function fold(data: FoldData, world: World, scale: number, out: Float32Array): Float32Array {
  const { start, vertex, delta } = data
  shares(data, world, scale, now)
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
export function parted(data: FoldData, keep: Uint8Array): [FoldData, FoldData] {
  const { start, vertex, delta } = data
  let kept = 0
  for (let i = 0; i < vertex.length; i++) kept += keep[vertex[i]]
  const parts = [vertex.length - kept, kept].map((n) => ({ start: new Uint32Array(start.length), vertex: new Uint16Array(n), delta: new Int8Array(n * 3) })), next = [0, 0]
  for (let c = 0; c + 1 < start.length; c++) {
    for (let i = start[c]; i < start[c + 1]; i++) {
      const k = keep[vertex[i]], to = parts[k], n = next[k]++
      to.vertex[n] = vertex[i]
      for (let d = 0; d < 3; d++) to.delta[n * 3 + d] = delta[i * 3 + d]
    }
    parts[0].start[c + 1] = next[0]
    parts[1].start[c + 1] = next[1]
  }
  return [{ ...data, ...parts[1] }, { ...data, ...parts[0] }]
}

/** One step of a shape moves no vertex by more than 0.01 mm: `delta` ends at 127 on each axis. */
export const STEP = 8e-8

/** The folds of one person from picture to picture, in whole steps: they add up without a rest, so only what changed is added and the same pose always gives the same skin. */
export interface Folding { steps: Int32Array; sum: Int32Array }

export const folding = (count: number): Folding => ({ steps: new Int32Array(SHAPES), sum: new Int32Array(count * 3) })

/** Brings `sum`, 3 per vertex and in steps, to this pose. With a larger `grain` each shape goes by that many steps at once, so fewer of them change from picture to picture. */
export function refold(data: FoldData, world: World, scale: number, { steps, sum }: Folding, grain = 1): void {
  const { start, vertex, delta } = data
  shares(data, world, scale, now)
  for (let c = 0; c < SHAPES; c++) {
    const step = Math.round(now[c] / (STEP * grain)) * grain, more = step - steps[c]
    if (!more) continue
    steps[c] = step
    for (let i = start[c], k = i * 3, end = start[c + 1]; i < end; i++, k += 3) {
      const v = vertex[i] * 3
      sum[v] += more * delta[k]
      sum[v + 1] += more * delta[k + 1]
      sum[v + 2] += more * delta[k + 2]
    }
  }
}
