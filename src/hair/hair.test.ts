import { describe, expect, it } from 'vitest'
import { createPerson } from '../person/person.ts'
import { fromQuery, toQuery } from '../person/url.ts'
import { ATLAS_COLUMNS, lockAtlas } from './atlas.ts'
import { pigmentColor, SHADES } from './color.ts'
import { CURLS, CUTS, hairSpec, type Curl, type Cut } from './spec.ts'
import { COVER } from './strand.ts'
import { READY } from './styles.ts'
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

  it('a year more changes only what age explains', () => {
    const wrong: string[] = []
    for (const [sex, style] of [[0, 'bob'], [1, 'sidepart']] as const) for (let seed = 1; seed <= 300; seed++) {
      let before = hairSpec(createPerson(seed, { sex, age: 8, hair: { style } }))
      for (let age = 9; age <= 90; age++) {
        const now = hairSpec(createPerson(seed, { sex, age, hair: { style } })), say = (key: string) => wrong.push(`${key}, seed ${seed}, sex ${sex}, age ${age}`)
        for (const key of ['parting', 'side', 'nape', 'fade', 'level', 'lift', 'pitch', 'shade', 'brow'] as const) if (now[key] !== before[key]) say(key)
        // Over a thinning crown a man wears it a little shorter each year; what he lost does not grow back.
        if (!(Math.abs(now.top - before.top) < 8)) say('top')
        if (!(now.crown >= before.crown)) say('crown')
        if (age > 18 && now.beard !== before.beard) say('beard')
        before = now
      }
    }
    expect(wrong).toEqual([])
  })

  it('white hairs and the thin top of women begin near nothing and grow a little each year', () => {
    const wrong: string[] = []
    for (const sex of [0, 1]) for (let seed = 1; seed <= 300; seed++) {
      let before = hairSpec(createPerson(seed, { sex, age: 8 }))
      for (let age = 9; age <= 95; age++) {
        const now = hairSpec(createPerson(seed, { sex, age }))
        for (const key of ['grey', 'thinning'] as const) {
          const step = now[key] - before[key]
          if (!(step >= 0 && step < (before[key] ? 0.1 : 0.07))) wrong.push(`${key} by ${step}, seed ${seed}, sex ${sex}, age ${age}`)
        }
        before = now
      }
    }
    expect(wrong).toEqual([])
  })

  it('white hair and thin hair by age stay near the counts', () => {
    const all = (sex: number, age: number, origins?: object) => Array.from({ length: 1500 }, (_, i) => hairSpec(createPerson(i + 1, { sex, age, ...(origins && { origins }) })))
    // Panhard et al. 2012, 45 to 65 years: 74 % have some, 27 % of the hair on average.
    const grey = [45, 50, 55, 60, 65].flatMap((age) => [0, 1].flatMap((sex) => all(sex, age))).map((s) => s.grey), some = grey.filter((g) => g > 0)
    expect(Math.abs(some.length / grey.length - 0.74)).toBeLessThan(0.08)
    expect(Math.abs(some.reduce((a, b) => a + b) / some.length - 0.27)).toBeLessThan(0.05)
    // Gan and Sinclair 2005, women of Australia: 25 % at 40 to 49, 41 % at 60 to 69, 54 % at 70 to 79.
    for (const [age, count] of [[45, 0.25], [65, 0.41], [75, 0.54]]) expect(Math.abs(all(0, age, { europe: 1, africa: 0, americas: 0, eastAsia: 0, westAsia: 0 }).filter((s) => s.thinning > 0).length / 1500 - count), `women of ${age}`).toBeLessThan(0.05)
  })

  it('the loss of hair can be asked for at any age, and the rest of the person stays', () => {
    for (let seed = 1; seed <= 60; seed++) for (const age of [22, 34, 75]) {
      const of = (sex: number, loss?: string) => hairSpec(createPerson(seed, { sex, age, hair: { style: 'curlytop', ...(loss && { loss }) } }))
      const [drawn, none, temples, crown, ring] = [undefined, 'none', 'temples', 'crown', 'ring'].map((loss) => of(1, loss))
      expect([none.recession, none.crown]).toEqual([0, 0])
      expect(temples.recession).toBeGreaterThan(0.3)
      expect(temples.crown).toBe(0)
      expect(crown.crown).toBeGreaterThan(0.25)
      expect(crown.crown).toBeLessThan(0.56)
      expect(ring.crown).toBeGreaterThan(0.8)
      for (const s of [none, temples, crown, ring]) expect([s.shade, s.beard, s.curl, s.lift, s.grey]).toEqual([drawn.shade, drawn.beard, drawn.curl, drawn.lift, drawn.grey])
      expect(of(1, 'nonsense')).toEqual(drawn)
      expect(of(0, 'none').thinning).toBe(0)
      expect(of(0, 'crown').thinning).toBeGreaterThan(0.3)
    }
  })

  it('a length without a cut gives only finished cuts, and the nearest length where that hair has none', () => {
    const given = (sex: number, type: Curl, length: Cut) => new Set(Array.from({ length: 60 }, (_, i) => hairSpec(createPerson(i + 1, { sex, age: 30, hair: { type, length } })).style!))
    for (const sex of [0, 1]) for (const type of CURLS) for (const length of CUTS) if (length !== 'bald' && length !== 'shaved') {
      for (const style of given(sex, type, length)) expect(READY.has(style), `${sex} ${type} ${length}: ${style}`).toBe(true)
    }
    for (const style of given(0, 'wavy', 'medium')) expect(['bob', 'lob']).toContain(style)
    for (const style of given(0, 'straight', 'braids')) expect(['boxbraids', 'cornrows']).toContain(style)
    // Shaved is a cut by its name, and one is all there is.
    for (const sex of [0, 1]) for (const type of CURLS) expect([...given(sex, type, 'shaved')], `${sex} ${type}`).toEqual(['buzz'])
    expect([...given(0, 'coily', 'long')]).toEqual(['afro'])
    // Medium is worn loose, so no bun.
    expect([...given(1, 'curly', 'medium')]).toEqual(['curlycrop'])
    // A name still gives the cut, finished or not.
    expect(hairSpec(createPerson(3, { sex: 1, hair: { style: 'flow' } })).style).toBe('flow')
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
