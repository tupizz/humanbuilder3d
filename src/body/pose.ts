/** Forward kinematics and linear blend skinning, the same sums the GPU does. */
import type { Vec3 } from '../person/vec.ts'
import { mul, rotate, type Quat } from './quat.ts'
import { BONES, PARENTS } from './skeleton.ts'

export interface Pose {
  /** local rotation of every bone */
  rotations: Quat[]
  /** where the pelvis moves to, from its rest position */
  translation: Vec3
}

export interface World { position: Vec3[]; rotation: Quat[] }

/** A pose of its own: whoever moves a person writes the next one into the same numbers. */
export const copied = ({ rotations, translation }: Pose): Pose => ({ rotations: rotations.map((q) => [...q] as Pose['rotations'][number]), translation: [...translation] as Pose['translation'] })

export function forward(rest: Vec3[], pose: Pose): World {
  const position: Vec3[] = new Array(BONES.length)
  const rotation: Quat[] = new Array(BONES.length)
  for (let i = 0; i < BONES.length; i++) {
    const p = PARENTS[i]
    if (p < 0) {
      position[i] = [...rest[i]]
      rotation[i] = pose.rotations[i]
      continue
    }
    const offset = rotate(rotation[p], [rest[i][0] - rest[p][0], rest[i][1] - rest[p][1], rest[i][2] - rest[p][2]])
    position[i] = [position[p][0] + offset[0], position[p][1] + offset[1], position[p][2] + offset[2]]
    if (BONES[i] === 'pelvis') position[i] = [position[i][0] + pose.translation[0], position[i][1] + pose.translation[1], position[i][2] + pose.translation[2]]
    rotation[i] = mul(rotation[p], pose.rotations[i])
  }
  return { position, rotation }
}

/** 3x4 row-major skin matrices. */
export function skinMatrices(rest: Vec3[], world: World): Float64Array {
  const out = new Float64Array(BONES.length * 12)
  for (let i = 0; i < BONES.length; i++) {
    const [x, y, z, w] = world.rotation[i]
    const m = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]
    for (let r = 0; r < 3; r++) {
      out[i * 12 + r * 4] = m[r * 3]
      out[i * 12 + r * 4 + 1] = m[r * 3 + 1]
      out[i * 12 + r * 4 + 2] = m[r * 3 + 2]
      out[i * 12 + r * 4 + 3] = world.position[i][r] - (m[r * 3] * rest[i][0] + m[r * 3 + 1] * rest[i][1] + m[r * 3 + 2] * rest[i][2])
    }
  }
  return out
}

/** The 3x4 matrix that takes each vertex to its place, 12 per vertex; the bones of a vertex come heaviest first, and only a shoe's first may weigh nothing. `only` names the vertices wanted. */
export function blend(matrices: Float64Array, skinIndex: Uint16Array, skinWeight: Float32Array, only: Uint32Array, out: Float64Array = new Float64Array(skinIndex.length * 3)): Float64Array {
  for (let i = 0; i < only.length; i++) {
    const v = only[i] * 4, t = v * 3
    for (let k = 0; k < 4 && (!k || skinWeight[v + k] > 0); k++) {
      const w = skinWeight[v + k], b = skinIndex[v + k] * 12
      if (k) for (let c = 0; c < 12; c++) out[t + c] += w * matrices[b + c]
      else for (let c = 0; c < 12; c++) out[t + c] = w * matrices[b + c]
    }
  }
  return out
}

export function skin(positions: Float32Array, skinIndex: Uint16Array, skinWeight: Float32Array, matrices: Float64Array, out = new Float32Array(positions.length)): Float32Array {
  for (let i = 0; i < positions.length / 3; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2]
    let px = 0, py = 0, pz = 0
    for (let k = 0; k < 4; k++) {
      const w = skinWeight[i * 4 + k]
      if (!w) continue
      const b = skinIndex[i * 4 + k] * 12
      px += w * (matrices[b] * x + matrices[b + 1] * y + matrices[b + 2] * z + matrices[b + 3])
      py += w * (matrices[b + 4] * x + matrices[b + 5] * y + matrices[b + 6] * z + matrices[b + 7])
      pz += w * (matrices[b + 8] * x + matrices[b + 9] * y + matrices[b + 10] * z + matrices[b + 11])
    }
    out[i * 3] = px
    out[i * 3 + 1] = py
    out[i * 3 + 2] = pz
  }
  return out
}
