/** The one writer of the live offset: the folds of the pose, then every shape with its weight. */
import * as THREE from 'three/webgpu'
import { folding, refold, STEP, type FoldData } from '../body/folds.ts'
import { addShapes, type Shape } from '../body/live.ts'
import { blend, forward, skinMatrices, type Pose } from '../body/pose.ts'
import { relax, relaxed } from '../body/relax.ts'
import type { JoinedPerson } from '../person/join.ts'
import type { Vec3 } from '../person/vec.ts'

export interface Mixer {
  /** position, then normal, 6 per vertex */
  live: THREE.InterleavedBuffer
  mix(pose: Pose, weights?: Record<string, number>): void
}

/** The offset of one person's skin, then where the bones take it, and the 3x4 matrix that takes each place there; everybody goes through these one after the other. */
let bent = new Float32Array(0), turns = new Float64Array(0)

/** Moves `bent` from an offset to the skin after the bones. */
function posed(positions: Float32Array, count: number): void {
  for (let i = 0, t = 0; i < count * 3; i += 3, t += 12) {
    const x = positions[i] + bent[i], y = positions[i + 1] + bent[i + 1], z = positions[i + 2] + bent[i + 2]
    bent[i] = turns[t] * x + turns[t + 1] * y + turns[t + 2] * z + turns[t + 3]
    bent[i + 1] = turns[t + 4] * x + turns[t + 5] * y + turns[t + 6] * z + turns[t + 7]
    bent[i + 2] = turns[t + 8] * x + turns[t + 9] * y + turns[t + 10] * z + turns[t + 11]
  }
}

/**
 * The normals of the posed skin, less the normals at rest, into the second half of `out`. The screen turns every normal
 * with the bones, which is wrong where they stretch or press the skin, so here each is first turned the other way.
 */
function facing(indices: Uint32Array, normals: Float32Array, out: Float32Array): void {
  for (let o = 3; o < out.length; o += 6) out[o] = out[o + 1] = out[o + 2] = 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3, x = bent[a], y = bent[a + 1], z = bent[a + 2]
    const ux = bent[b] - x, uy = bent[b + 1] - y, uz = bent[b + 2] - z, vx = bent[c] - x, vy = bent[c + 1] - y, vz = bent[c + 2] - z
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, p = a * 2 + 3, q = b * 2 + 3, r = c * 2 + 3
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
  for (let i = 0, o = 3, t = 0; i < normals.length; i += 3, o += 6, t += 12) {
    const a = turns[t], b = turns[t + 1], c = turns[t + 2], d = turns[t + 4], e = turns[t + 5], f = turns[t + 6], g = turns[t + 8], h = turns[t + 9], j = turns[t + 10]
    const p = e * j - f * h, q = f * g - d * j, r = d * h - e * g, x = out[o], y = out[o + 1], z = out[o + 2]
    const nx = p * x + (c * h - b * j) * y + (b * f - c * e) * z, ny = q * x + (a * j - c * g) * y + (c * d - a * f) * z, nz = r * x + (b * g - a * h) * y + (a * e - b * d) * z
    // the bones bring it out one long, unless they press the skin flat
    const long = Math.sqrt(x * x + y * y + z * z) * (a * p + b * q + c * r), size = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1, by = Math.abs(long) * LONGEST > size ? 1 / long : (long < 0 ? -LONGEST : LONGEST) / size
    out[o] = nx * by - normals[i]
    out[o + 1] = ny * by - normals[i + 1]
    out[o + 2] = nz * by - normals[i + 2]
  }
}
/** how long a normal may get before the bones shorten it */
const LONGEST = 4

export function mixer(joined: JoinedPerson, rest: Vec3[], folds: FoldData, scale: number, shapes: Record<string, Shape>): Mixer {
  const { positions, normals, indices, skinIndex, skinWeight } = joined, count = positions.length / 3
  const live = new THREE.InterleavedBuffer(new Float32Array(count * 6), 6), out = live.array as Float32Array
  live.setUsage(THREE.DynamicDrawUsage)
  if (bent.length < count * 3) (bent = new Float32Array(count * 3)), (turns = new Float64Array(count * 12))
  const folded = folding(count), area = relaxed(positions, indices, rest, scale), names = Object.keys(shapes)
  // the skin that shapes move, as the pose alone leaves it: a breath without a move starts from here
  const breathing = Uint32Array.from(new Set(names.flatMap((n) => [...shapes[n].ids]))), still = new Float32Array(breathing.length * 6)
  const stood = new Float64Array(rest.length * 4).fill(NaN), weighed = new Float64Array(names.length)

  /** Whether a number differs from the last time; keeps the new ones. */
  const moves = ({ rotations }: Pose) => {
    let any = false
    for (let i = 0, k = 0; i < rotations.length; i++) for (let c = 0; c < 4; c++, k++) if (stood[k] !== rotations[i][c]) (stood[k] = rotations[i][c]), (any = true)
    return any
  }
  const breathes = (weights: Record<string, number>) => {
    let any = false
    names.forEach((name, i) => {
      const w = weights[name] ?? 0
      if (weighed[i] !== w) (weighed[i] = w), (any = true)
    })
    return any
  }

  return {
    live,
    mix(pose, weights = {}) {
      const moved = moves(pose), breathed = breathes(weights)
      if (!moved && !breathed) return
      if (moved) {
        const world = forward(rest, pose), { sum } = folded
        refold(folds, world, scale, folded)
        for (let i = 0; i < sum.length; i++) bent[i] = sum[i] * STEP
        const matrices = skinMatrices(rest, world)
        blend(matrices, skinIndex, skinWeight, turns)
        relax(area, positions, skinIndex, skinWeight, matrices, bent, turns)
        for (let i = 0, o = 0; i < sum.length; i += 3, o += 6) (out[o] = bent[i]), (out[o + 1] = bent[i + 1]), (out[o + 2] = bent[i + 2])
        posed(positions, count)
        facing(indices, normals, out)
        for (let i = 0; i < breathing.length; i++) for (let k = 0; k < 6; k++) still[i * 6 + k] = out[breathing[i] * 6 + k]
      } else for (let i = 0; i < breathing.length; i++) for (let k = 0; k < 6; k++) out[breathing[i] * 6 + k] = still[i * 6 + k]
      addShapes(shapes, weights, out)
      live.needsUpdate = true
    },
  }
}
