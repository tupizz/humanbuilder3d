import { describe, expect, it } from 'vitest'
import { createPerson, type PersonPatch } from '../person/person.ts'
import type { Shape } from '../person/whole.ts'
import type { Strand } from './strand.ts'
import { grow, paintedOn } from './testing.ts'

/** The same person with a face that rests another way: corners of the mouth, cheeks and brows up by as much as a face at rest was ever changed, metres. */
const UP = 0.0015
function rests({ head, worn }: Shape) {
  const { sto, b3 } = head.landmarks
  for (const P of [head.positions, worn.positions]) for (let v = 0; v < P.length; v += 3) {
    if (P[v + 2] < sto[2] - 0.07) continue
    P[v + 1] += UP * Math.max(Math.exp(-(((P[v + 1] - sto[1]) / 0.03) ** 2)), Math.exp(-(((P[v + 1] - b3[1]) / 0.012) ** 2)))
  }
  for (const name of ['ch', 'li', 'ls', 'sto', 'al', 'b2', 'b3', 'b4']) head.landmarks[name] = [head.landmarks[name][0], head.landmarks[name][1] + UP, head.landmarks[name][2]]
}
const farthest = (a: Strand[], b: Strand[]) => (a.length !== b.length ? Infinity : a.reduce((most, { points }, i) => (points.length !== b[i].points.length ? Infinity : points.reduce((m, p, k) => Math.max(m, Math.abs(p - b[i].points[k])), most)), 0))

/** Who shows it most: hair that hangs beside the face, bangs, a tied head, short hair beside a beard, curls. */
const PEOPLE: [string, number, PersonPatch][] = [
  ['long', 11, { sex: 0, age: 33, hair: { cut: 'long' } }], ['medium', 28, { sex: 0, age: 80, hair: { cut: 'medium' } }], ['tied', 4, { sex: 0, age: 80, hair: { cut: 'tied' } }],
  ['short, full beard', 45, { sex: 1, age: 45, hair: { cut: 'short', beard: 'full' } }], ['shaved, moustache', 23, { sex: 1, age: 66, hair: { cut: 'shaved', beard: 'moustache' } }],
]

describe('a face that rests another way is the same person', () => {
  for (const [name, seed, patch] of PEOPLE) it(name, () => {
    const person = createPerson(seed, patch), one = grow(person), other = grow(person, rests)
    // every hair of the head, and the roots it leaves on the skin
    expect(farthest(one.hair.strands.head, other.hair.strands.head)).toBe(0)
    const [a, b] = [one, other].map(paintedOn)
    expect(b.paint.head.stubble).toEqual(a.paint.head.stubble)
    // a mole sits on the same point of the skin
    expect(b.moles).toEqual(a.moles)
    // the beard goes with the skin it stands on, hair by hair
    const beards = [one, other].map(({ hair }) => hair.strands.beard), { sto } = one.head.landmarks
    expect(beards[1].length).toBe(beards[0].length)
    let near = 0
    beards[0].forEach(({ points: p }, i) => {
      if (Math.abs(p[1] - sto[1]) > 0.006 || p[2] < sto[2] - 0.04) return
      near++
      const up = beards[1][i].points[1] - p[1]
      expect(up).toBeGreaterThan(0.9 * UP)
      expect(up).toBeLessThan(1.1 * UP)
    })
    if (person.hair.beard && person.hair.beard !== 'none' && beards[0].length) expect(near).toBeGreaterThan(10)
  })
})
