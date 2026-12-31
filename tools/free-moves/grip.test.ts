import { expect, test } from 'vitest'
import { cycle, loads, order, subjects } from './grip.ts'

// Handoffs sample only part of a lift. Include the initial reach, the whole
// trip over the shoulder, walking with the load and the last free swing.
test.each(subjects)('fingers turn at most five degrees per tick throughout a carry, seed $person.seed', s => {
  for (const load of [...loads, 'direct'] as const) {
    const peaks = cycle(s.person, order(s, load), load !== 'direct')
    expect.soft(peaks.filter(p => p.jump > 5), load).toEqual([])
  }
}, 120_000)
