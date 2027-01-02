// Partings and ropes as they are drawn on somebody with clothes on: `edge.test.ts` measures how wide a parting is, but not its tone, and grows hair on people without a shirt.
import { describe, expect, it } from 'vitest'
import { fromLink, personOf } from '../../src/character/character.ts'
import { changePerson, createPerson } from '../../src/human/fields.ts'
import { fromQuery } from '../../src/person/url.ts'
import { COLD, HOOK, measurer, OPEN, SPOT, WIDE } from './parted.ts'

const measure = await measurer()

describe('the tone of a parting', () => {
  // A shade where hair closes the line, one where it was painted shut and no hair stands, one in the gaps beside it, and one that was lit but grey.
  for (const [name, query] of [
    ['bob', 's=8240&sx=0&a=45&hr.type=straight&hr.style=bob&hr.length=medium'], ['bob, black', 's=5003&sx=0&a=59&hr.style=bob&hr.type=straight'],
    ['lob, light brown', 's=5016&sx=0&a=30&hr.style=lob&hr.type=straight&hr.colour=lightbrown'], ['curtains', 's=5001&a=45&hr.style=curtains&hr.type=straight'],
    ['side parting', 's=5008&a=39&hr.style=sidepart&hr.type=wavy'], ['long with bangs, black', 's=4&sx=0&a=30&hr.style=longbangs&hr.type=wavy&hr.colour=black'],
  ]) it(`${name}: is no dark or cold patch, and closes where it should`, () => {
    const { patch, deep, open, cold } = measure(fromQuery(query))
    expect(patch, `mm2 darker than all round them, by up to ${deep}`).toBeLessThan(WIDE)
    expect(cold, 'b* that a place on the line is less yellow than hair and skin').toBeLessThan(COLD)
    if (open !== undefined) expect(open, 'L* that the front end is lighter than the hair beside it').toBeLessThanOrEqual(OPEN)
  })
})

const sent = (link: string) => personOf(fromLink(`?character=${link}`))

describe('the width of a parting', () => {
  // Three centimetres behind the forehead the line opened all at once, and from the front the piece of it that one sees was a bald spot.
  const guide = changePerson(createPerson({ seed: 7, sex: 'female', height: 1.68, weight: 64 }), { weight: 80, hair: { style: 'bob' } })
  for (const [name, person] of [
    ['the first person of the guide', guide],
    ['bob, dark brown', sent('2__3964245661_0_41_1.745_.362_17.7_.15_-.36_-.26_-.05_0_.37_-.77_-.67_-.59_-1.8_.63_-.31_.07_.59_.15_.59_.95_0_.01_0_.04_straight_bob_darkbrown_none__turtleneck_25282e___trousers_b34e53_knee_336b65_shoes_336b65_attention_.8_wave___.08_.58_-1.25_-.59_.21_-.35_-.35_.37_______-.16_.6_-.77_.19_.5_-.48_.51_-.56_-1_-.01_-.08_-.14_-.11_.96_.18_.13_.16_.71_.31_.65_-.76_-.83_2')],
    ['long, black, wavy', sent('2__744271917_0_30_1.71_.318_17.4_.58_.55_-.07_-.56_.65_.83_.4_.61_1.64_.45_1.8_-1.06_.08_.46_.45_.01_.9_.01_.08_0_0_wavy_long_black_none__tshirt_8a5b50___trousers_38445a___shoes_35322f______.22_-.04_.69_.03_.42_-.19_-.35_.7_______-.58_-.21_1.15_-.11_-.28_.17_-.45_-.07_.08_.04_-1_.39_-.39_.13_.44_.77_-.23_.42_.45_.22_.01_.01_2')],
  ] as const) it(`${name}: is a line behind its closed front, and no spot`, () => {
    const { wide, patch } = measure(person)
    expect(wide, 'mm across that look more like skin than like hair').toBeLessThan(SPOT)
    expect(wide, 'mm of a line that can still be seen').toBeGreaterThanOrEqual(2)
    expect(patch, 'mm2 darker than all round them').toBeLessThan(WIDE)
  })
})

describe('locs and braids on a shirt', () => {
  for (const [name, query] of [
    ['locs', 's=4766&sx=1&a=30&hr.type=coily&hr.style=locs'], ['locs', 's=5003&hr.style=locs&hr.type=coily'], ['box braids', 's=5010&hr.style=boxbraids&hr.type=coily'], ['box braids', 's=5017&hr.style=boxbraids&hr.type=coily'],
  ]) it(`${name}, ${query.split('&')[0]}: lie on collar and shoulder, and none goes through or turns like a hook`, () => {
    const { through, bends } = measure(fromQuery(query))
    expect(through).toEqual([])
    expect(bends![0], 'degrees that a rope turns within 16 mm').toBeLessThanOrEqual(HOOK)
  })
})
