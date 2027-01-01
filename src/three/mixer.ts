/** The one writer of the live offset: the folds of the pose, then every shape with its weight. */
import * as THREE from 'three/webgpu'
import { folding, parted, refold, STEP, type FoldData } from '../body/folds.ts'
import { addShapes, partOf, type Shape } from '../body/live.ts'
import { forward, skinMatrices, type Pose, type World } from '../body/pose.ts'
import { blend, kneel, kneesOf, relax, relaxed, type Relax } from '../body/relax.ts'
import { BONES } from '../body/skeleton.ts'
import type { JoinedPerson } from '../person/join.ts'
import type { Vec3 } from '../person/vec.ts'

export interface Mixer {
  /** position, then normal, 6 per vertex */
  live: THREE.InterleavedBuffer
  /** `grain`: see `refold` */
  mix(pose: Pose, weights?: Record<string, number>, grain?: number): void
  /** From here on only these vertices are worked out, which must be all that anybody draws or reads; `whole` still gives the others. */
  only(...vertices: ArrayLike<number>[]): void
  /** how far the last pose moved every vertex, 3 numbers each, drawn or not */
  whole(): Float32Array
  /** after the skin and the resting joints were changed in place */
  reshape(scale: number): void
}

/** Where the skin of one person is before the bones turn it; everybody goes through these one after the other. */
let bent = new Float32Array(0)
/** Where the bones pull the skin out of shape alone: where they take it, the sums of its normals there, and the 3x4 matrix that takes each vertex there. */
let there = new Float32Array(0), sums = new Float32Array(0), turns = new Float64Array(0)

/** Adds the normal of each triangle, as long as twice its area, to its three corners: those of the vertex at `v` in `places` begin at `v * by + first`. */
function add(corners: Uint32Array, from: number, to: number, places: Float32Array, out: Float32Array, by: 1 | 2, first: number): void {
  for (let i = from; i < to; i += 3) {
    const a = corners[i], b = corners[i + 1], c = corners[i + 2], x = places[a], y = places[a + 1], z = places[a + 2]
    const ux = places[b] - x, uy = places[b + 1] - y, uz = places[b + 2] - z, vx = places[c] - x, vy = places[c + 1] - y, vz = places[c + 2] - z
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, p = a * by + first, q = b * by + first, r = c * by + first
    out[p] += nx
    out[p + 1] += ny
    out[p + 2] += nz
    out[q] += nx
    out[q + 1] += ny
    out[q + 2] += nz
    out[r] += nx
    out[r + 1] += ny
    out[r + 2] += nz
  }
}

/** The normals of `bent`, less the normals at rest, into the second half of `out`; zero where the skin never moves. */
function turned({ corners, inside, turning }: Faces, written: Uint32Array, normals: Float32Array, out: Float32Array): void {
  for (let i = 0; i < written.length; i++) {
    const o = written[i] * 2 + 3
    out[o] = out[o + 1] = out[o + 2] = 0
  }
  add(corners, 0, inside, bent, out, 2, 3)
  for (let i = 0; i < turning.length; i++) {
    const v = turning[i], o = v * 2 + 3, x = out[o], y = out[o + 1], z = out[o + 2], size = Math.sqrt(x * x + y * y + z * z) || 1
    out[o] = x / size - normals[v]
    out[o + 1] = y / size - normals[v + 1]
    out[o + 2] = z / size - normals[v + 2]
  }
}

/**
 * The same around the neck, the shoulders, the elbows and the knees, from the skin after the bones. The screen turns every normal with the bones, which is
 * wrong where they stretch or press the skin as much as there, so each is first turned the other way.
 */
function facing({ corners, border, pulled, read }: Faces, normals: Float32Array, out: Float32Array): void {
  for (let i = 0; i < read.length; i++) {
    const v = read[i], t = v * 4, x = bent[v], y = bent[v + 1], z = bent[v + 2]
    there[v] = turns[t] * x + turns[t + 1] * y + turns[t + 2] * z + turns[t + 3]
    there[v + 1] = turns[t + 4] * x + turns[t + 5] * y + turns[t + 6] * z + turns[t + 7]
    there[v + 2] = turns[t + 8] * x + turns[t + 9] * y + turns[t + 10] * z + turns[t + 11]
    sums[v] = sums[v + 1] = sums[v + 2] = 0
  }
  add(corners, border, corners.length, there, sums, 1, 0)
  for (let i = 0; i < pulled.length; i++) {
    const v = pulled[i], o = v * 2 + 3, t = v * 4, x = sums[v], y = sums[v + 1], z = sums[v + 2]
    const a = turns[t], b = turns[t + 1], c = turns[t + 2], d = turns[t + 4], e = turns[t + 5], f = turns[t + 6], g = turns[t + 8], h = turns[t + 9], j = turns[t + 10]
    const p = e * j - f * h, q = f * g - d * j, r = d * h - e * g
    const nx = p * x + (c * h - b * j) * y + (b * f - c * e) * z, ny = q * x + (a * j - c * g) * y + (c * d - a * f) * z, nz = r * x + (b * g - a * h) * y + (a * e - b * d) * z
    // the bones bring it out one long, unless they press the skin flat
    const long = Math.sqrt(x * x + y * y + z * z) * (a * p + b * q + c * r), size = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1, by = Math.abs(long) * LONGEST > size ? 1 / long : (long < 0 ? -LONGEST : LONGEST) / size
    out[o] = nx * by - normals[v]
    out[o + 1] = ny * by - normals[v + 1]
    out[o + 2] = nz * by - normals[v + 2]
  }
}
/** how long a normal may get before the bones shorten it */
const LONGEST = 4

