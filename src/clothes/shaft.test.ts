import { expect, test } from 'vitest'
import { shaft, subjects } from '../../tools/clothes/shaft.ts'

// A fixed-height mask can both open a gap on a short boot and expose the
// shin through a taller boot. Test the visible edges and the flexed ankle.
for (const sock of [undefined, 'low'] as const) test('the boot covers the cut edge with ' + (sock ?? 'no') + ' socks', () => {
  for (const person of subjects) {
    const result = shaft(person, sock)
    expect(result.edge).toBeGreaterThan(0)
    expect.soft(result.overlap, 'edge on ' + person.seed).toBeGreaterThan(0)
    expect.soft(result.through, 'contact on ' + person.seed).toBeLessThanOrEqual(0.5)
  }
}, 120_000)
