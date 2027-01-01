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
/** The twist bones follow the limb they lie in, and the ball the foot, so they tell nothing new; the pelvis only tells where the whole person faces and leans, and that bends no cloth. */
const TELLING = BENDING.filter((i) => !/twist|ball|pelvis/.test(BONES[i])), SHAPES = 16

/** Both garments one after the other, shirt first, before the bones move them. */
export interface Moves {
  short?: boolean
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

/** The bones of these vertices mixed by their weights, twelve numbers a vertex. */
function mixed({ skinIndex, skinWeight }: Garment, vertices: Uint32Array, matrices: Float64Array, out: Float64Array): Float64Array {
  for (let i = 0; i < vertices.length; i++) {
    const k = vertices[i] * 4, at = k * 3, w = skinWeight[k], w1 = skinWeight[k + 1], w2 = skinWeight[k + 2], w3 = skinWeight[k + 3], b = skinIndex[k] * 12, b1 = skinIndex[k + 1] * 12, b2 = skinIndex[k + 2] * 12, b3 = skinIndex[k + 3] * 12
    for (let c = 0; c < 12; c++) out[at + c] = w * matrices[b + c] + w1 * matrices[b1 + c] + w2 * matrices[b2 + c] + w3 * matrices[b3 + c]
  }
  return out
}

/** What the bones at `from` in `m` turn into [x, y, z], without its shift. */
function back(m: Float64Array, from: number, x: number, y: number, z: number, out: Float32Array, at: number) {
  const a = m[from], b = m[from + 1], c = m[from + 2], d = m[from + 4], e = m[from + 5], f = m[from + 6], g = m[from + 8], h = m[from + 9], i = m[from + 10]
  const p = e * i - f * h, q = f * g - d * i, r = d * h - e * g, l = 1 / (a * p + b * q + c * r)
  out[at] = l * (p * x + (c * h - b * i) * y + (b * f - c * e) * z)
  out[at + 1] = l * (q * x + (a * i - c * g) * y + (c * d - a * f) * z)
  out[at + 2] = l * (r * x + (b * g - a * h) * y + (a * e - b * d) * z)
}

/** Of a garment the vertices that need a normal, the triangles that those go by, and every vertex of these. */
export interface Part { drawn: Uint32Array; faces: Uint32Array; read: Uint32Array }
const every = (count: number) => Uint32Array.from({ length: count }, (_, v) => v)
/** What a list of triangles draws of a garment. */
export function partOf(g: Garment, indices: ArrayLike<number>): Part {
  const count = g.positions.length / 3, drawn = new Uint8Array(count), read = new Uint8Array(count), faces: number[] = []
  for (let i = 0; i < indices.length; i++) drawn[indices[i]] = read[indices[i]] = 1
  for (let i = 0; i < g.indices.length; i += 3) {
    const a = g.indices[i], b = g.indices[i + 1], c = g.indices[i + 2]
    if (drawn[a] || drawn[b] || drawn[c]) faces.push(a, b, c), (read[a] = read[b] = read[c] = 1)
  }
  return { drawn: every(count).filter((v) => drawn[v]), faces: Uint32Array.from(faces), read: every(count).filter((v) => read[v]) }
}

/** Takes the bones out of skinned cloth: what they will move to `posed`. */
function unbent(g: Garment, posed: Float32Array, matrices: Float64Array, out: Float32Array) {
  const m = mixed(g, every(posed.length / 3), matrices, new Float64Array(posed.length * 4))
  for (let v = 0, at = 0; v < posed.length; v += 3, at += 12) back(m, at, posed[v] - m[at + 3], posed[v + 1] - m[at + 7], posed[v + 2] - m[at + 11], out, v)
}

/** The normals that the bones will turn into those of the cloth as it lies: mixed bones squeeze it in a deep bend, so its own normals without them would be wrong. With a `part` only its vertices get one, the same as without. */
export function facing(g: Garment): (cloth: Float32Array, matrices: Float64Array, out: Float32Array, part?: Part) => Float32Array {
  const posed = new Float32Array(g.positions.length), normals = new Float32Array(posed.length), m = new Float64Array(posed.length * 4), all = every(posed.length / 3), whole: Part = { drawn: all, faces: Uint32Array.from(g.indices), read: all }
  return (cloth, matrices, out, { drawn, faces, read } = whole) => {
    mixed(g, read, matrices, m)
    for (let i = 0; i < read.length; i++) {
      const v = read[i] * 3, at = v * 4, x = cloth[v], y = cloth[v + 1], z = cloth[v + 2]
      posed[v] = m[at] * x + m[at + 1] * y + m[at + 2] * z + m[at + 3]
      posed[v + 1] = m[at + 4] * x + m[at + 5] * y + m[at + 6] * z + m[at + 7]
      posed[v + 2] = m[at + 8] * x + m[at + 9] * y + m[at + 10] * z + m[at + 11]
      normals[v] = normals[v + 1] = normals[v + 2] = 0
    }
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i] * 3, b = faces[i + 1] * 3, c = faces[i + 2] * 3, X = posed[a], Y = posed[a + 1], Z = posed[a + 2]
      const ux = posed[b] - X, uy = posed[b + 1] - Y, uz = posed[b + 2] - Z, vx = posed[c] - X, vy = posed[c + 1] - Y, vz = posed[c + 2] - Z
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
      normals[a] += x; normals[a + 1] += y; normals[a + 2] += z
      normals[b] += x; normals[b + 1] += y; normals[b + 2] += z
      normals[c] += x; normals[c + 1] += y; normals[c + 2] += z
    }
    for (let i = 0; i < drawn.length; i++) {
      const v = drawn[i] * 3, at = v * 4, x = normals[v], y = normals[v + 1], z = normals[v + 2], l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1)
      back(m, at, l * x, l * y, l * z, out, v)
    }
    return posed
  }
}

