/** The skin of a person as the page shows it, folds and all, and the clothes over it, for who has to know where they are. */
import { fold, type FoldData } from '../body/folds.ts'
import { skin, skinMatrices, type World } from '../body/pose.ts'
import { relax, relaxed } from '../body/relax.ts'
import { wearing, type Outfit } from '../clothes/outfit.ts'
import type { JoinedPerson } from '../person/join.ts'
import { vertexNormals } from '../person/part.ts'
import type { Vec3 } from '../person/vec.ts'

export interface Skin {
  indices: ArrayLike<number>
  skinIndex: ArrayLike<number>
  skinWeight: ArrayLike<number>
  posed(world: World): Float32Array
}

export function skinOf({ positions, indices, skinIndex, skinWeight }: Pick<JoinedPerson, 'positions' | 'indices' | 'skinIndex' | 'skinWeight'>, rest: Vec3[], folds: FoldData, scale: number): Skin & { bent(world: World): { offset: Float32Array; matrices: Float64Array; skinned: Float32Array } } {
  const area = relaxed(positions, indices, rest, scale), offset = new Float32Array(positions.length)
  const bent = (world: World) => {
    const matrices = skinMatrices(rest, world)
    fold(folds, world, scale, offset)
    relax(area, positions, skinIndex, skinWeight, matrices, offset)
    return { offset, matrices, skinned: skin(positions.map((v, i) => v + offset[i]), skinIndex, skinWeight, matrices) }
  }
  return { indices, skinIndex, skinWeight, bent, posed: (world) => bent(world).skinned }
}

/** The skin, and after it the outer side of shirt and trousers. */
export function clothedSkin(joined: JoinedPerson, rest: Vec3[], folds: FoldData, scale: number, outfit: Outfit): Skin {
  const bare = skinOf(joined, rest, folds, scale), fit = wearing(outfit, joined), { shirt, trousers } = outfit
  const all = <T extends Float32Array | Uint16Array>(body: ArrayLike<number>, over: T, under: T, size: number) => Float32Array.from([...Array.from(body), ...over.subarray(0, shirt.outer * size), ...under.subarray(0, trousers.outer * size)])
  // skin under the cloth is left out
  const triangles = Array.from(joined.indices).filter((_, i) => !outfit.hidden[(i / 3) | 0]), body = joined.positions.length / 3
  for (const [{ indices, outerIndices }, first] of [[shirt, body], [trousers, body + shirt.outer]] as const) for (let i = 0; i < outerIndices; i++) triangles.push(first + indices[i])
  return {
    indices: triangles,
    skinIndex: all(joined.skinIndex, shirt.skinIndex, trousers.skinIndex, 4),
    skinWeight: all(joined.skinWeight, shirt.skinWeight, trousers.skinWeight, 4),
    posed(world) {
      const { offset, matrices, skinned } = bare.bent(world), cloth = fit(skinned, vertexNormals(skinned, joined.indices), offset, matrices, world)
      return all(skinned, cloth.shirt, cloth.trousers, 3)
    },
  }
}
