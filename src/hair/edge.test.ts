// The skin beside the hair: painted no further than hairs really stand, and a parting that closes at its ends.
import { describe, expect, it } from 'vitest'
import type { PersonPatch } from '../person/person.ts'
import { bareLine, make, paintedAlone } from './testing.ts'

const who = (sex: number, age: number, hair: Record<string, string>) => ({ sex, age, hair }) as PersonPatch
/** Cuts that leave the hairline open to view, on heads of every age, with and without loss. */
const OPEN: [number, PersonPatch][] = [
  [204, who(1, 66, { style: 'bun', type: 'straight', colour: 'brown' })], [209, who(1, 45, { style: 'bun', type: 'straight', colour: 'darkbrown' })],
  [11, who(0, 25, { style: 'bun', type: 'wavy', colour: 'blond' })], [204, who(1, 66, { style: 'ponytail', loss: 'temples' })], [52, who(0, 45, { style: 'ponytail', colour: 'black' })],
  [204, who(1, 66, { style: 'slickback', colour: 'brown' })], [532, who(1, 25, { style: 'slickback', colour: 'black' })], [61, who(1, 45, { style: 'slickback', loss: 'temples', colour: 'brown' })],
  [361, who(0, 25, { style: 'boxbraids' })], [4766, who(1, 30, { style: 'locs' })], [361, who(1, 45, { style: 'locs' })],
  [4728, who(0, 66, { style: 'cornrows' })],
  [73918, who(0, 80, { style: 'bun', colour: 'brown' })], [40263, who(1, 25, { style: 'ponytail', colour: 'brown' })], [88127, who(1, 45, { style: 'bun', loss: 'crown', colour: 'black' })],
]

describe('the tone of the hair on the skin', () => {
  for (const [seed, patch] of OPEN) it(`${patch.hair!.style}, ${seed}, ${patch.age}: ends no more than 4 mm past the last hair, and is no shadow where hardly a hair stands`, () => {
    const { far, bare, most } = paintedAlone(make(seed, patch))
    expect(far, `points darker beyond 4 mm of any hair, up to ${most.toFixed(1)} mm`).toBe(0)
    expect(bare, 'share of the painted edge that is a shadow without hair over it').toBeLessThan(0.01)
  })
})

describe('a parting', () => {
  // Bare skin as wide as the line itself right up to its end is a spot of skin the size of a nail.
  for (const [name, seed, patch] of [
    ['long with bangs', 4, who(0, 30, { style: 'longbangs', type: 'wavy', colour: 'black' })], ['long with bangs', 27715, who(0, 45, { style: 'longbangs', type: 'straight' })],
    ['long', 4, who(0, 30, { style: 'long', type: 'wavy', colour: 'black' })], ['locs', 4766, who(1, 30, { style: 'locs' })], ['locs', 361, who(1, 45, { style: 'locs' })], ['box braids', 361, who(0, 25, { style: 'boxbraids' })],
  ] as [string, number, PersonPatch][]) it(`${name}, ${seed}: gets narrower towards both ends until it is gone`, () => {
    const { front, middle, back, widest } = bareLine(make(seed, patch))
    expect(front, 'mm at the front end').toBeLessThan(Math.min(2, 0.5 * middle))
    expect(back, 'mm at the back end').toBeLessThan(Math.min(2, 0.5 * middle))
    expect(middle, 'mm in the middle').toBeGreaterThan(0.7)
    expect(widest, 'mm at its widest').toBeLessThan(6)
  })
})