/** Fits the clothes to a pose whose folds moved the skin at rest by `offset`; the answer is still without the bones. */
export function fitter(worn: Outfit, joined: JoinedPerson, measures: Measures, fit = wearing(worn, joined)): (pose: Pose, offset: Float32Array) => Float32Array {
  const rest = measures.rest as Vec3[], count = joined.positions.length, first = worn.shirt.positions.length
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

/** The clothes fitted to a pose with its folds; every answer is a new one, without the bones. */
export function lying(worn: Outfit, joined: JoinedPerson, measures: Measures, folds: FoldData, scale: number): (pose: Pose) => Float32Array {
  const fit = fitter(worn, joined, measures), rest = measures.rest as Vec3[], area = relaxed(joined.positions, joined.indices, rest, scale), offset = new Float32Array(joined.positions.length)
  return (pose) => {
    const world = forward(rest, pose)
    fold(folds, world, scale, offset)
    relax(area, joined.positions, joined.skinIndex, joined.skinWeight, skinMatrices(rest, world), offset)
    return fit(pose, offset).slice()
  }
}

/** Learns from `poses`, a few at a time: between them whoever steps through it may do something else. `lay` is `lying` of the same clothes, when somebody has it. */
export function* learning(worn: Outfit, joined: JoinedPerson, measures: Measures, folds: FoldData, scale: number, poses: Pose[], lay = lying(worn, joined, measures, folds, scale)): Generator<void, Moves> {
  const seen: Float32Array[] = []
  for (const pose of poses) {
    seen.push(lay(pose))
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
  // Rounding makes neighbouring poses more alike. A larger diagonal
  // keeps nearly coincident samples from acquiring large opposite weights.
  const short = worn.ankle[0] < 0, ridge = short ? 1e-2 : 1e-3
  const known = poses.map(read), rows = known.map((a, t) => [
    ...known.map((b, u) => distance(apart(a, b), short) - (t === u ? ridge : 0)),
    1, ...main.map((e) => vectors[t][e] * Math.sqrt(values[e])),
  ])
  rows.push([...known.map(() => 1), 0, ...main.map(() => 0)])
  return { short, mean, shapes, poses: known, weights: solved(rows).map((r) => Float32Array.from(r)) }
}

/** How far a pose may lie from all the known ones, in radians over all joints, before the cloth no longer knows it, and where it has to be fitted. */
const KNOWN = 0.5, STRANGE = 0.7
// The wider legs pull the shirt further on a stair. Give the transition
// to the exact fit another 0.05 radians, starting at the same distance.
const STRANGE_SHORTS = 0.75
/** The hems of shorts part and meet within one stride. Round the same
 * distance curve when solving for the weights and when applying them.
 * The actual angular distance still decides when a pose needs a new fit. */
const STRIDE = 0.75
const distance = (radians: number, short = false) => short ? Math.hypot(radians, STRIDE) : radians

/** Where the shapes reach furthest, a few points for each: whoever asks how far the cloth would move looks only there. No point was found to move further than `OVER` times what they say. */
const ASKED = 12, OVER = 1.1
function furthest(shapes: Float32Array[]): Uint32Array {
  const points = new Set<number>(), count = (shapes[0]?.length ?? 0) / 3, far = new Float64Array(count)
  for (const s of shapes) {
    for (let v = 0; v < count; v++) far[v] = s[v * 3] ** 2 + s[v * 3 + 1] ** 2 + s[v * 3 + 2] ** 2
    // one from each stretch of the cloth, so that they do not all lie side by side
    const stretch = Math.ceil(count / ASKED)
    for (let a = 0; a < count; a += stretch) { let best = a; for (let v = a; v < Math.min(count, a + stretch); v++) if (far[v] > far[best]) best = v; points.add(best) }
  }
  return Uint32Array.from(points)
}

export interface Moving {
  /** The cloth in a pose, in much less time than a fit; answers how much of it has to come from a fit, 0 to 1. */
  (pose: Pose, out: Float32Array): number
  /** Meters that the cloth would move from where the last pose put it, in a tenth of the time; endless where only a fit knows. */
  apart(pose: Pose): number
}
export function moving({ short, mean, shapes, poses, weights }: Moves): Moving {
  const much = new Float64Array(shapes.length), next = new Float64Array(shapes.length), none = new Float32Array(mean.length)
  /** how much of each shape a pose takes, and how strange it is */
  const mixedOf = (pose: Pose, much: Float64Array) => {
    const at = read(pose)
    let nearest = Infinity
    much.set(weights[poses.length])
    poses.forEach((p, t) => {
      const far = apart(at, p)
      nearest = Math.min(nearest, far)
      const d = distance(far, short)
      for (let k = 0; k < much.length; k++) much[k] += d * weights[t][k]
    })
    return smooth(KNOWN, short ? STRANGE_SHORTS : STRANGE, nearest)
  }
  let asked: Uint32Array | undefined, known = false
  const ask = (pose: Pose) => {
    const far = mixedOf(pose, next)
    // between poses that it never learnt the shapes hardly change, whatever the cloth does
    if (!known || far) return Infinity
    asked ??= furthest(shapes)
    let most = 0
    for (const v of asked) {
      let x = 0, y = 0, z = 0
      for (let k = 0; k < shapes.length; k++) { const by = next[k] - much[k], s = shapes[k]; x += by * s[v * 3]; y += by * s[v * 3 + 1]; z += by * s[v * 3 + 2] }
      most = Math.max(most, x * x + y * y + z * z)
    }
    return Math.sqrt(most) * OVER
  }
  return Object.assign((pose: Pose, out: Float32Array) => {
    const strange = mixedOf(pose, much)
    known = !strange
    if (strange === 1) return 1
    // four shapes at a time: the cloth is written a quarter as often
    out.set(mean)
    for (let k = 0; k < shapes.length; k += 4) {
      const a = shapes[k], b = shapes[k + 1] ?? none, c = shapes[k + 2] ?? none, d = shapes[k + 3] ?? none, p = much[k], q = much[k + 1] ?? 0, r = much[k + 2] ?? 0, s = much[k + 3] ?? 0
      for (let i = 0; i < out.length; i++) out[i] += p * a[i] + q * b[i] + r * c[i] + s * d[i]
    }
    return strange
  }, { apart: ask })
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
