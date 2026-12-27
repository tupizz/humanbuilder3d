/** Who waits, and where: a loose triangle, each a little turned. */
import { createPerson, type Person } from '../person/person.ts'
import { createRng } from '../person/rng.ts'

export interface Member { id: string; person: Person; attention: number; spot: { x: number; z: number; turn: number } }

const deg = Math.PI / 180
const SPOTS = [
  { x: -0.66, z: 0.12, turn: 24 * deg },
  { x: -0.14, z: -0.5, turn: 8 * deg },
  { x: 0.64, z: 0.2, turn: -18 * deg },
]

/** The first three are always the same; every other number gives another three. */
export function cast(number: number): Member[] {
  if (number === 0)
    return [
      { id: 'a', person: createPerson(56, { sex: 0, age: 68, height: 1.58, fat: 0.34 }), attention: 0.4, spot: SPOTS[0] },
      { id: 'b', person: createPerson(13, { sex: 1, age: 31, height: 1.82, fat: 0.17 }), attention: 0.9, spot: SPOTS[1] },
      { id: 'c', person: createPerson(7, { sex: 0, age: 24, height: 1.66, fat: 0.25 }), attention: 0.65, spot: SPOTS[2] },
    ]
  const rng = createRng(number, 'cast')
  const first = Math.floor(rng.next() * 3), shift = Math.floor(rng.next() * 3)
  // one of each: quick, middling, absent-minded
  // the tallest stands behind, and at most one of the three is past 65
  return SPOTS.map((spot, i) => {
    const age = Math.round(i === first ? rng.range(60, 80) : rng.range(20, 55))
    return { id: 'abc'[i], person: createPerson((number * 97 + i) >>> 0, { sex: i === 1 || rng.next() < 0.4 ? 1 : 0, age }), attention: [0.4, 0.65, 0.9][(i + shift) % 3], spot }
  })
}

/** Many people for measuring: rows behind the first three. */
export function crowd(count: number): Member[] {
  const people = cast(0)
  for (let i = 3; i < count; i++) {
    const row = Math.floor(i / 4)
    people.push({ id: `p${i}`, person: createPerson(200 + i, { age: 20 + ((i * 17) % 60) }), attention: 0.7, spot: { x: ((i % 4) - 1.5) * 0.75, z: -0.4 - row * 0.8, turn: ((i * 13) % 40 - 20) * deg } })
  }
  return people.slice(0, count)
}