/** Every vertex in here is given by its place in lists of three numbers per vertex. */
interface Faces {
  /** the triangles that can turn: away from the pulled skin, then from `border` on those that touch `pulled`, then from `inside` on those wholly in it */
  corners: Uint32Array
  border: number
  inside: number
  /** the vertices whose normal comes from the skin before the bones; the rest of the skin never moves there */
  turning: Uint32Array
  /** those around the neck, shoulders, elbows and knees, which the bones pull out of shape, and every vertex of their triangles */
  pulled: Uint32Array
  read: Uint32Array
}

/** The joints in sight where skin that two bones share is pulled out of shape: neck, elbow and knee; the shoulder comes with `Relax`. What the others are off by is in docs/body-base.md. */
const PAIRS = [[/^neck_01/, /^(clavicle|spine)/], [/^(neck_02|head)/, /^(neck_01|clavicle|spine)/], [/^head/, /^neck_02/], [/^upperarm/, /^lowerarm/], [/^thigh/, /^calf/]]
/** for each bone, a bit for every half of a pair that it belongs to */
const HALVES = BONES.map((name) => PAIRS.flat().reduce((bits, half, i) => bits | (half.test(name) ? 1 << i : 0), 0))

/** The vertices that are marked, each times `by`. */
function listed(marks: Uint8Array, by = 1): Uint32Array {
  const list = new Uint32Array(marks.length)
  let n = 0
  for (let v = 0; v < marks.length; v++) if (marks[v]) list[n++] = v * by
  return list.slice(0, n)
}

/** For the vertices in `wanted` alone. */
function sorted({ positions, indices: all, skinIndex, skinWeight }: JoinedPerson, folds: FoldData, { vertex, knees }: Relax, wanted: Uint8Array): Faces {
  let indices = new Uint32Array(all.length), used = 0
  for (let i = 0; i < all.length; i += 3) if (wanted[all[i]] || wanted[all[i + 1]] || wanted[all[i + 2]]) for (let c = 0; c < 3; c++) indices[used++] = all[i + c]
  indices = indices.subarray(0, used)
  const count = positions.length / 3, [pulled, moves, turns, read] = [0, 0, 0, 0].map(() => new Uint8Array(count)), kind = new Uint8Array(indices.length / 3), sizes = [0, 0, 0, 0]
  moves.set(folds.moved.subarray(0, count))
  for (const list of [vertex, ...knees.map((k) => k.vertex)]) for (const v of list) pulled[v] = moves[v] = 1
  for (let v = 0; v < count; v++) {
    let bits = 0
    for (let k = v * 4; k < v * 4 + 4; k++) if (skinWeight[k] > 0) bits |= HALVES[skinIndex[k]]
    // both halves of a pair stand side by side
    if (bits & (bits >> 1) & 0x55555555) pulled[v] = 1
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2]
    if (moves[a] || moves[b] || moves[c]) turns[a] = turns[b] = turns[c] = 1
    if (pulled[a] || pulled[b] || pulled[c]) read[a] = read[b] = read[c] = 1
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2], n = pulled[a] + pulled[b] + pulled[c]
    // away from the pulled skin, touching it, wholly in it, or never turned
    sizes[(kind[i / 3] = n === 3 ? 2 : n ? 1 : turns[a] || turns[b] || turns[c] ? 0 : 3)] += 3
  }
  const border = sizes[0], inside = border + sizes[1], corners = new Uint32Array(inside + sizes[2]), to = [0, border, inside]
  for (let i = 0; i < indices.length; i += 3) {
    const k = kind[i / 3]
    if (k < 3) for (let c = 0; c < 3; c++) corners[to[k]++] = indices[i + c] * 3
  }
  const both = (keep: (v: number) => boolean) => { const out = new Uint8Array(count); for (let v = 0; v < count; v++) out[v] = +(wanted[v] && keep(v)); return listed(out, 3) }
  return { corners, border, inside, turning: both((v) => !!turns[v] && !pulled[v]), pulled: both((v) => !!pulled[v]), read: listed(read, 3) }
}

