import { expect, test } from 'vitest'
import { compare } from '../../tools/clothes/cadence.ts'

test('the same bend fits at the same time, including frames of unequal length', async () => {
  for (const { rate, mm, when, pelvis } of await compare(7, 'plain', ['crouch'], 90)) {
    expect(pelvis).toBeLessThan(0.01)
    expect.soft(mm, rate + ' at tick ' + when).toBeLessThanOrEqual(10)
  }
}, 120_000)
