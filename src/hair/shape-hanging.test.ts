import { describe, expect, it } from 'vitest'
import type { Surface } from './surface.ts'
import { make, shapes } from './testing.ts'

describe('hair on the body: hanging', () => {
  shapes([
    ['long wavy', 4, { sex: 0, age: 28, hair: { type: 'wavy', length: 'long' } }],
    ['bob with bangs', 7, { sex: 0, age: 26, hair: { type: 'straight', style: 'frenchbob' } }],
    ['bun', 15, { sex: 0, age: 30, hair: { type: 'straight', style: 'bun' } }],
    ['tied, tallest', 9, { sex: 0, height: 1.92, hair: { length: 'tied' } }],
  ])
})

/** How far a point is inside the back, metres: from the outermost skin right behind it. */
function within({ positions: P, indices: I }: Surface, [x, y, z]: number[]): number {
  let back = Infinity
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], area = ux * vy - uy * vx
    if (!area) continue
    const u = ((x - P[a]) * vy - (y - P[a + 1]) * vx) / area, v = (ux * (y - P[a + 1]) - uy * (x - P[a])) / area
    if (u >= 0 && v >= 0 && u + v <= 1) back = Math.min(back, P[a + 2] + u * (P[b + 2] - P[a + 2]) + v * (P[c + 2] - P[a + 2]))
  }
  return z - back
}

describe('long hair lies on the back, however far that stands out behind the head', () => {
  it('bent by age', () => {
    const { hair, body, head } = make(103, { sex: 0, age: 80, hair: { type: 'straight', style: 'long' } }), [, y, z] = head.origin, behind: number[][] = []
    for (const { points } of hair.strands.head) for (let i = 0; i < points.length; i += 3) if (points[i + 1] < y - 0.16 && points[i + 2] < z - 0.12) behind.push(points.slice(i, i + 3))
    const seen = behind.filter((_, i) => i % Math.ceil(behind.length / 400) === 0), deep = seen.filter((p) => within(body, p) > 0.004)
    expect(seen.length).toBeGreaterThan(200)
    expect(deep.length / seen.length).toBeLessThan(0.01)
  })
})
