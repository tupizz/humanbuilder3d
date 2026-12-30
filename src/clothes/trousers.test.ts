import { describe, expect, test } from 'vitest'
import { dress } from '../../tools/clothes/clay.ts'
import { dentInSeat, legInLeg, throughShirt, turnOverKnee } from '../../tools/clothes/trousers.ts'
import { createPerson } from '../person/person.ts'
import { inRange, weightRange, withWeight } from '../person/range.ts'
import { toQuery } from '../person/url.ts'

/** six women and six men, short to tall, young and old */
const PEOPLE = [[11, 0, 24, 1.5], [23, 1, 41, 1.54], [37, 0, 67, 1.58], [301, 0, 28, 1.62], [52, 1, 29, 1.66], [64, 0, 45, 1.7], [78, 1, 72, 1.74], [85, 0, 33, 1.78], [301, 0, 28, 1.82], [97, 1, 38, 1.86], [108, 1, 55, 1.9], [119, 1, 22, 1.95]]
/** as heavy as the page allows, or this share of the way from the lightest */
const wearer = ([seed, sex, age, height]: number[], share = 1) => { const person = inRange(createPerson(seed, { sex, age, height })), [least, most] = weightRange(person); return dress(toQuery(withWeight(person, least + share * (most - least)))) }

describe('the trousers of the heaviest', () => {
  for (const who of PEOPLE) test(`${who[1] ? 'man' : 'woman'} of ${who[2]}, ${who[3]} m`, () => {
    const worn = wearer(who), stands = worn.pose('ease').trousers
    // the skin over a heavy knee turns by 13 to 19 degrees; 12 over 3 cm is a bend of 14 cm radius, which shows no line
    expect.soft(turnOverKnee(worn, stands).most, 'stands').toBeLessThan(12)
    expect.soft(legInLeg(worn, stands).most, 'stands').toBeLessThan(0.002)
    // 4 mm over a ring of 5 cm is a slope of 5 degrees, half of what a fold of the shirt has
    for (const pose of ['crouch35', 'crouch65', 'crouch100']) expect.soft(dentInSeat(worn, worn.pose(pose).trousers).most, pose).toBeLessThan(0.004)
  })
})

describe('the shirt over the trousers in a crouch', () => {
  // 2 square centimetres from eight sides together are a few threads in the fold of the belly. Two men show more than that, and this is how much: less is welcome, more is not
  const KNOWN: Record<string, number> = { 1.54: 0.0011, 1.9: 0.0023 }
  for (const who of PEOPLE) test(`${who[1] ? 'man' : 'woman'} of ${who[2]}, ${who[3]} m`, () => {
    const worn = wearer(who), { shirt, trousers, world } = worn.pose('crouch100')
    expect(throughShirt(worn, shirt, trousers, world.position[1])).toBeLessThan(KNOWN[who[3]] ?? 0.0002)
  })
})

describe('the seat of the trousers on the way down', () => {
  for (const share of [0.1, 0.5, 1]) test(`${share * 100} % of the way from the lightest to the heaviest`, () => {
    const worn = wearer(PEOPLE[8], share)
    for (let i = 0; i < 10; i++) expect.soft(dentInSeat(worn, worn.pose(`lower${i}`).trousers).most, `lower${i}`).toBeLessThan(0.004)
  })
})
