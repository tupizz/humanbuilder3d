/** People of the clay tools in the shirt and trousers of the page, which move as they do there. */
import { fold } from '../src/body/folds.ts'
import { forward, skin, skinMatrices, type Pose, type World } from '../src/body/pose.ts'
import { relax, relaxed } from '../src/body/relax.ts'
import { fitter, learning, moving, type Moves } from '../src/clothes/moves.ts'
import { cutOut, MIDDLE, outfit, type Outfit } from '../src/clothes/outfit.ts'
import type { Garment } from '../src/clothes/drape.ts'
import { usual } from '../src/clothes/usual.ts'
import { here } from '../src/motion/analyse.ts'
import { createPerson } from '../src/person/person.ts'
import { figure, FOLDS, type Figure } from './preview/subjects/learned.ts'

const middle = figure(createPerson(1, MIDDLE)), CUT = cutOut(middle.joined, middle.measures)
export const outfitOf = ({ joined, measures }: Figure): Outfit => outfit(CUT, joined, measures)

export interface Dressed { skin: Float32Array; shirt: Float32Array; trousers: Float32Array; world: World }

/** Answers how skin and cloth lie in a pose: as the cloth learnt it where the pose is near a known one, else fitted. */
export function wear({ joined, measures, rest, person, body }: Figure, outfit: Outfit): (pose: Pose) => Dressed {
  const fit = fitter(outfit, joined, measures), area = relaxed(joined.positions, joined.indices, rest, body.scale), offset = new Float32Array(joined.positions.length)
  const steps = learning(outfit, joined, measures, FOLDS, body.scale, usual(measures, person, here))
  let moves: Moves | undefined
  while (!moves) { const { done, value } = steps.next(); if (done) moves = value }
  const known = moving(moves), learnt = new Float32Array(moves.mean.length), first = outfit.shirt.positions.length
  return (pose) => {
    const world = forward(rest, pose), matrices = skinMatrices(rest, world)
    fold(FOLDS, world, body.scale, offset)
    relax(area, joined.positions, joined.skinIndex, joined.skinWeight, matrices, offset)
    const strange = known(pose, learnt), cloth = strange ? fit(pose, offset) : learnt
    if (strange < 1 && strange) cloth.forEach((v, i) => (cloth[i] = v * strange + learnt[i] * (1 - strange)))
    const put = (g: Garment, at: Float32Array) => skin(at, g.skinIndex, g.skinWeight, matrices)
    return { skin: skin(joined.positions.map((v, i) => v + offset[i]), joined.skinIndex, joined.skinWeight, matrices), shirt: put(outfit.shirt, cloth.subarray(0, first)), trousers: put(outfit.trousers, cloth.subarray(first)), world }
  }
}
