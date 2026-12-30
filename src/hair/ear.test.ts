import { expect, it } from 'vitest'
import { make } from './testing.ts'
import { placesOf } from './places.ts'
import { scalpOf } from './scalp.ts'
import { Column } from './strand.ts'

/** mm of skin between the top of the ear and the first lock over it, seen from the side; the middle of several places along the ear. */
function bare({ person, head, hair }: ReturnType<typeof make>, side: number): number {
  const at = placesOf(head), scalp = scalpOf(at, hair.spec, person.seed), top = at.ear.top
  const lowest = [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => {
    const z = at.ear.back + (at.ear.front - at.ear.back) * t
    let low = Infinity
    for (const { points: P, width, column } of hair.strands.head) if (column < Column.hair) for (let i = 3; i < P.length; i += 3) {
      if (P[i] * side < 0 || Math.abs(scalp.local([P[i], P[i + 1], P[i + 2]])[0]) < 45) continue
      const [a, b] = [P[i - 1] - z, P[i + 2] - z], t = Math.abs(a - b) < 1e-9 ? 0 : a / (a - b)
      if (a * b > 0 && Math.min(Math.abs(a), Math.abs(b)) > width) continue
      const y = P[i - 2] + (P[i + 1] - P[i - 2]) * Math.min(1, Math.max(0, t))
      // What hangs on the shoulder passes below the ear and hides nothing of it.
      if (y < at.ear.bottom) continue
      if (y + width > top) low = Math.min(low, y - width)
      else low = Math.min(low, top)
    }
    return Math.max(0, low - top) * 1000
  })
  return lowest.sort((a, b) => a - b)[2]
}

it.each([
  ['blond', 103, { sex: 0, age: 41, hair: { type: 'straight', style: 'long', colour: 'blond' } }],
  ['black', 7, { sex: 0, hair: { type: 'straight', style: 'long' } }],
] as const)('hair behind the ear leaves no bare strip over it: %s', (_, seed, patch) => {
  const one = make(seed, patch)
  for (const side of [-1, 1]) expect(bare(one, side)).toBeLessThan(3)
})
