// Partings and ropes as they are drawn on somebody with clothes on: `edge.test.ts` measures how wide a parting is, but not its tone, and grows hair on people without a shirt.
import { describe, expect, it } from 'vitest'
import { fromQuery } from '../../src/person/url.ts'
import { measurer, OPEN, WIDE } from './parted.ts'

const measure = await measurer()

describe('the tone of a parting', () => {
  // A shade where hair closes the line, one where it was painted shut and no hair stands, and one in the gaps beside it.
  for (const [name, query] of [
    ['bob', 's=8240&sx=0&a=45&hr.type=straight&hr.style=bob&hr.length=medium'], ['bob, black', 's=5003&sx=0&a=59&hr.style=bob&hr.type=straight'],
    ['curtains', 's=5001&a=45&hr.style=curtains&hr.type=straight'],
    ['side parting', 's=5008&a=39&hr.style=sidepart&hr.type=wavy'], ['long with bangs, black', 's=4&sx=0&a=30&hr.style=longbangs&hr.type=wavy&hr.colour=black'],
  ]) it(`${name}: is no dark patch, and closes where it should`, () => {
    const { patch, deep, open } = measure(fromQuery(query))
    expect(patch, `mm2 darker than all round them, by up to ${deep}`).toBeLessThan(WIDE)
    if (open !== undefined) expect(open, 'L* that the front end is lighter than the hair beside it').toBeLessThanOrEqual(OPEN)
  })
})

describe('locs and braids on a shirt', () => {
  for (const [name, query] of [
    ['locs', 's=4766&sx=1&a=30&hr.type=coily&hr.style=locs'], ['locs', 's=5003&hr.style=locs&hr.type=coily'], ['box braids', 's=5010&hr.style=boxbraids&hr.type=coily'],
  ]) it(`${name}, ${query.split('&')[0]}: lie on collar and shoulder, and none goes through`, () => {
    expect(measure(fromQuery(query)).through).toEqual([])
  })
})
