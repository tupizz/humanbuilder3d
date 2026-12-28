/** Clothes that have learnt how they lie: fitted in some poses of their wearer, then a few shapes mixed by the pose. */
import type { FoldData } from '../body/folds.ts'
import { fold } from '../body/folds.ts'
import { forward, skin, skinMatrices, type Pose } from '../body/pose.ts'
import { relax, relaxed } from '../body/relax.ts'
import { BONES } from '../body/skeleton.ts'
import type { JoinedPerson } from '../person/join.ts'
import { vertexNormals } from '../person/part.ts'
import type { Measures } from '../person/targets.ts'
import type { Vec3 } from '../person/vec.ts'
import { smooth, type Garment } from './drape.ts'
import { wearing, type Outfit } from './outfit.ts'

/** The bones that bend cloth; how the hands hold and where the head turns leaves it alone. */
export const BENDING = [...BONES.keys()].filter((i) => i && !/^(neck|head|hand|thumb|index|middle|ring|pinky)/.test(BONES[i]))
/** The twist bones follow the limb they lie in, and the ball the foot, so they tell nothing new. */
const TELLING = BENDING.filter((i) => !/twist|ball/.test(BONES[i])), SHAPES = 16

/** Both garments one after the other, shirt first, before the bones move them. */
export interface Moves {
  mean: Float32Array
  shapes: Float32Array[]
  /** what the known poses were, and for each of them and at last for all how it weighs on each shape */
  poses: Float32Array[]
  weights: Float32Array[]
}

const read = (pose: Pose) => Float32Array.from(TELLING.flatMap((i) => { const [x, y, z, w] = pose.rotations[i], s = w < 0 ? -2 : 2; return [s * x, s * y, s * z] }))
function apart(a: Float32Array, b: Float32Array): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2
  return Math.sqrt(sum)
}

/** Takes the bones out of skinned cloth: what they will move to `posed`. */
function unbent(g: Garment, posed: Float32Array, matrices: Float64Array, out: Float32Array) {
  const m = new Float64Array(12)
  for (let v = 0; v < posed.length / 3; v++) {
    m.fill(0)
    for (let k = v * 4; k < v * 4 + 4; k++) { const w = g.skinWeight[k], b = g.skinIndex[k] * 12; if (w) for (let c = 0; c < 12; c++) m[c] += w * matrices[b + c] }
    const [a, b, c, , d, e, f, , g1, h, i] = m, x = posed[v * 3] - m[3], y = posed[v * 3 + 1] - m[7], z = posed[v * 3 + 2] - m[11]
    const p = e * i - f * h, q = f * g1 - d * i, r = d * h - e * g1, l = 1 / (a * p + b * q + c * r)
    out[v * 3] = l * (p * x + (c * h - b * i) * y + (b * f - c * e) * z)
    out[v * 3 + 1] = l * (q * x + (a * i - c * g1) * y + (c * d - a * f) * z)
    out[v * 3 + 2] = l * (r * x + (b * g1 - a * h) * y + (a * e - b * d) * z)
  }
}

/** Fits the clothes to a pose whose folds moved the skin at rest by `offset`; the answer is still without the bones. */
export function fitter(worn: Outfit, joined: JoinedPerson, measures: Measures): (pose: Pose, offset: Float32Array) => Float32Array {
  const fit = wearing(worn, joined), rest = measures.rest as Vec3[], count = joined.positions.length, first = worn.shirt.positions.length
  const bent = new Float32Array(count), skinned = new Float32Array(count), normals = new Float32Array(count), out = new Float32Array(first + worn.trousers.positions.length)
  return (pose, offset) => {
    const world = forward(rest, pose), matrices = skinMatrices(rest, world)
    for (let i = 0; i < count; i++) bent[i] = joined.positions[i] + offset[i]
    skin(bent, joined.skinIndex, joined.skinWeight, matrices, skinned)
    vertexNormals(skinned, joined.indices, normals)
    const q = fit(skinned, normals, offset, matrices, world)
    unbent(worn.shirt, q.shirt, matrices, out.subarray(0, first))
    unbent(worn.trousers, q.trousers, matrices, out.subarray(first))
    return out
  }
}

