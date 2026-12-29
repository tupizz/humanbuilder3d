import { describe, expect, test } from 'vitest'
import { dress } from '../../tools/clothes/clay.ts'
import { trunk } from '../../tools/clothes/outline.ts'

/** the first person of the site; women and men from lean to heavy, their fat on the hips (0) and on the belly (1) */
const PEOPLE = {
  'first of the site': 's=301&sx=0&a=28', 'lean woman, hips': 's=3&sx=0&a=35&h=1.63&f=0.18&m=15.5&fp=0', 'woman, hips': 's=3&sx=0&a=35&h=1.63&f=0.3&m=16.5&fp=0', 'heavy woman, belly': 's=3&sx=0&a=35&h=1.63&f=0.42&m=18.5&fp=1',
  'lean man, hips': 's=3&sx=1&a=35&h=1.76&f=0.1&m=19&fp=0', 'man, belly': 's=3&sx=1&a=35&h=1.76&f=0.22&m=20&fp=1', 'heavy man, belly': 's=3&sx=1&a=35&h=1.76&f=0.36&m=22&fp=1',
}
describe('a shirt on somebody who stands and walks', () => {
  for (const [name, query] of Object.entries(PEOPLE)) test(`${name}: it goes straight from chest to hip and lies on a belly`, () => {
    const worn = dress(query)
    for (const pose of ['stand', 'walk1']) {
      const { cloth, skin, hollows } = trunk(worn, pose)
      // from the front and from the side no step over the hips
      for (const deep of hollows) expect(deep, pose).toBeLessThan(0.02)
      // no sack: it is no wider than what carries it, chest or hip, and some room
      for (const k of [0, 1, 2]) expect(Math.max(...cloth.map((l) => l[k])) - Math.max(...skin.map((l) => l[k])), pose).toBeLessThan(0.055)
      // where the belly stands out most it carries the shirt
      const most = skin.reduce((best, l, i) => (l[1] > skin[best][1] ? i : best), 0)
      if (name.endsWith('belly')) expect(cloth[most][1] - skin[most][1], pose).toBeLessThan(0.03)
      expect(Math.min(...cloth.map((l, i) => l[1] - skin[i][1])), pose).toBeGreaterThan(0.003)
    }
  })
})
