import { forward, skinMatrices, type Pose, type World } from '../body/pose.ts'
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
