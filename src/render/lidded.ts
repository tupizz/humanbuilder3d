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

/** What the moves of the face add to some points, 3 numbers for each of them. */
export interface Carried { points: Uint32Array; by: Float32Array }

/** A mesh of its own that goes with the lids, and with the face they are in. `rest` is called after somebody else has moved its points. */
export function lidMesh(mesh: THREE.Mesh, { points, mix }: Lidded): { show(weights: number[]): void; carry(by?: Carried): void; rest(): void } {
  const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute, normal = mesh.geometry.getAttribute('normal') as THREE.BufferAttribute
  const read = () => gather(points, position.array, normal.array)
  let base = read(), start = position.array.slice(), add: Float32Array | undefined, carried: Carried | undefined
  const write = () => {
    const at = position.array, turned = normal.array
    if (carried) for (const v of carried.points) for (let k = v * 3; k < v * 3 + 3; k++) at[k] = start[k]
    if (add) for (let i = 0; i < points.length; i++) for (let k = 0, to = points[i] * 3, from = i * 6; k < 3; k++) {
      at[to + k] = base[from + k] + add[from + k]
      turned[to + k] = base[from + 3 + k] + add[from + 3 + k]
    }
    if (carried) for (let i = 0, { points, by } = carried; i < points.length; i++) for (let k = 0; k < 3; k++) at[points[i] * 3 + k] += by[i * 3 + k]
    position.needsUpdate = normal.needsUpdate = true
  }
  return {
    show(weights) {
      add = mix(weights)
      write()
    },
    carry(by) {
      // what is carried no longer lies where it did
      if (!by && carried) carried.by.fill(0)
      else carried = by
      write()
      if (!by) carried = undefined
    },
    rest: () => void ((base = read()), (start = position.array.slice())),
  }
}