interface Division { needed: Uint8Array; keep: Uint8Array; seen: FoldData; unseen: FoldData }

/** Each mixer owns its division. The shared folds outlive every outfit and must not retain its packed data. */
const divided = new WeakMap<FoldData, WeakRef<Division>[]>()
function fits({ needed: previous, keep }: Division, needed: Uint8Array): boolean {
  if (keep.length !== needed.length) return false
  let own = 0, kept = 0, same = true
  for (let i = 0; i < keep.length; i++) {
    if (needed[i] > keep[i]) return false
    if (needed[i] !== previous[i]) same = false
    own += needed[i]
    kept += keep[i]
  }
  // The extra ring alone can exceed SPARE. An identical request would add that same ring again.
  return same || kept < own * SPARE
}
function divide(folds: FoldData, needed: Uint8Array, indices: Uint32Array): Division {
  const known = divided.get(folds) ?? []
  for (const ref of known) {
    const fitting = ref.deref()
    if (fitting && fits(fitting, needed)) return fitting
  }
  // one more ring of the skin, and the next person, whose hem lies a little elsewhere, needs no parts of their own
  const keep = needed.slice()
  for (let i = 0; i < indices.length; i += 3) if (needed[indices[i]] || needed[indices[i + 1]] || needed[indices[i + 2]]) keep[indices[i]] = keep[indices[i + 1]] = keep[indices[i + 2]] = 1
  const [seen, unseen] = parted(folds, keep), made = { needed, keep, seen, unseen }
  divided.set(folds, [...known.filter(ref => ref.deref()), new WeakRef(made)])
  return made
}
/** how much more skin than their own somebody may work out before the folds are divided anew */
const SPARE = 1.06

