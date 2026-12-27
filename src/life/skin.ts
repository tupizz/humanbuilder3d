/** The skin of a person as the page shows it, folds and all, for who has to know where it is. */
import { fold, type FoldData } from '../body/folds.ts'
import { skin, skinMatrices, type World } from '../body/pose.ts'
import { relax, relaxed } from '../body/relax.ts'
import type { JoinedPerson } from '../person/join.ts'
import type { Vec3 } from '../person/vec.ts'

export interface Skin {
  skinIndex: ArrayLike<number>
  skinWeight: ArrayLike<number>
  posed(world: World): Float32Array
}

export function skinOf({ positions, indices, skinIndex, skinWeight }: Pick<JoinedPerson, 'positions' | 'indices' | 'skinIndex' | 'skinWeight'>, rest: Vec3[], folds: FoldData, scale: number): Skin {
  const area = relaxed(positions, indices, rest, scale), offset = new Float32Array(positions.length)
  return {
    skinIndex, skinWeight,
    posed(world) {
      const matrices = skinMatrices(rest, world)
      fold(folds, world, scale, offset)
      relax(area, positions, skinIndex, skinWeight, matrices, offset)
      return skin(positions.map((v, i) => v + offset[i]), skinIndex, skinWeight, matrices)
    },
  }
}
