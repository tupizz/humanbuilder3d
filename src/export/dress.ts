import { forward, skinMatrices, type Pose, type World } from '../body/pose.ts'
import { bone } from '../body/skeleton.ts'
import { smooth } from '../clothes/drape.ts'
import { separate, underShorts } from '../clothes/bend.ts'
import { neckFold, legOpening } from '../clothes/finish.ts'
import { underCollar } from '../clothes/layers.ts'
import type { Outfit } from '../clothes/outfit.ts'
import type { JoinedPerson } from '../person/join.ts'
import { vertexNormals } from '../person/part.ts'
import type { Clip } from './motion.ts'

/** Pressure changes only the position attribute. Folds and normals still belong to the uncompressed skin. */
export function dressedSkin(body: JoinedPerson, worn: Outfit, offset: Float32Array) {
  const folded = body.positions.map((v, i) => v + offset[i]), normals = vertexNormals(folded, body.indices)
  const short = worn.ankle[0] < 0
  if (!short && !worn.layers.length) return { positions: folded, normals }
  const pressed = short ? underShorts(body, worn.trousers) : body.positions.slice()
  underCollar(pressed, worn.rest, worn.layers[0])
  return { positions: pressed.map((v, i) => v + offset[i]), normals }
}

/** Apply the page's finishing passes to the initial fit, before normals and the roots of long hair. */
export function finishFit(worn: Outfit, fitted: Float32Array, pose: Pose, world: World, matrices: Float64Array, walk?: Clip) {
  neckFold(worn)(fitted, pose)
  const legs = fitted.subarray(worn.shirt.positions.length)
  if (worn.ankle[0] > 0) {
    if (worn.layers.some(l => l.slot === 'shoes')) legOpening(worn)(legs, world.position)
    return
  }
  const split = separate(worn.trousers)
  split(legs, world.position, matrices)
  if (!walk) return
  // Bones alone cannot separate the hems. Project the same bind points onto
  // each pose's safe side, then revisit contacts disturbed by later poses.
  for (let pass = 0; pass < 2; pass++) for (const frame of walk.poses) {
    const step = forward(worn.rest, frame)
    split(legs, step.position, skinMatrices(worn.rest, step))
  }
  split(legs, world.position, matrices)
}

/** A long edge of the far mesh can cut through the shoulder or heel even
 * when every close triangle clears. Leave the exposed side of the neckline
 * and cuffs alone. The original last has no layer to apply underCollar. */
export function tuckDistantSkin(body: JoinedPerson, worn: Outfit, bare: Uint32Array, positions: Float32Array, ankle: number) {
  const normal = vertexNormals(body.positions, body.indices)
  const covered = worn.shirt.under.slice()
  for (let i = 0; i < bare.length; i += 3) {
    const a = bare[i], b = bare[i + 1], c = bare[i + 2], under = worn.shirt.under
    if (!(under[a] && under[b] && under[c])) covered[a] = covered[b] = covered[c] = 0
  }
  for (const v of new Set(bare)) {
    const heel = !worn.layers.length && body.positions[3 * v + 1] < ankle + 0.002
    const inset = covered[v] ? 0.003 : heel ? 0.001 : 0
    if (inset) for (let k = 3 * v; k < 3 * v + 3; k++) positions[k] -= inset * normal[k]
  }
}

/** The page lifts the front of a trouser leg clear of the tongue every step.
 * In a clip the hem must roll with the foot. Blend back to the original shin
 * weights above the ankle. Both initial poses have neutral ankles. */
export function rollingHem({ trousers: { positions, skinIndex, skinWeight }, rest }: Outfit) {
  const joints = skinIndex.slice(), weights = skinWeight.slice()
  const left = bone('foot_l'), right = bone('foot_r')
  for (let v = 0; v < positions.length / 3; v++) {
    const foot = positions[3 * v] > 0 ? left : right, ankle = rest[foot][1]
    const share = 0.68 * smooth(ankle + 0.18, ankle + 0.02, positions[3 * v + 1])
    if (!share) continue
    const row = 4 * v
    let slot = row
    for (let k = row; k < row + 4; k++) {
      if (joints[k] === foot) { slot = k; break }
      if (weights[k] < weights[slot]) slot = k
    }
    // Reuse the weakest slot if the foot is not already one of the four.
    for (let k = row; k < row + 4; k++) weights[k] *= 1 - share
    joints[slot] = foot
    weights[slot] += share
  }
  return { skinIndex: joints, skinWeight: weights }
}
