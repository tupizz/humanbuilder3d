import { describe, expect, it } from 'vitest'
import { createPerson } from '../person/person.ts'
import { fromQuery, toQuery } from '../person/url.ts'
import { ATLAS_COLUMNS, lockAtlas } from './atlas.ts'
import { pigmentColor, SHADES } from './color.ts'
import { hairSpec } from './spec.ts'
import { COVER } from './strand.ts'
import { grow, make } from './testing.ts'

describe('hair', () => {
  it('the same record gives the same bytes, also through the address', () => {
    const a = make(4, { sex: 0, age: 28, hair: { type: 'wavy', length: 'long' } })
    const again = grow(fromQuery(toQuery(a.person))).hair
    for (const name of ['head', 'brows', 'lashes', 'beard'] as const) {
      expect(Buffer.from(again.parts[name].positions.buffer).equals(Buffer.from(a.hair.parts[name].positions.buffer))).toBe(true)
      expect(Buffer.from(again.parts[name].mass.buffer).equals(Buffer.from(a.hair.parts[name].mass.buffer))).toBe(true)
    }
  }, 30000)

  it('density and thickness stay inside the published ranges', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const spec = hairSpec(createPerson(seed, { age: 18 + (seed % 18) }))
      // Loussouarn et al. 2016: Brazilians 221 hairs per cm2 (curl types VI to VIII 194 +- 66, others 231 +- 72), 77 um (58 to 104).
      expect(spec.density).toBeGreaterThan(spec.curl === 'coily' ? 128 : 159)
      expect(spec.density).toBeLessThan(spec.curl === 'coily' ? 260 : 303)
      expect(spec.diameter).toBeGreaterThanOrEqual(58)
      expect(spec.diameter).toBeLessThanOrEqual(104)
    }
  })

  it('every curl turns up whatever the skin; light hair is rare on dark skin, but never refused', () => {
    const curls = new Set<string>(), shades = new Set<string>()
    const light = ['blond', 'red', 'lightbrown'], found = { dark: 0, pale: 0 }
    for (let seed = 1; seed <= 1000; seed++) {
      const person = createPerson(seed)
      const [dark, pale] = [0.85, 0.12].map((melanin) => hairSpec({ ...person, skin: { ...person.skin, melanin } }))
      curls.add(dark.curl)
      shades.add(pale.shade)
      expect({ ...dark, shade: 0, color: 0, natural: 0 }).toEqual({ ...pale, shade: 0, color: 0, natural: 0 })
      if (light.includes(dark.shade)) found.dark++
      if (light.includes(pale.shade)) found.pale++
      expect(hairSpec({ ...person, skin: { ...person.skin, melanin: 0.9 }, hair: { colour: 'blond' } }).shade).toBe('blond')
    }
    expect(curls.size).toBe(4)
    expect(shades.size).toBeGreaterThanOrEqual(6)
    expect(found.dark).toBeLessThan(20)
    expect(found.pale).toBeGreaterThan(120)
  })

  it('pattern loss and grey grow with age', () => {
    const share = (age: number, test: (s: ReturnType<typeof hairSpec>) => boolean) =>
      Array.from({ length: 1000 }, (_, i) => hairSpec(createPerson(i + 1, { sex: 1, age }))).filter(test).length / 1000
    // Rhodes et al. 1998: visible loss (Norwood III or worse) 16 % at 18 to 29, 53 % at 40 to 49.
    expect(share(24, (s) => s.recession > 0.15)).toBeLessThan(0.2)
    expect(share(45, (s) => s.recession > 0.15)).toBeGreaterThan(0.25)
    expect(share(45, (s) => s.recession > 0.15)).toBeLessThan(0.6)
    // Panhard et al. 2012: 74 % of people of 45 to 65 have some grey.
    expect(share(55, (s) => s.grey > 0)).toBeGreaterThan(0.6)
    expect(share(55, (s) => s.grey > 0)).toBeLessThan(0.85)
    expect(share(25, (s) => s.grey > 0.05)).toBeLessThan(0.05)
  })

  it('the table of coverage is what the atlas holds', () => {
    const { width, height, data } = lockAtlas().levels[0], w = width / ATLAS_COLUMNS
    COVER.forEach((want, c) => {
      let sum = 0
      for (let y = 0; y < height; y++) for (let x = 0; x < w; x++) sum += data[(y * width + c * w + x) * 4]
      expect(sum / 255 / w / height).toBeCloseTo(want, 1.5)
    })
  })

  it('more melanin makes darker hair, and red comes from pheomelanin', () => {
    const luma = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    const order = ['black', 'darkbrown', 'brown', 'lightbrown', 'blond'] as const
    order.slice(1).forEach((shade, i) => expect(luma(pigmentColor(...SHADES[shade]))).toBeGreaterThan(luma(pigmentColor(...SHADES[order[i]]))))
    const red = pigmentColor(...SHADES.red)
    expect(red[0] / red[2]).toBeGreaterThan(3)
  })
})
