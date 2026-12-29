import { learnedSkin } from '../body/skin.ts'
import { learnedMeasures } from '../person/learned.ts'
import { createPerson } from '../person/person.ts'
import { solve } from '../person/solve.ts'
import { targets } from '../person/targets.ts'
import { cutOut, MIDDLE, type Cut } from './outfit.ts'

/** The cut that everybody wears. The levels are lists of its points, so page and tools have to take it from here. */
export function middleCut(body: Parameters<typeof learnedSkin>[0]): Cut {
  const middle = createPerson(1, MIDDLE), asked = targets(middle), solution = solve(middle, asked)
  return cutOut(learnedSkin(body, solution), learnedMeasures(middle, asked, solution))
}
