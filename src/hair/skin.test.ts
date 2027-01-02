import { describe, expect, it } from 'vitest'
import { createPerson, type PersonPatch } from '../person/person.ts'
import { buildHair } from './build.ts'
import { evenTone, toneOf, type Rgb } from './color.ts'
import { paintRoots } from './skin.ts'
import { hairSpec } from './spec.ts'
import { STYLE_NAMES } from './styles.ts'
import { make } from './testing.ts'

// Diffuse colour of fair, medium and dark skin; every third point of the head gets each.
const SKINS = [[0.62, 0.4, 0.3], [0.36, 0.2, 0.125], [0.12, 0.055, 0.03]] as Rgb[]
// The lightest bare skin gives back about 0.65 of the red light and light hair less, so nothing on a head is lighter than this.
const LIGHTEST = 0.7
const heads = [0, 1].map((sex) => make(4, { sex, age: 35 }))
const COLOURS: Record<string, PersonPatch> = {
  'blond': { age: 30, hair: { colour: 'blond' } },
  'light brown': { age: 30, hair: { colour: 'lightbrown' } },
  'red': { age: 30, hair: { colour: 'red' } },
  'brown': { age: 30, hair: { colour: 'brown' } },
  'black': { age: 30, hair: { colour: 'black' } },
  'grey': { age: 60, hair: { colour: 'grey' } },
  'white': { age: 85 },
}

describe('skin under hair', () => {
  for (const [name, patch] of Object.entries(COLOURS)) for (const [sex, { head, body }] of heads.entries()) it(`is never lighter than the hair or the bare skin: ${name}, ${sex ? 'man' : 'woman'}`, () => {
    const worst: string[] = []
    for (const style of STYLE_NAMES) {
      const person = createPerson(sex ? 4 : 9, { ...patch, sex, hair: { ...patch.hair, style } }), spec = hairSpec(person), n = head.positions.length / 3
      const paint = { color: Float32Array.from({ length: n * 3 }, (_, i) => SKINS[Math.floor(i / 3) % 3][i % 3]), stubble: new Float32Array(n), cavity: new Float32Array(n), oil: new Float32Array(n) }
      paintRoots(paint, head, person, undefined, buildHair(person, head, body).strands.head)
      const hair = Math.max(evenTone(spec.color), spec.grey > 0 ? evenTone(spec.white) : 0)
      let over = 0
      for (let i = 0; i < n; i++) {
        const c = Array.from(paint.color.subarray(i * 3, i * 3 + 3)) as Rgb
        over = Math.max(over, Math.max(...c) / LIGHTEST, toneOf(c) / Math.max(hair, toneOf(SKINS[i % 3])))
      }
      if (over > 1.001) worst.push(`${style} ${over.toFixed(2)}`)
    }
    expect(worst).toEqual([])
  }, 240000)
})
