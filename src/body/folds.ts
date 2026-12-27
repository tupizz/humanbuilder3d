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
  out: Uint16Array
  heard: Uint16Array
  weight: Float32Array
  start: Uint32Array
  vertex: Uint16Array
  delta: Int8Array
  unit: Float32Array
  /** what the net says at rest, and what it hears there */
  still: { heard: Float32Array; acts: Float32Array }
}

const SHAPES = 3000

export async function readFolds(bytes: Uint8Array): Promise<FoldData> {
  const file = await unpack(bytes), names = file.index.joints!
  const add = (steps: ArrayLike<number>) => {
    const all = new Uint16Array(steps.length)
    for (let i = 0; i < all.length; i++) all[i] = (i ? all[i - 1] : 0) + steps[i]
    return all
  }
  const counts = file.array('counts'), start = new Uint32Array(SHAPES + 1)
  counts.forEach((n, c) => (start[c + 1] = start[c] + n))
  const vertex = Uint16Array.from(file.array('vertex')), unitOf = file.index.arrays.weight.units![0]
  for (let c = 0; c < SHAPES; c++) for (let i = start[c] + 1; i < start[c + 1]; i++) vertex[i] += vertex[i - 1]
  const planes = file.array('delta'), n = vertex.length, delta = new Int8Array(n * 3)
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) delta[i * 3 + k] = planes[k * n + i]
  const data: FoldData = {
    parent: file.array('parent') as Uint8Array,
    bone: file.array('bone') as Uint8Array,
    fixed: file.array('fixed') as Float32Array,
    rest: file.array('rest') as Float32Array,
    special: new Map(names.flatMap((name, j): [number, 'hinge' | 'untwist'][] => (/_talocrural$/.test(name) ? [[j, 'hinge']] : name === 'c_neck_twist0_proc' ? [[j, 'untwist']] : []))),
    out: add(file.array('out')),
    heard: file.array('heard') as Uint16Array,
    weight: Float32Array.from(file.array('weight'), (w) => w * unitOf),
    start, vertex, delta,
    unit: file.array('unit') as Float32Array,
    still: { heard: new Float32Array(0), acts: new Float32Array(SHAPES) },
  }
  data.still.heard = hear(data, BONES.map((): Quat => [0, 0, 0, 1]))
  for (let i = 0; i < data.weight.length; i++) data.still.acts[data.out[i]] += data.weight[i] * data.still.heard[data.heard[i]]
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

/** Metres that each vertex moves before the bones turn it, 3 per vertex: exactly zero at rest. */
export function fold(data: FoldData, world: World, scale: number, out: Float32Array): Float32Array {
  const heard = hear(data, world.rotation), acts = data.still.acts.slice()
  for (let i = 0; i < heard.length; i++) heard[i] -= data.still.heard[i]
  for (let i = 0; i < data.weight.length; i++) acts[data.out[i]] += data.weight[i] * heard[data.heard[i]]
  out.fill(0)
  const { start, vertex, delta, unit } = data
  for (let c = 0; c < SHAPES; c++) {
    const share = (Math.max(0, acts[c]) - Math.max(0, data.still.acts[c])) * unit[c] * scale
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
