import { describe, expect, it } from 'vitest'
import { beardShare } from './facial.ts'
import { placesOf } from './places.ts'
import { make } from './testing.ts'
import type { PersonPatch } from '../person/person.ts'

const apart = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
/** farther than this from the chin down it is the neck, metres */
const NECK = 0.012

describe('a beard under the chin', () => {
  for (const [name, seed, patch] of [['short', 7, {}], ['short, another man', 68, {}], ['full, at 90', 47, { sex: 1, age: 90, hair: { beard: 'full' } }]] as [string, number, PersonPatch][]) it(name, () => {
    const { person, head, hair } = make(seed, patch), at = placesOf(head), { positions: P, indices: I } = at, low = at.chin[1] - NECK
    const hairs = hair.strands.beard.filter(({ points }) => points[1] < low + 0.02), roots = hairs.map(({ points }) => points.slice(0, 3))
    // a point every millimetre
    const along = hairs.flatMap(({ points: q }) => Array.from({ length: q.length / 3 - 1 }, (_, i) => [0, 0.25, 0.5, 0.75, 1].map((t) => [0, 1, 2].map((k) => q[i * 3 + k] + t * (q[i * 3 + 3 + k] - q[i * 3 + k])))).flat())
    // nothing bare where the beard is full
    let bare = 0
    for (let t = 0; t < I.length; t += 3) {
      const m = [0, 1, 2].map((k) => (P[I[t] * 3 + k] + P[I[t + 1] * 3 + k] + P[I[t + 2] * 3 + k]) / 3) as [number, number, number]
      if (m[1] < low && beardShare(at, hair.spec, m, I[t], person.seed) >= 0.7 && !along.some((r) => apart(r, m) < 0.004)) bare++
    }
    expect(bare).toBe(0)
    // and no hairs scattered over the neck, each by itself
    const alone = roots.filter((r) => r[1] < low && roots.filter((o) => apart(r, o) < 0.005).length <= 4)
    expect(alone.length).toBeLessThanOrEqual(5)
  })
})
