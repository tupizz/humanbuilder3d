// The side of a short cut as it is drawn: the tone below thin hair over the ear, which `edge.test.ts` only holds to an upper limit.
import { expect, it } from 'vitest'
import { fromQuery } from '../../src/person/url.ts'
import { ears, HIGH } from './ears.ts'

const measure = await ears()

for (const [name, query] of [['curls, clipped at the sides', 's=13&sx=1&a=31&h=1.82&f=0.17'], ['pixie', 's=638189&a=71']]) it(`${name}: the skin over the ear is no gap in the hair`, () => {
  const { rise, area } = measure(fromQuery(query))
  expect(rise, 'mm of bare skin past the hairline').toBeLessThan(HIGH)
  expect(area, 'mm2 of it').toBeLessThan(100)
})
