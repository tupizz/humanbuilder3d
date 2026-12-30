// Short and medium hair of somebody who stands a few metres away: only a part of it is drawn, and what is left has to close over the skin.
import { describe, expect, it } from 'vitest'
import { fromQuery } from '../../src/person/url.ts'
import { cracks, grown } from './cracks.ts'

describe('short and medium hair from afar', () => {
  // The first two were seen on the page: a zigzag from behind the ear to the crown, and dark lines over the temple. Then other kinds of hair and cuts, with none of it combed one way.
  for (const [name, query] of [
    ['curls, faded sides', 's=13&a=31&h=1.82&f=0.17'],
    ['grey pixie', 's=638189&a=71'],
    ['crop', 's=3&sx=1&a=30&hr.type=straight&hr.style=crop'],
    ['short curls all over', 's=41&sx=0&a=50&hr.type=curly&hr.style=curlycrop'],
    ['combed back', 's=77&sx=1&a=28&hr.type=straight&hr.style=slickback'],
    ['curls down to the neck', 's=7300&a=43&hr.style=rounded&hr.type=curly'],
  ]) it(`${name}: has no dark slit`, () => {
    expect(cracks(grown(fromQuery(query))).map(({ from, pixel, long, area }) => `from ${from}, ${pixel * 1000} mm a pixel: ${long} mm, ${area} mm2`)).toEqual([])
  })
})
