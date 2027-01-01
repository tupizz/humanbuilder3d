import { expect, test } from 'vitest'
import { play } from '../../tools/clothes/cadence.ts'
import { thigh } from '../../tools/clothes/thigh.ts'
import { unseen } from '../three/testing.ts'

test('shorts and trousers stay between the skin and the shirt as both knees rise', async () => {
  const people = await unseen()
  try {
    await people.bring('crouch')
    let sample: ReturnType<typeof thigh>
    for (const [seed, outfit, action, duration] of [
      [76, 'plain', 'crouch', 60], [76, 'both', 'crouch', 42], [101, 'both', 'crouch', 198], [77, 'both', 'box', 96],
    ] as const) {
      for (const rate of ['30', '20'] as const) {
        let waist = 0, bare = 0
        await play(people, seed, outfit, action, rate, (human, tick) => {
          if (!tick) { sample = thigh(human); return }
          const [layer, top, shorts] = sample(true)
          waist = Math.max(waist, layer)
          bare = Math.max(bare, top, shorts)
        }, duration)
        const label = seed + ' in ' + outfit + ' ' + action + ' at ' + rate + ' Hz'
        expect.soft(bare, 'visible skin in ' + label).toBeLessThanOrEqual(0.5)
        if (action === 'crouch') expect.soft(waist, 'fabric in ' + label).toBeLessThanOrEqual(0.5)
      }
    }
  } finally { people.dispose() }
}, 240_000)