export function mixer(joined: JoinedPerson, rest: Vec3[], folds: FoldData, scale: number, shapes: Record<string, Shape>): Mixer {
  const { positions, normals, indices, skinIndex, skinWeight } = joined, count = positions.length / 3
  const live = new THREE.InterleavedBuffer(new Float32Array(count * 6), 6), out = live.array as Float32Array
  live.setUsage(THREE.DynamicDrawUsage)
  if (bent.length < count * 3) {
    ;[bent, there, sums] = [0, 0, 0].map(() => new Float32Array(count * 3))
    turns = new Float64Array(count * 12)
  }
  const area = relaxed(positions, indices, rest, scale), names = Object.keys(shapes)
  let folded = folding(count), others = folding(count), faces: Faces, division: Division, blended: Uint32Array, own: Record<string, Shape>, world: World | undefined
  /** Places in lists of three numbers per vertex: the skin that `relax` goes by, the rest that folds or breathes, what only lies beside it, and all that a normal, or a part of one, is ever written to. */
  let led: Uint32Array, loose: Uint32Array, firm: Uint32Array, written: Uint32Array
  /** `area` with the knees that are drawn, and the knees that clothes hide */
  let bared = area, hidden = area
  // the skin that shapes move, as the pose alone leaves it: a breath without a move starts from here
  let breathing: Uint32Array, still: Float32Array
  const stood = new Float64Array(rest.length * 4).fill(NaN), weighed = new Float64Array(names.length)

  /** Whether a number differs from the last time; keeps the new ones. */
  const moves = ({ rotations }: Pose) => {
    let any = false
    for (let i = 0, k = 0; i < rotations.length; i++) for (let c = 0; c < 4; c++, k++) if (stood[k] !== rotations[i][c]) (stood[k] = rotations[i][c]), (any = true)
    return any
  }
  /** the steps that the folds are of */
  let by = 1
  const breathes = (weights: Record<string, number>) => {
    let any = false
    names.forEach((name, i) => {
      const w = weights[name] ?? 0
      if (weighed[i] !== w) (weighed[i] = w), (any = true)
    })
    return any
  }

  /** what was asked for since the last pose; it is sorted out with the next one */
  let asked: ArrayLike<number>[] | undefined = [indices]
  const sortOut = (vertices: ArrayLike<number>[]) => {
    const wanted = new Uint8Array(count)
    for (const list of vertices) for (let i = 0; i < list.length; i++) wanted[list[i]] = 1
    faces = sorted(joined, folds, area, wanted)
    const read = wanted.slice(), { corners, inside } = faces, { moved } = folds
    // its normal takes the neighbors of a vertex, and evening out a shoulder takes all of it
    for (const list of [corners, faces.read]) for (let i = 0; i < list.length; i++) read[list[i] / 3] = 1
    for (let i = 0; i < area.read.length; i++) read[area.read[i]] = 1
    division = divide(folds, read, indices)
    const { keep } = division
    bared = { ...area, knees: kneesOf(area, keep, 1) }
    hidden = { ...area, knees: kneesOf(area, keep, 0) }
    own = Object.fromEntries(names.map((n) => [n, partOf(shapes[n], keep)]))
    breathing = Uint32Array.from(new Set(names.flatMap((n) => [...own[n].ids])))
    still = new Float32Array(breathing.length * 6)
    const marks = () => new Uint8Array(count), carried = marks(), even = marks(), bends = marks(), resting = marks(), lit = marks()
    for (let i = 0; i < faces.read.length; i++) carried[faces.read[i] / 3] = 1
    for (let i = 0; i < area.read.length; i++) carried[area.read[i]] = 1
    for (const list of [area.read, ...bared.knees.map((k) => k.vertex)]) for (let i = 0; i < list.length; i++) even[list[i]] = 1
    for (let i = 0; i < inside; i++) lit[corners[i] / 3] = 1
    for (let v = 0; v < count; v++) if (keep[v] && !even[v]) (moved[v] ? bends : resting)[v] = 1
    // a breath is added to what is there, so that has to be laid anew each time
    for (let i = 0; i < breathing.length; i++) {
      const v = breathing[i]
      lit[v] = 1
      if (resting[v]) (resting[v] = 0), (bends[v] = 1)
    }
    blended = listed(carried)
    led = listed(even, 3)
    loose = listed(bends, 3)
    firm = listed(resting, 3)
    written = listed(lit, 3)
    folded = folding(count)
    others = folding(count)
    out.fill(0)
    stood.fill(NaN)
  }
  return {
    live,
    only: (...vertices) => void (asked = vertices),
    whole() {
      const all = new Float32Array(count * 3)
      if (!world) return all
      const { keep, unseen } = division
      refold(unseen, world, scale, others)
      const { sum } = others
      for (let i = 0; i < all.length; i++) all[i] = sum[i] * STEP
      kneel(hidden, positions, skinIndex, skinWeight, skinMatrices(rest, world), all, turns)
      for (let v = 0; v < count; v++) if (keep[v]) for (let k = 0; k < 3; k++) all[v * 3 + k] = out[v * 6 + k]
      names.forEach((name, n) => {
        const w = weighed[n], { ids, delta } = shapes[name]
        if (Math.abs(w) >= 0.001) ids.forEach((v, i) => { if (!keep[v]) for (let k = 0; k < 3; k++) all[v * 3 + k] += w * delta[i * 6 + k] })
      })
      return all
    },
    reshape(next) {
      scale = next
      stood.fill(NaN)
    },
    mix(pose, weights = {}, grain = 1) {
      if (asked) sortOut(asked)
      asked = undefined
      const moved = moves(pose) || grain !== by, breathed = breathes(weights)
      if (!moved && !breathed) return
      if (moved) {
        by = grain
        world = forward(rest, pose)
        refold(division.seen, world, scale, folded, grain)
        const { sum } = folded, matrices = skinMatrices(rest, world)
        for (let i = 0; i < led.length; i++) {
          const v = led[i]
          bent[v] = sum[v] * STEP
          bent[v + 1] = sum[v + 1] * STEP
          bent[v + 2] = sum[v + 2] * STEP
        }
        relax(bared, positions, skinIndex, skinWeight, matrices, bent, blend(matrices, skinIndex, skinWeight, blended, turns))
        for (let i = 0; i < led.length; i++) {
          const v = led[i], o = v * 2, x = bent[v], y = bent[v + 1], z = bent[v + 2]
          out[o] = x
          out[o + 1] = y
          out[o + 2] = z
          bent[v] = positions[v] + x
          bent[v + 1] = positions[v + 1] + y
          bent[v + 2] = positions[v + 2] + z
        }
        for (let i = 0; i < loose.length; i++) {
          const v = loose[i], o = v * 2, x = Math.fround(sum[v] * STEP), y = Math.fround(sum[v + 1] * STEP), z = Math.fround(sum[v + 2] * STEP)
          out[o] = x
          out[o + 1] = y
          out[o + 2] = z
          bent[v] = positions[v] + x
          bent[v + 1] = positions[v + 1] + y
          bent[v + 2] = positions[v + 2] + z
        }
        for (let i = 0; i < firm.length; i++) {
          const v = firm[i]
          bent[v] = positions[v]
          bent[v + 1] = positions[v + 1]
          bent[v + 2] = positions[v + 2]
        }
        turned(faces, written, normals, out)
        facing(faces, normals, out)
        for (let i = 0; i < breathing.length; i++) for (let k = 0; k < 6; k++) still[i * 6 + k] = out[breathing[i] * 6 + k]
      } else for (let i = 0; i < breathing.length; i++) for (let k = 0; k < 6; k++) out[breathing[i] * 6 + k] = still[i * 6 + k]
      addShapes(own, weights, out)
      live.needsUpdate = true
    },
  }
}
