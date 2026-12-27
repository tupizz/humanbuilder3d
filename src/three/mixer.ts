/** The one writer of the live offset: the folds of the pose, then every shape with its weight. */
import * as THREE from 'three/webgpu'
import { fold, type FoldData } from '../body/folds.ts'
import { addShapes, type Shape } from '../body/live.ts'
import { forward, skinMatrices, type Pose } from '../body/pose.ts'
import { relax, relaxed } from '../body/relax.ts'
import type { JoinedPerson } from '../person/join.ts'
import { vertexNormals } from '../person/part.ts'
import type { Vec3 } from '../person/vec.ts'

export interface Mixer {
  /** position, then normal, 6 per vertex */
  live: THREE.InterleavedBuffer
  mix(pose: Pose, weights?: Record<string, number>): void
}

export function mixer(joined: JoinedPerson, rest: Vec3[], folds: FoldData, scale: number, shapes: Record<string, Shape>): Mixer {
  const { positions, normals, indices, skinIndex, skinWeight } = joined, count = positions.length / 3
  const live = new THREE.InterleavedBuffer(new Float32Array(count * 6), 6), out = live.array as Float32Array
  live.setUsage(THREE.DynamicDrawUsage)
  const offset = new Float32Array(count * 3), bent = new Float32Array(count * 3), facing = new Float32Array(count * 3), area = relaxed(positions, indices, rest, scale)
  let shown = ''
  return {
    live,
    mix(pose, weights = {}) {
      const key = `${pose.rotations.join()} ${Object.values(weights).join()}`
      if (key === shown) return
      shown = key
      const world = forward(rest, pose)
      fold(folds, world, scale, offset)
      relax(area, positions, skinIndex, skinWeight, skinMatrices(rest, world), offset)
      for (let i = 0; i < bent.length; i++) bent[i] = positions[i] + offset[i]
      vertexNormals(bent, indices, facing)
      for (let v = 0; v < count; v++) for (let k = 0; k < 3; k++) {
        out[v * 6 + k] = offset[v * 3 + k]
        out[v * 6 + 3 + k] = facing[v * 3 + k] - normals[v * 3 + k]
      }
      addShapes(shapes, weights, out)
      live.needsUpdate = true
    },
  }
}
