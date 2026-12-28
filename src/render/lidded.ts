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

export function lidded(moves: Move[]): Lidded {
  const count = moves[0].position.length / 3, points = Uint32Array.from({ length: count }, (_, v) => v).filter((v) => moves.some((m) => [0, 1, 2].some((k) => m.position[v * 3 + k] || m.normal[v * 3 + k])))
  const each = moves.map((m) => Float32Array.from({ length: points.length * 6 }, (_, i) => (i % 6 < 3 ? m.position : m.normal)[points[(i / 6) | 0] * 3 + (i % 3)])), sum = new Float32Array(points.length * 6)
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
  const read = () => Float32Array.from({ length: points.length * 6 }, (_, i) => (i % 6 < 3 ? position : normal).array[points[(i / 6) | 0] * 3 + (i % 3)])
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
