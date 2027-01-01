import type { Vec3 } from '../person/vec.ts'
import type { Body } from './drape.ts'
import type { Style } from './style.ts'
import { layers, type Layers } from './layers.ts'
import { shirtPattern } from './shirt.ts'
import { trouserPattern } from './trousers.ts'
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

/** Each pattern is cut once on the same reference body, including when the helper supplied the first two. */
export function patterns(data: Parameters<typeof learnedSkin>[0], plain: Cut) {
  let sleeves: Cut['shirt'] | undefined, shorts: Cut['trousers'] | undefined, ref: Body | undefined
  const middle = () => {
    if (ref) return ref
    const person = createPerson(1, MIDDLE), asked = targets(person), solution = solve(person, asked), measures = learnedMeasures(person, asked, solution)
    return ref = { joined: learnedSkin(data, solution), rest: measures.rest as Vec3[], notch: measures.heights.suprasternale }
  }
  const choices = new Map<string, Layers>()
  return (style: Style): Cut => {
    const { long, short, sock, shoe } = style, key = JSON.stringify([short, sock, shoe])
    if ((sock || shoe !== 'plain') && !choices.has(key)) choices.set(key, layers(middle(), style))
    return {
      shirt: long ? (sleeves ??= shirtPattern(middle(), true)) : plain.shirt,
      trousers: short ? (shorts ??= trouserPattern(middle(), 0)) : plain.trousers,
      snug: false, short, layers: choices.get(key),
    }
  }
}
