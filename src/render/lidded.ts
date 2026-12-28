/**
 * The skin round the eyes, the lashes and the parts of the eye that go along with a lid, added up here and not on the graphics card:
 * they are few points, and three.js compiles a material again for every set of morph targets that it has not met.
 */
import type * as THREE from 'three/webgpu'

/** What one pose of the lids adds, 3 numbers per vertex. */
export interface Move { position: Float32Array; normal: Float32Array }

export interface Lidded {
  /** the vertices that some pose moves */
  points: Uint32Array
  /** what the poses add to each of them, offset and normal, in this mixture */
  mix(weights: number[]): Float32Array
}

/** Offset and normal of these points, one after the other. */
function gather(points: Uint32Array, position: ArrayLike<number>, normal: ArrayLike<number>): Float32Array {
  const out = new Float32Array(points.length * 6)
  for (let i = 0; i < points.length; i++) for (let k = 0, from = points[i] * 3; k < 3; k++) {
    out[i * 6 + k] = position[from + k]
    out[i * 6 + 3 + k] = normal[from + k]
  }
  return out
}

export function lidded(moves: Move[]): Lidded {
  const count = moves[0].position.length / 3, moved = new Uint8Array(count)
  for (const { position, normal } of moves) for (let i = 0; i < count * 3; i++) if (position[i] || normal[i]) moved[(i / 3) | 0] = 1
  const points = new Uint32Array(moved.reduce((sum, one) => sum + one, 0))
  for (let v = 0, n = 0; v < count; v++) if (moved[v]) points[n++] = v
  const each = moves.map(({ position, normal }) => gather(points, position, normal)), sum = new Float32Array(points.length * 6)
  return {
    points,
    mix(weights) {
      sum.fill(0)
      for (const [i, add] of each.entries()) {
        const weight = weights[i]
        if (weight) for (let k = 0; k < add.length; k++) sum[k] += add[k] * weight
      }
      return sum
    },
  }
}

/** A mesh of its own that goes with the lids. `rest` is called after somebody else has moved its points. */
export function lidMesh(mesh: THREE.Mesh, moves: Move[]): { show(weights: number[]): void; rest(): void } {
  const { points, mix } = lidded(moves), position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute, normal = mesh.geometry.getAttribute('normal') as THREE.BufferAttribute
  const read = () => gather(points, position.array, normal.array)
  let base = read()
  return {
    show(weights) {
      const add = mix(weights), at = position.array, turned = normal.array
      for (let i = 0; i < points.length; i++) for (let k = 0, to = points[i] * 3, from = i * 6; k < 3; k++) {
        at[to + k] = base[from + k] + add[from + k]
        turned[to + k] = base[from + 3 + k] + add[from + 3 + k]
      }
      position.needsUpdate = normal.needsUpdate = true
    },
    rest: () => void (base = read()),
  }
}