/** Learns from `poses`, a few at a time: between them whoever steps through it may do something else. */
export function* learning(worn: Outfit, joined: JoinedPerson, measures: Measures, folds: FoldData, scale: number, poses: Pose[]): Generator<void, Moves> {
  const fit = fitter(worn, joined, measures), rest = measures.rest as Vec3[], area = relaxed(joined.positions, joined.indices, rest, scale), offset = new Float32Array(joined.positions.length), seen: Float32Array[] = []
  for (const pose of poses) {
    const world = forward(rest, pose)
    fold(folds, world, scale, offset)
    relax(area, joined.positions, joined.skinIndex, joined.skinWeight, skinMatrices(rest, world), offset)
    seen.push(fit(pose, offset).slice())
    yield
  }
  const n = seen.length, size = seen[0].length, mean = new Float32Array(size)
  for (const s of seen) for (let i = 0; i < size; i++) mean[i] += s[i] / n
  for (const s of seen) for (let i = 0; i < size; i++) s[i] -= mean[i]
  const { values, vectors } = axes(seen.map((a) => seen.map((b) => { let sum = 0; for (let i = 0; i < size; i++) sum += a[i] * b[i]; return sum })))
  yield
  const main = [...values.keys()].sort((a, b) => values[b] - values[a]).slice(0, Math.min(SHAPES, n - 1))
  const shapes = main.map((e) => {
    const shape = new Float32Array(size), l = 1 / Math.sqrt(values[e])
    seen.forEach((s, t) => { const w = vectors[t][e] * l; for (let i = 0; i < size; i++) shape[i] += w * s[i] })
    return shape
  })
  // straight lines between the known poses, as a thin plate through them all
  const known = poses.map(read), rows = known.map((a, t) => [...known.map((b, u) => apart(a, b) - (t === u ? 1e-3 : 0)), 1, ...main.map((e) => vectors[t][e] * Math.sqrt(values[e]))])
  rows.push([...known.map(() => 1), 0, ...main.map(() => 0)])
  return { mean, shapes, poses: known, weights: solved(rows).map((r) => Float32Array.from(r)) }
}

/** How far a pose may lie from all the known ones, in radians over all joints, before the cloth no longer knows it, and where it has to be fitted. */
const KNOWN = 0.5, STRANGE = 0.7

/** The cloth in a pose, in much less time than a fit; answers how much of it has to come from a fit, 0 to 1. */
export function moving({ mean, shapes, poses, weights }: Moves): (pose: Pose, out: Float32Array) => number {
  const much = new Float64Array(shapes.length)
  return (pose, out) => {
    const at = read(pose)
    let nearest = Infinity
    much.set(weights[poses.length])
    poses.forEach((p, t) => { const far = apart(at, p); nearest = Math.min(nearest, far); for (let k = 0; k < much.length; k++) much[k] += far * weights[t][k] })
    const strange = smooth(KNOWN, STRANGE, nearest)
    if (strange === 1) return 1
    out.set(mean)
    shapes.forEach((s, k) => { const w = much[k]; for (let i = 0; i < out.length; i++) out[i] += w * s[i] })
    return strange
  }
}

/** The axes of a symmetric table and how long they are, turned pair by pair (Jacobi). */
function axes(a: number[][]): { values: number[]; vectors: number[][] } {
  const n = a.length, v = a.map((_, i) => a.map((__, j) => +(i === j))), least = 1e-12 * a.reduce((s, r, i) => s + r[i], 0)
  const turn = (r: number[], p: number, q: number, c: number, s: number) => { const x = r[p], y = r[q]; r[p] = c * x - s * y; r[q] = s * x + c * y }
  for (let round = 0, left = true; left && round < 20; round++) {
    left = false
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) <= least) continue
      left = true
      const h = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = (h < 0 ? -1 : 1) / (Math.abs(h) + Math.sqrt(h * h + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c
      for (let k = 0; k < n; k++) turn(a[k], p, q, c, s)
      for (let k = 0; k < n; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y }
      for (let k = 0; k < n; k++) turn(v[k], p, q, c, s)
    }
  }
  return { values: a.map((r, i) => r[i]), vectors: v }
}

/** Gauss and Jordan: the left square of `rows` against what stands to its right. */
function solved(rows: number[][]): number[][] {
  const n = rows.length
  for (let i = 0; i < n; i++) {
    let p = i
    for (let r = i + 1; r < n; r++) if (Math.abs(rows[r][i]) > Math.abs(rows[p][i])) p = r
    ;[rows[i], rows[p]] = [rows[p], rows[i]]
    for (let r = 0; r < n; r++) {
      const k = r === i ? 0 : rows[r][i] / rows[i][i]
      if (k) for (let c = i; c < rows[r].length; c++) rows[r][c] -= k * rows[i][c]
    }
  }
  return rows.map((r, i) => r.slice(n).map((x) => x / r[i]))
}
