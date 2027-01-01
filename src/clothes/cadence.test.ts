import { expect, test } from 'vitest'
import { play } from '../../tools/clothes/cadence.ts'
import { panel } from '../../tools/clothes/steps.ts'
import { unseen } from '../three/testing.ts'

// During the descent the knees move enough to need a new fit in every picture.
// Compare the same bend with fewer pictures, including a quarter-second stall.
test.each(['short', 'long', 'both'] as const)('the front fits the knees at every frame rate in %s', async (cut) => {
  const people = await unseen()
  try {
    await people.bring('crouch')
    const reference = new Map<number, Float32Array>()
    for (const rate of ['60', '30', '20', '10', 'pause'] as const) {
      const end = rate === 'pause' ? 45 : 48
      await play(people, 7, cut, 'crouch', rate, (human, tick) => {
        if (tick < 36) return
        const { positions } = panel(human)
        if (rate === '60') reference.set(tick, positions)
        else {
          const expected = reference.get(tick)!
          const difference = positions.reduce((d, x, i) => Math.max(d, Math.abs(x - expected[i])), 0)
          expect.soft(difference * 1000, rate + ' at tick ' + tick).toBeLessThan(0.01)
        }
      }, end)
    }
  } finally { people.dispose() }
}, 240_000)
